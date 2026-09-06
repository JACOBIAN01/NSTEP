import { getSheetsClient } from '../config/sheetsClient.js'
import { EVALUATIONS, getEvaluation, totalMarksFor } from '../config/rubrics.js'
import { AppError } from '../utils/AppError.js'

const SHEETS_REQUEST_TIMEOUT_MS = 10000

// The identity columns (A:D) plus both evaluations' marks (E:R).
const DIRECTORY_RANGE = 'Students!A2:R'

// A2 is the first data row, so a zero-based array index maps to this sheet row.
const FIRST_DATA_ROW = 2

// Five criteria, then the total, then the marked-at timestamp.
const COLUMNS_PER_EVALUATION = 7

function withTimeout(promise, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${SHEETS_REQUEST_TIMEOUT_MS}ms`)),
      SHEETS_REQUEST_TIMEOUT_MS,
    )
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

function columnToIndex(column) {
  return column.charCodeAt(0) - 'A'.charCodeAt(0)
}

function indexToColumn(index) {
  if (index > 25) {
    throw new Error(`Column index ${index} is past Z; the range helper needs widening.`)
  }
  return String.fromCharCode('A'.charCodeAt(0) + index)
}

function cell(row, index) {
  return String(row[index] ?? '').trim()
}

// Returns null rather than a zero-filled object when nothing has been entered,
// so an unmarked student is distinguishable from one who genuinely scored zero.
function parseEvaluation(row, evaluation) {
  const start = columnToIndex(evaluation.firstColumn)

  // Each criterion carries its own label and max, so a consumer can render a
  // full breakdown from the profile alone without also fetching the rubric.
  const criteria = evaluation.criteria.map((criterion, i) => {
    const raw = cell(row, start + i)
    const value = Number(raw)

    return {
      key: criterion.key,
      label: criterion.label,
      max: criterion.max,
      score: raw !== '' && Number.isFinite(value) ? value : null,
    }
  })

  if (criteria.every((c) => c.score === null)) {
    return null
  }

  const totalRaw = cell(row, start + evaluation.criteria.length)
  const markedAt = cell(row, start + evaluation.criteria.length + 1)

  return {
    label: evaluation.label,
    criteria,
    // Trust the stored total only if it parses; otherwise recompute, so a
    // hand-edited sheet still renders something coherent.
    total:
      totalRaw !== '' && Number.isFinite(Number(totalRaw))
        ? Number(totalRaw)
        : criteria.reduce((sum, c) => sum + (c.score ?? 0), 0),
    maxTotal: totalMarksFor(evaluation),
    markedAt: markedAt || null,
  }
}

export function parseProfileRow(row) {
  return {
    userId: cell(row, 0),
    enrollmentNo: cell(row, 1),
    name: cell(row, 2),
    email: cell(row, 3),
    evaluations: Object.fromEntries(
      EVALUATIONS.map((evaluation) => [evaluation.id, parseEvaluation(row, evaluation)]),
    ),
  }
}

async function readDirectory() {
  const sheets = getSheetsClient()

  const { data } = await withTimeout(
    sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID,
      range: DIRECTORY_RANGE,
    }),
    'Sheets student directory read',
  )

  return data.values ?? []
}

export async function getStudentProfile(userId) {
  const rows = await readDirectory()
  const row = rows.find((r) => cell(r, 0) === String(userId))

  return row ? parseProfileRow(row) : null
}

// One sheet read for a whole slot rather than one per student — the directory
// is a single range, so there is no reason to pay N round trips for it.
export async function listStudentProfiles(userIds) {
  if (!userIds || userIds.length === 0) {
    return new Map()
  }

  const wanted = new Set(userIds.map(String))
  const rows = await readDirectory()

  const found = new Map()
  for (const row of rows) {
    const id = cell(row, 0)
    if (wanted.has(id) && !found.has(id)) {
      found.set(id, parseProfileRow(row))
    }
  }

  return found
}

export function validateScores(evaluation, scores) {
  const validated = []

  for (const criterion of evaluation.criteria) {
    const value = scores?.[criterion.key]

    if (!Number.isInteger(value) || value < 0 || value > criterion.max) {
      throw new AppError(
        `"${criterion.label}" must be a whole number between 0 and ${criterion.max}.`,
        400,
        'VALIDATION_ERROR',
      )
    }

    validated.push(value)
  }

  return validated
}

/**
 * The single-row update one student's marks produce: the A1 range confined to
 * this evaluation's own seven columns, and the values to put in it.
 *
 * Kept separate from the I/O so the range arithmetic — the part that would
 * silently write into the wrong evaluation, or into the identity columns — can
 * be asserted without a network round trip.
 */
export function marksUpdateFor(evaluation, rowNumber, scores, markedAt = new Date().toISOString()) {
  const startColumn = evaluation.firstColumn
  const endColumn = indexToColumn(columnToIndex(startColumn) + COLUMNS_PER_EVALUATION - 1)

  const validated = validateScores(evaluation, scores)
  const total = validated.reduce((sum, value) => sum + value, 0)

  return {
    range: `Students!${startColumn}${rowNumber}:${endColumn}${rowNumber}`,
    values: [[...validated, total, markedAt]],
  }
}

/**
 * Writes marks for one or more students in a single batch.
 *
 * Every entry is validated and every row located before anything is written, so
 * a bad score or an unknown student rejects the whole submission rather than
 * leaving half a slot marked.
 *
 * The update range is confined to one evaluation's own columns, so the identity
 * columns A:D can never be touched by a range mistake here.
 */
export async function writeMarks(evaluationId, entries) {
  const evaluation = getEvaluation(evaluationId)

  if (!evaluation) {
    throw new AppError('Unknown evaluation.', 400, 'VALIDATION_ERROR')
  }

  if (!Array.isArray(entries) || entries.length === 0) {
    throw new AppError('marks must be a non-empty array.', 400, 'VALIDATION_ERROR')
  }

  const seen = new Set()
  for (const entry of entries) {
    const id = String(entry?.userId ?? '')
    if (seen.has(id)) {
      throw new AppError(`Duplicate marks submitted for "${id}".`, 400, 'VALIDATION_ERROR')
    }
    seen.add(id)
  }

  const rows = await readDirectory()
  const rowNumberByUserId = new Map()
  rows.forEach((row, i) => {
    const id = cell(row, 0)
    if (id && !rowNumberByUserId.has(id)) {
      rowNumberByUserId.set(id, i + FIRST_DATA_ROW)
    }
  })

  const markedAt = new Date().toISOString()

  const data = entries.map((entry) => {
    const userId = String(entry.userId)
    const rowNumber = rowNumberByUserId.get(userId)

    if (!rowNumber) {
      throw new AppError(`No student row for "${userId}".`, 404, 'NOT_FOUND')
    }

    return marksUpdateFor(evaluation, rowNumber, entry.scores, markedAt)
  })

  const sheets = getSheetsClient()
  await withTimeout(
    sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID,
      requestBody: { valueInputOption: 'RAW', data },
    }),
    'Sheets marks write',
  )

  return { updated: data.length, evaluationId, markedAt }
}
