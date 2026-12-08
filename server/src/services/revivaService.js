import { AdminConfig } from '../models/AdminConfig.js'
import { ATTENDANCE, EVALUATIONS, totalMarksFor } from '../config/rubrics.js'

// A re-viva is a student who was marked Absent and then freed for rebooking.
// The free action's audit entry records the absence, so it is the record —
// there is no separate collection to keep in step with it.
export function revivaKey(studentUsername, evaluationId) {
  return `${studentUsername}|${evaluationId}`
}

/**
 * The re-vivas among these students, keyed by revivaKey, each mapped to when
 * the student was last freed. Narrowed to one evaluation when one is given.
 */
export async function findRevivas(usernames, evaluationId) {
  const filter = {
    type: 'booking_evaluation_freed',
    'data.previousAttendance': ATTENDANCE.absent,
    'data.studentUsername': { $in: usernames },
  }

  if (evaluationId) {
    filter['data.evaluationId'] = evaluationId
  }

  const entries = await AdminConfig.find(filter, 'data.studentUsername data.evaluationId changedAt')
    .sort({ changedAt: 1 })
    .lean()

  // Oldest first, so a student freed more than once ends on the latest time.
  return new Map(
    entries.map((entry) => [revivaKey(entry.data.studentUsername, entry.data.evaluationId), entry.changedAt]),
  )
}

// The marks a re-viva is out of: the full total, less the evaluation's
// deduction for the missed viva (only Final has one).
export function revivaMaxTotal(evaluation) {
  return totalMarksFor(evaluation) - (evaluation.revivaDeduction ?? 0)
}

/**
 * A student's profile with each re-viva evaluation marked as one and given its
 * reduced total. `revivas` names them even when no marks are recorded (or they
 * are held), so a card can still say what the evaluation will be out of.
 */
export async function withRevivaLimits(profile) {
  const revivas = await findRevivas([profile.userId])
  const limits = Object.fromEntries(
    EVALUATIONS.filter((evaluation) => revivas.has(revivaKey(profile.userId, evaluation.id))).map(
      (evaluation) => [evaluation.id, { maxTotal: revivaMaxTotal(evaluation) }],
    ),
  )

  const evaluations = Object.fromEntries(
    Object.entries(profile.evaluations ?? {}).map(([id, evaluation]) => [
      id,
      evaluation && limits[id] ? { ...evaluation, maxTotal: limits[id].maxTotal, reviva: true } : evaluation,
    ]),
  )

  return { ...profile, evaluations, revivas: limits }
}
