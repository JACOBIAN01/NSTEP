import { EvaluationAttendance } from '../models/EvaluationAttendance.js'
import { getStudentProfile } from './studentDirectoryService.js'
import { AppError } from '../utils/AppError.js'

/**
 * Reads a student's attendance for both evaluations from the Sheet (one live
 * read covers both), then mirrors what was found into Mongo. The mirror is
 * always overwritten by this read — it never feeds back into the decision.
 */
export async function getAttendanceMap(studentUsername) {
  const profile = await getStudentProfile(studentUsername)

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

// Any recorded attendance (Present or Absent) blocks a further booking for
// that evaluation — only a blank cell is eligible. Re-admitting a student is
// an out-of-band Sheet edit (clearing the cell), never an in-app action.
export async function assertEligibleForEvaluation(studentUsername, evaluationId) {
  const map = await getAttendanceMap(studentUsername)

  if (map[evaluationId] !== null) {
    throw new AppError(
      'You have already been evaluated and are not eligible to book another slot.',
      409,
      'ALREADY_EVALUATED',
    )
  }
}
