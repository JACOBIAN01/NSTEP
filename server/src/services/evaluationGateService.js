import { EvaluationAttendance } from '../models/EvaluationAttendance.js'
import { getStudentProfile } from './studentDirectoryService.js'
import { AppError } from '../utils/AppError.js'

// A booking waits on this read, so it gives up well before the general Sheets
// timeout: a slow sheet should cost a student seconds, not their place.
export const GATE_SHEETS_TIMEOUT_MS = 3000

/**
 * Reads a student's attendance for both evaluations from the Sheet (one live
 * read covers both), then mirrors what was found into Mongo. The mirror is
 * always overwritten by this read — it never feeds back into the decision.
 */
export async function getAttendanceMap(studentUsername) {
  const profile = await getStudentProfile(studentUsername, { timeoutMs: GATE_SHEETS_TIMEOUT_MS })

  const map = {
    midPoint: profile?.evaluations?.midPoint?.attendance ?? null,
    final: profile?.evaluations?.final?.attendance ?? null,
  }

  await EvaluationAttendance.bulkWrite(
    Object.entries(map).map(([evaluationId, attendance]) => ({
      updateOne: {
        filter: { studentUsername, evaluationId },
        update: { attendance, syncedAt: new Date() },
        upsert: true,
      },
    })),
  )

  return map
}

/**
 * The attendance last seen for a student, from the Mongo mirror alone. Never
 * touches Sheets, so it keeps answering while Sheets is down or out of quota.
 * A student with no mirror row reads as unrecorded.
 */
export async function getMirroredAttendance(studentUsername) {
  const rows = await EvaluationAttendance.find({ studentUsername }, 'evaluationId attendance').lean()

  return Object.fromEntries(rows.map((row) => [row.evaluationId, row.attendance]))
}

// Any recorded attendance (Present or Absent) blocks a further booking for
// that evaluation — only a blank cell is eligible. Re-admitting a student is
// an out-of-band Sheet edit (clearing the cell), never an in-app action.
//
// The Sheet decides whenever it can be read. When it cannot, the last mirrored
// value decides instead, because a Sheets failure must never block a booking.
// A marked student who slips past a stale mirror is still normally stopped by
// the (studentUsername, evaluationId) unique index on the booking they hold.
export async function assertEligibleForEvaluation(studentUsername, evaluationId) {
  let attendance

  try {
    attendance = (await getAttendanceMap(studentUsername))[evaluationId]
  } catch (err) {
    console.error('Live attendance check failed, using the mirror:', err.message)
    attendance = (await getMirroredAttendance(studentUsername))[evaluationId] ?? null
  }

  if (attendance !== null) {
    throw new AppError(
      'You have already been evaluated and are not eligible to book another slot.',
      409,
      'ALREADY_EVALUATED',
    )
  }
}
