import { getSheetsClient } from '../config/sheetsClient.js'
import {
  EVALUATIONS,
  ATTENDANCE,
  isAttendance,
  getEvaluation,
  totalMarksFor,
  columnSpanFor,
  linkColumnFor,
} from '../config/rubrics.js'
import { AppError } from '../utils/AppError.js'
import { isValidHttpsUrl } from '../utils/validation.js'
import { withTimeout } from '../utils/withTimeout.js'

// The identity columns (A:D), both evaluations' attendance and marks (E:T),
// and their submission links (U:V).
const DIRECTORY_RANGE = 'Students!A2:V'

// A2 is the first data row, so a zero-based array index maps to this sheet row.
const FIRST_DATA_ROW = 2

// Single-letter columns only. Guarded rather than assumed, because a two-letter
// column would otherwise parse as its first letter alone and read a completely
// different field — silently, and from the identity block if that letter were A.
function columnToIndex(column) {
  if (typeof column !== 'string' || !/^[A-Z]$/.test(column)) {
    throw new Error(`"${column}" is not a single A-Z column; the range helpers need widening.`)
  }
  return column.charCodeAt(0) - 'A'.charCodeAt(0)
}

function cell(row, index) {
  return String(row[index] ?? '').trim()
}

// Returns null rather than a zero-filled object when nothing has been entered,
// so an unmarked student is distinguishable from one who genuinely scored zero.
function parseEvaluation(row, evaluation) {
  const at = (column) => cell(row, columnToIndex(column))
  const firstCriterion = columnToIndex(evaluation.columns.firstCriterion)

  // Each criterion carries its own label and max, so a consumer can render a
  // full breakdown from the profile alone without also fetching the rubric.
  const criteria = evaluation.criteria.map((criterion, i) => {
    const raw = cell(row, firstCriterion + i)
    const value = Number(raw)

    return {
      key: criterion.key,
      label: criterion.label,
      max: criterion.max,
      score: raw !== '' && Number.isFinite(value) ? value : null,
    }
  })

  const attendance = at(evaluation.columns.attendance)

  if (criteria.every((c) => c.score === null) && !isAttendance(attendance)) {
    return null
  }

  const totalRaw = at(evaluation.columns.total)
  const markedAt = at(evaluation.columns.markedAt)

  return {
    label: evaluation.label,
    // Only ever one of the two recordable values, so a stray cell edit reads as
    // "not yet recorded" rather than as a third kind of attendance.
    attendance: isAttendance(attendance) ? attendance : null,
    absent: attendance === ATTENDANCE.absent,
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
    // Kept separate from `evaluations`, which is null until marks exist: a
    // student can submit their presentation link before anyone has evaluated
    // them, so the link must not disappear behind the "not yet evaluated" state.
    submissionLinks: Object.fromEntries(
      EVALUATIONS.map((evaluation) => [
        evaluation.id,
        cell(row, columnToIndex(linkColumnFor(evaluation))) || null,
      ]),
    ),
  }
}

async function readDirectory(timeoutMs) {
  const sheets = getSheetsClient()

  const { data } = await withTimeout(
    sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID,
      range: DIRECTORY_RANGE,
    }),
    'Sheets student directory read',
    timeoutMs,
  )

  return data.values ?? []
}

export async function getStudentProfile(userId, { timeoutMs } = {}) {
  const rows = await readDirectory(timeoutMs)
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

/**
 * Every student in the directory.
 *
 * `listStudentProfiles` deliberately returns an empty map for an empty id list,
 * so it cannot answer "who is in the directory" — and coverage needs exactly
 * that, since the question is which students are *absent* from a set of
 * bookings. Same single sheet read either way.
 *
 * Rows with a blank User ID are skipped: a trailing blank row in the sheet is
 * not a student with no slot.
 */
export async function listAllStudentProfiles({ timeoutMs } = {}) {
  const rows = await readDirectory(timeoutMs)
  const byUserId = new Map()

  for (const row of rows) {
    const id = cell(row, 0)
    if (id && !byUserId.has(id)) {
      byUserId.set(id, parseProfileRow(row))
    }
  }

  return byUserId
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
 * this evaluation's own columns, and the values to put in it.
 *
 * The range comes from the evaluation's declared span rather than from
 * arithmetic on a starting letter, so it cannot drift into the neighbouring
 * evaluation or into the identity columns.
 *
 * Kept separate from the I/O so that guarantee can be asserted without a
 * network round trip.
 */
export function marksUpdateFor(
  evaluation,
  rowNumber,
  scores,
  markedAt = new Date().toISOString(),
  attendance = ATTENDANCE.present,
) {
  const { first, last } = columnSpanFor(evaluation)

  if (!isAttendance(attendance)) {
    throw new AppError(
      `Attendance must be "${ATTENDANCE.present}" or "${ATTENDANCE.absent}".`,
      400,
      'VALIDATION_ERROR',
    )
  }

  // The letters are declared rather than computed, but they are still checked
  // before they become a write range: a malformed or inverted span is the one
  // mistake here that would corrupt the directory rather than a mark.
  const firstIndex = columnToIndex(first)
  const lastIndex = columnToIndex(last)

  if (lastIndex < firstIndex) {
    throw new Error(`Evaluation "${evaluation.id}" declares an inverted column span ${first}:${last}.`)
  }

  // An absent student's zeros are produced here, never taken from the caller —
  // otherwise a request could record zeros while claiming the student attended.
  // Their scores are not validated because there are none to validate.
  const validated =
    attendance === ATTENDANCE.absent
      ? evaluation.criteria.map(() => 0)
      : validateScores(evaluation, scores)

  const total = validated.reduce((sum, value) => sum + value, 0)

  return {
    range: `Students!${first}${rowNumber}:${last}${rowNumber}`,
    values: [[attendance, ...validated, total, markedAt]],
  }
}

/**
 * Sets (or, given an empty string, clears) one student's own submission link
 * for one evaluation — a single-cell write, entirely independent of marks.
 *
 * Empty always clears the link; anything else must be a real https URL, so a
 * pasted plain-text note or an http:// link never gets stored as if it worked
 * (same semantics as the admin Meet Link).
 */
export async function writeSubmissionLink(userId, evaluationId, url) {
  const evaluation = getEvaluation(evaluationId)

  if (!evaluation) {
    throw new AppError('Unknown evaluation.', 400, 'VALIDATION_ERROR')
  }

  const link = typeof url === 'string' ? url.trim() : ''

  if (link !== '' && !isValidHttpsUrl(link)) {
    throw new AppError('The submission link must be a valid https:// URL.', 400, 'VALIDATION_ERROR')
  }

  const rows = await readDirectory()
  const rowIndex = rows.findIndex((row) => cell(row, 0) === String(userId))

  if (rowIndex === -1) {
    throw new AppError('Student record not found.', 404, 'NOT_FOUND')
  }

  const rowNumber = rowIndex + FIRST_DATA_ROW
  const column = linkColumnFor(evaluation)

  const sheets = getSheetsClient()
  await withTimeout(
    sheets.spreadsheets.values.update({
      spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID,
      range: `Students!${column}${rowNumber}`,
      valueInputOption: 'RAW',
      requestBody: { values: [[link]] },
    }),
    'Sheets submission link write',
  )

  return { evaluationId, link: link || null }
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

    return marksUpdateFor(evaluation, rowNumber, entry.scores, markedAt, entry.attendance)
  })

  const sheets = getSheetsClient()
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID

  await withTimeout(
    sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: { valueInputOption: 'RAW', data },
    }),
    'Sheets marks write',
  )

  await assertWritesLanded(
    sheets,
    spreadsheetId,
    entries.map((entry) => {
      const userId = String(entry.userId)
      return { userId, rowNumber: rowNumberByUserId.get(userId) }
    }),
  )

  return { updated: data.length, evaluationId, markedAt }
}

/**
 * Which intended students' rows no longer hold that student, given the user ID
 * read back from each written row (same order as `written`).
 *
 * Kept free of I/O so the comparison can be asserted without a network trip.
 */
export function misplacedWrites(written, readBackIds) {
  return written
    .filter(({ userId }, i) => String(readBackIds[i] ?? '').trim() !== userId)
    .map(({ userId }) => userId)
}

// Sheets has no conditional write, and the identity columns are never written,
// so a row number found by the directory read is only trusted until someone
// sorts, inserts or deletes rows in the tab. Reading each written row's user ID
// back afterwards turns that rare race into a loud error instead of marks
// silently sitting on another student's row.
async function assertWritesLanded(sheets, spreadsheetId, written) {
  const { data } = await withTimeout(
    sheets.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges: written.map(({ rowNumber }) => `Students!A${rowNumber}`),
    }),
    'Sheets marks write verification',
  )

  const readBackIds = (data.valueRanges ?? []).map((range) => range.values?.[0]?.[0])
  const misplaced = misplacedWrites(written, readBackIds)

  if (misplaced.length > 0) {
    console.error('Marks write landed on shifted rows for:', misplaced.join(', '))
    throw new AppError(
      `The Students sheet changed while these marks were being saved, so marks for ${misplaced.join(', ')} ` +
        'may have been written to another student’s row. Check those rows in the sheet, then save again.',
      409,
      'DIRECTORY_CHANGED',
    )
  }
}
