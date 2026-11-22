import { Slot } from '../models/Slot.js'
import { Booking } from '../models/Booking.js'
import { AppError } from '../utils/AppError.js'
import { EVALUATIONS, getEvaluation, totalMarksFor, ATTENDANCE } from '../config/rubrics.js'
import { listAllStudentProfiles } from './studentDirectoryService.js'
import { latestReleasedEvaluationId } from './slotService.js'

// The Marks tab: how totals are spread, as counts per 10-mark range. Only
// counts leave this service, never a name or an individual mark, which is what
// lets any admin see another mentor's spread (see backend.md rule 8).

export const ALL = 'all'
const BIN_WIDTH = 10
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * Totals counted into 10-mark ranges: 0–9, 10–19, … with the last range
 * closed at the maximum (40–50, 60–70, 110–120), so a full score has a bar.
 */
export function binTotals(totals, maxTotal) {
  const binCount = Math.ceil(maxTotal / BIN_WIDTH)
  const bins = Array.from({ length: binCount }, (_, i) => ({
    from: i * BIN_WIDTH,
    to: i === binCount - 1 ? maxTotal : i * BIN_WIDTH + BIN_WIDTH - 1,
    count: 0,
  }))

  for (const total of totals) {
    const index = Math.min(Math.floor(total / BIN_WIDTH), binCount - 1)
    bins[Math.max(index, 0)].count++
  }

  const sorted = [...totals].sort((a, b) => a - b)
  const n = sorted.length
  const mean = n ? round1(sorted.reduce((sum, t) => sum + t, 0) / n) : null
  const median = n ? (n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2) : null

  return { bins, count: n, mean, median }
}

function round1(value) {
  return Math.round(value * 10) / 10
}

/**
 * One evaluation's outcome for a student: 'present' with a total, 'absent', or
 * 'unmarked'. Present means the attendance cell says so — a stray score with
 * no attendance is not yet a recorded viva.
 */
export function outcomeFor(profile, evaluationId) {
  const result = profile?.evaluations?.[evaluationId] ?? null

  if (!result) return { state: 'unmarked' }
  if (result.attendance === ATTENDANCE.absent) return { state: 'absent' }
  if (result.attendance === ATTENDANCE.present && Number.isFinite(result.total)) {
    return { state: 'present', total: result.total }
  }
  return { state: 'unmarked' }
}

/**
 * Chart 1: one evaluation, narrowed to a mentor and a day. Each student counts
 * once, under their latest booking for the evaluation — a student freed and
 * rebooked would otherwise appear under two mentors.
 */
export function buildMentorDistribution({ evaluation, slots, bookings, profiles, mentor, date }) {
  const slotById = new Map(slots.map((slot) => [String(slot._id), slot]))
  const latestByStudent = new Map()

  for (const booking of bookings) {
    const slot = slotById.get(String(booking.slotId))
    if (!slot) continue

    const current = latestByStudent.get(booking.studentUsername)
    if (!current || new Date(booking.bookedAt) > new Date(current.booking.bookedAt)) {
      latestByStudent.set(booking.studentUsername, { booking, slot })
    }
  }

  const totals = []
  let absent = 0
  let unmarked = 0

  for (const [username, { slot }] of latestByStudent) {
    if (mentor !== ALL && slot.adminUsername !== mentor) continue
    if (date !== ALL && slot.date !== date) continue

    const outcome = outcomeFor(profiles.get(username), evaluation.id)
    if (outcome.state === 'present') totals.push(outcome.total)
    else if (outcome.state === 'absent') absent++
    else unmarked++
  }

  const { bins, count, mean, median } = binTotals(totals, totalMarksFor(evaluation))
  return {
    maxTotal: totalMarksFor(evaluation),
    bins,
    present: count,
    absent,
    unmarked,
    mean,
    median,
  }
}

/**
 * Chart 2: Mid-Point + Final summed per student, over the whole directory.
 * Only a student present with a total in every evaluation is charted; anyone
 * still waiting on one, or absent from one, would read as a low scorer.
 */
export function buildCombinedDistribution({ evaluations, profiles }) {
  const maxTotal = evaluations.reduce((sum, e) => sum + totalMarksFor(e), 0)
  const totals = []
  let missingOne = 0
  let absentInOne = 0

  for (const profile of profiles.values()) {
    const outcomes = evaluations.map((e) => outcomeFor(profile, e.id))

    if (outcomes.every((o) => o.state === 'present')) {
      totals.push(outcomes.reduce((sum, o) => sum + o.total, 0))
    } else if (outcomes.some((o) => o.state === 'absent')) {
      absentInOne++
    } else if (outcomes.some((o) => o.state === 'present')) {
      missingOne++
    }
  }

  const { bins, count, mean, median } = binTotals(totals, maxTotal)
  return { maxTotal, bins, count, mean, median, missingOne, absentInOne }
}

// The mentors who examined this evaluation, the requester first so their own
// students are always the first choice.
export function mentorsFor(slots, requester) {
  const byUsername = new Map()
  for (const slot of slots) {
    if (!byUsername.has(slot.adminUsername)) {
      byUsername.set(slot.adminUsername, {
        username: slot.adminUsername,
        name: slot.adminName || slot.adminUsername,
      })
    }
  }

  return [...byUsername.values()].sort((a, b) => {
    if (a.username === requester) return -1
    if (b.username === requester) return 1
    return a.name.localeCompare(b.name)
  })
}

export function datesFor(slots, mentor) {
  const dates = new Set(
    slots.filter((s) => mentor === ALL || s.adminUsername === mentor).map((s) => s.date),
  )
  return [...dates].sort()
}

function validationError(message) {
  return new AppError(message, 400, 'VALIDATION_ERROR')
}

export async function getMarksDistribution(adminUsername, query = {}) {
  if (query.evaluationId !== undefined && !getEvaluation(query.evaluationId)) {
    throw validationError('Unknown evaluation.')
  }
  if (query.date !== undefined && query.date !== ALL && !DATE_PATTERN.test(query.date)) {
    throw validationError('Date must be YYYY-MM-DD.')
  }

  const evaluationId =
    query.evaluationId ?? (await latestReleasedEvaluationId()) ?? EVALUATIONS[0].id
  const evaluation = getEvaluation(evaluationId)
  const slots = await Slot.find({ evaluationId }, 'date adminUsername adminName').lean()

  const mentors = mentorsFor(slots, adminUsername)
  // A mentor with no slots in this evaluation (say, after switching from Final
  // to Mid-Point) falls back to the caller's own students rather than failing.
  const requested = query.mentor ?? adminUsername
  const mentor =
    requested === ALL || mentors.some((m) => m.username === requested) ? requested : adminUsername
  const date = query.date ?? ALL

  // One live sheet read feeds both charts; nothing here is cached.
  const [bookings, profiles] = await Promise.all([
    Booking.find(
      { slotId: { $in: slots.map((s) => s._id) } },
      'slotId studentUsername bookedAt',
    ).lean(),
    listAllStudentProfiles(),
  ])

  return {
    evaluation: { id: evaluation.id, label: evaluation.label, maxTotal: totalMarksFor(evaluation) },
    evaluations: EVALUATIONS.map((e) => ({ id: e.id, label: e.label, maxTotal: totalMarksFor(e) })),
    requester: adminUsername,
    mentor,
    date,
    mentors,
    dates: datesFor(slots, mentor),
    distribution: buildMentorDistribution({ evaluation, slots, bookings, profiles, mentor, date }),
    combined: buildCombinedDistribution({ evaluations: EVALUATIONS, profiles }),
  }
}
