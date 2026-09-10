import { MarksRelease } from '../models/MarksRelease.js'
import { EVALUATIONS } from '../config/rubrics.js'
import { AppError } from '../utils/AppError.js'

const EVALUATION_IDS = EVALUATIONS.map((e) => e.id)

function defaultReleaseState() {
  return Object.fromEntries(EVALUATION_IDS.map((id) => [id, false]))
}

// One round trip for a whole roster's worth of students rather than one
// lookup per student — mirrors getMeetLinksFor's batching for the same
// reason. Absence of a document means "on hold", the default, so a student
// who has never had anything toggled reads as fully held back.
export async function getReleaseMap(studentUsernames) {
  const unique = [...new Set(studentUsernames)]

  if (unique.length === 0) {
    return new Map()
  }

  const rows = await MarksRelease.find({ studentUsername: { $in: unique } }, 'studentUsername evaluationId released')

  const map = new Map(unique.map((username) => [username, defaultReleaseState()]))
  for (const row of rows) {
    map.get(row.studentUsername)[row.evaluationId] = row.released
  }

  return map
}

// A held evaluation is reported identically to one that was never entered —
// null — so the student-facing profile needs no new rendering state at all.
export function filterReleasedEvaluations(evaluations, releaseState) {
  const filtered = { ...evaluations }

  for (const id of EVALUATION_IDS) {
    if (!releaseState?.[id]) {
      filtered[id] = null
    }
  }

  return filtered
}

export async function setReleaseState(studentUsername, evaluationId, released, adminUsername) {
  if (!EVALUATION_IDS.includes(evaluationId)) {
    throw new AppError(`"${evaluationId}" is not a recognised evaluation.`, 400, 'VALIDATION_ERROR')
  }

  await MarksRelease.findOneAndUpdate(
    { studentUsername, evaluationId },
    { released, updatedBy: adminUsername, updatedAt: new Date() },
    { upsert: true },
  )
}

// The bulk form behind "Release all"/"Hold all" on a roster — one round trip
// for the whole slot rather than one write per student.
export async function setReleaseStateForUsernames(studentUsernames, evaluationId, released, adminUsername) {
  if (!EVALUATION_IDS.includes(evaluationId)) {
    throw new AppError(`"${evaluationId}" is not a recognised evaluation.`, 400, 'VALIDATION_ERROR')
  }

  const unique = [...new Set(studentUsernames)]

  if (unique.length === 0) {
    return
  }

  await MarksRelease.bulkWrite(
    unique.map((studentUsername) => ({
      updateOne: {
        filter: { studentUsername, evaluationId },
        update: { released, updatedBy: adminUsername, updatedAt: new Date() },
        upsert: true,
      },
    })),
  )
}
