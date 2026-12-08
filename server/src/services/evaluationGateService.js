import { EvaluationAttendance } from '../models/EvaluationAttendance.js'
import { MirrorRefresh } from '../models/MirrorRefresh.js'
import { EVALUATIONS, ATTENDANCE } from '../config/rubrics.js'
import { getStudentProfile, listAllStudentProfiles } from './studentDirectoryService.js'
import { AppError } from '../utils/AppError.js'
import { findRevivas } from './revivaService.js'

// A booking waits on this read, so it gives up well before the general Sheets
// timeout: a slow sheet should cost a student seconds, not their place.
export const GATE_SHEETS_TIMEOUT_MS = 3000

// How stale the slot list's attendance may get. Every student polls that list,
// so this, not the number of students, sets how often it reads the sheet.
export const MIRROR_REFRESH_INTERVAL_MS = 60 * 1000
const MIRROR_REFRESH_ID = 'evaluationAttendance'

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

// Every student's mirrored attendance for one evaluation, for whole-cohort views.
export async function getMirroredAttendanceForEvaluation(evaluationId) {
  const rows = await EvaluationAttendance.find({ evaluationId }, 'studentUsername attendance').lean()

  return new Map(rows.map((row) => [row.studentUsername, row.attendance]))
}

/**
 * Claims this interval's mirror refresh, true for exactly one caller across all
 * instances. A failed refresh keeps its claim, so an outage or an exhausted
 * quota is retried once per interval rather than by every poll.
 */
export async function claimMirrorRefresh(now = new Date()) {
  try {
    const claim = await MirrorRefresh.findOneAndUpdate(
      { _id: MIRROR_REFRESH_ID, claimedAt: { $lte: new Date(now.getTime() - MIRROR_REFRESH_INTERVAL_MS) } },
      { $set: { claimedAt: now } },
      { upsert: true, new: true },
    )
    return Boolean(claim)
  } catch (err) {
    // The upsert found a current claim and collided with it on _id.
    if (err.code === 11000) {
      return false
    }
    throw err
  }
}

/**
 * The mirror writes needed to match the directory: only what differs, so a
 * routine refresh of an unchanged sheet writes nothing. No row and a blank
 * attendance mean the same thing, so that pair is not a change.
 */
export function attendanceMirrorWrites(profiles, mirrorRows, syncedAt = new Date()) {
  const mirrored = new Map(mirrorRows.map((row) => [`${row.studentUsername}|${row.evaluationId}`, row.attendance]))
  const writes = []

  for (const [studentUsername, profile] of profiles) {
    for (const { id: evaluationId } of EVALUATIONS) {
      const attendance = profile.evaluations?.[evaluationId]?.attendance ?? null

      if ((mirrored.get(`${studentUsername}|${evaluationId}`) ?? null) !== attendance) {
        writes.push({
          updateOne: {
            filter: { studentUsername, evaluationId },
            update: { attendance, syncedAt },
            upsert: true,
          },
        })
      }
    }
  }

  return writes
}

/**
 * Brings every student's mirrored attendance up to date from one sheet read, at
 * most once per interval. Best-effort: the slot list carries on with what the
 * mirror already holds, and a booking still checks the sheet for itself.
 */
export async function refreshAttendanceMirror() {
  try {
    if (!(await claimMirrorRefresh())) {
      return
    }

    const profiles = await listAllStudentProfiles({ timeoutMs: GATE_SHEETS_TIMEOUT_MS })
    const mirrorRows = await EvaluationAttendance.find({}, 'studentUsername evaluationId attendance').lean()
    const writes = attendanceMirrorWrites(profiles, mirrorRows)

    if (writes.length > 0) {
      await EvaluationAttendance.bulkWrite(writes, { ordered: false })
    }
  } catch (err) {
    console.error('Attendance mirror refresh failed:', err.message)
  }
}

/**
 * One student's attendance for one evaluation: the Sheet when it can be read,
 * otherwise the last mirrored value, so a Sheets outage never blocks anyone.
 */
export async function currentAttendance(studentUsername, evaluationId) {
  try {
    return (await getAttendanceMap(studentUsername))[evaluationId]
  } catch (err) {
    console.error('Live attendance check failed, using the mirror:', err.message)
    return (await getMirroredAttendance(studentUsername))[evaluationId] ?? null
  }
}

// Any recorded attendance (Present or Absent) blocks a further booking for
// that evaluation — only a blank cell is eligible. The one exception is a
// re-viva: an Absent student an admin has freed for rebooking. The unique
// (studentUsername, evaluationId) booking index still lets them hold only one.
//
// The Sheet decides whenever it can be read. When it cannot, the last mirrored
// value decides instead, because a Sheets failure must never block a booking.
// A marked student who slips past a stale mirror is still normally stopped by
// the (studentUsername, evaluationId) unique index on the booking they hold.
export async function assertEligibleForEvaluation(studentUsername, evaluationId) {
  const attendance = await currentAttendance(studentUsername, evaluationId)

  if (attendance === null) {
    return
  }

  if (attendance === ATTENDANCE.absent && (await findRevivas([studentUsername], evaluationId)).size > 0) {
    return
  }

  throw new AppError(
    'You have already been evaluated and are not eligible to book another slot.',
    409,
    'ALREADY_EVALUATED',
  )
}
