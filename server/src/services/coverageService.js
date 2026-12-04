import { Slot } from '../models/Slot.js'
import { Booking } from '../models/Booking.js'
import { AdminConfig } from '../models/AdminConfig.js'
import { EVALUATIONS, getEvaluation, ATTENDANCE } from '../config/rubrics.js'
import { AppError } from '../utils/AppError.js'
import {
  SLOT_CAPACITY,
  IST_OFFSET_MINUTES,
  seatsFor,
  hasSlotStarted,
  instantFor,
  slotStartMinutes,
  slotEndMinutes,
} from './vivaSchedule.js'
import { listAllCredentialProfiles } from './sheetsSyncService.js'
import { latestReleasedEvaluationId } from './slotService.js'
import {
  getMirroredAttendanceForEvaluation,
  refreshAttendanceMirror,
} from './evaluationGateService.js'

function todayIST(now) {
  return new Date(now.getTime() + IST_OFFSET_MINUTES * 60 * 1000).toISOString().slice(0, 10)
}

// Seats a student could actually book right now.
function bookableSeats(slot, now) {
  if (!slot.isOpenByAdmin || hasSlotStarted(slot, now)) {
    return 0
  }
  return Math.max(SLOT_CAPACITY - slot.bookedCount, 0)
}

function rollUp(slots, finished, now) {
  const seatCount = slots.reduce((sum, slot) => sum + seatsFor(slot.bookedCount), 0)
  const bookedCount = slots.reduce((sum, slot) => sum + slot.bookedCount, 0)

  return {
    slotCount: slots.length,
    seatCount,
    bookedCount,
    // A finished evaluation has nothing left to book, so "free" there means the
    // seats that went unused; otherwise only seats still open to students count.
    seatsFree: finished
      ? seatCount - bookedCount
      : slots.reduce((sum, slot) => sum + bookableSeats(slot, now), 0),
  }
}

function groupBy(items, keyOf) {
  const groups = new Map()

  for (const item of items) {
    const key = keyOf(item)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }

  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))
}

function slotEnd(slot) {
  return instantFor(slot.date, slotEndMinutes(slot))
}

function statusFor(attendance, studentSlots, now) {
  if (attendance === ATTENDANCE.present) return 'present'
  if (attendance === ATTENDANCE.absent) return 'absent'
  if (studentSlots.length === 0) return 'needsSlot'
  return studentSlots.some((slot) => slotEnd(slot) > now) ? 'booked' : 'marksPending'
}

function latestSlot(slots) {
  return slots.reduce(
    (latest, slot) =>
      !latest ||
      instantFor(slot.date, slotStartMinutes(slot)) >
        instantFor(latest.date, slotStartMinutes(latest))
        ? slot
        : latest,
    null,
  )
}

// A freed booking stays on the record but no longer gives its student a place.
function groupActiveSlotsByStudent(slotById, bookings, freedBookingIds) {
  const activeSlotsByStudent = new Map()
  for (const booking of bookings) {
    if (!freedBookingIds.has(String(booking._id))) {
      const held = activeSlotsByStudent.get(booking.studentUsername) ?? []
      activeSlotsByStudent.set(booking.studentUsername, [
        ...held,
        slotById.get(String(booking.slotId)),
      ])
    }
  }
  return activeSlotsByStudent
}

/**
 * One evaluation's coverage from data already loaded. Slots decide which
 * evaluation a booking belongs to, because older bookings carry no evaluationId
 * of their own and a freed booking has had its cleared.
 *
 * An evaluation is finished once it has slots and all of them have started. A
 * finished one is reported as a complete record; an unfinished one looks only
 * forward, at what students can still book.
 */
export function buildCoverage({
  evaluationId,
  slots,
  bookings,
  profiles,
  attendance,
  freedBookingIds,
  now = new Date(),
}) {
  const slotById = new Map(slots.map((slot) => [String(slot._id), slot]))
  const ownBookings = bookings.filter((booking) => slotById.has(String(booking.slotId)))
  const finished = slots.length > 0 && slots.every((slot) => hasSlotStarted(slot, now))
  const today = todayIST(now)
  const slotsInView = finished ? slots : slots.filter((slot) => slot.date >= today)

  const activeSlotsByStudent = groupActiveSlotsByStudent(slotById, ownBookings, freedBookingIds)

  const students = [...profiles].map(([userId, profile]) => {
    const held = activeSlotsByStudent.get(userId) ?? []
    const slot = latestSlot(held)

    return {
      userId,
      name: profile.name,
      email: profile.email,
      status: statusFor(attendance.get(userId) ?? null, held, now),
      slot: slot && {
        date: slot.date,
        startHour: slot.startHour,
        startMinute: slot.startMinute,
        endHour: slot.endHour,
        endMinute: slot.endMinute,
        adminName: slot.adminName,
      },
    }
  })

  const countOf = (status) => students.filter((student) => student.status === status).length
  const needsSlotCount = countOf('needsSlot')
  const seatsBookable = slots.reduce((sum, slot) => sum + bookableSeats(slot, now), 0)
  const shortfall = finished ? 0 : Math.max(needsSlotCount - seatsBookable, 0)
  const bookedUsernames = new Set(ownBookings.map((booking) => booking.studentUsername))

  return {
    evaluationId,
    evaluations: EVALUATIONS.map(({ id, label }) => ({ id, label })),
    finished,
    slotCount: slots.length,
    closedUpcomingSlotCount: slots.filter(
      (slot) => !slot.isOpenByAdmin && !hasSlotStarted(slot, now),
    ).length,
    seatCount: slots.reduce((sum, slot) => sum + seatsFor(slot.bookedCount), 0),
    seatsTaken: ownBookings.length,
    seatsBookable,
    shortfall,
    slotsToRelease: Math.ceil(shortfall / SLOT_CAPACITY),
    studentCount: profiles.size,
    needsSlotCount,
    bookedCount: bookedUsernames.size,
    marksPendingCount: countOf('marksPending'),
    presentCount: countOf('present'),
    absentCount: countOf('absent'),
    students,
    unknownBooked: [...bookedUsernames].filter((username) => !profiles.has(username)),
    days: groupBy(slotsInView, (slot) => slot.date).map(([date, daySlots]) => ({
      date,
      ...rollUp(daySlots, finished, now),
    })),
    byAdmin: groupBy(slotsInView, (slot) => slot.adminUsername).map(
      ([adminUsername, adminSlots]) => ({
        adminUsername,
        adminName: adminSlots[0].adminName,
        ...rollUp(adminSlots, finished, now),
      }),
    ),
  }
}

/**
 * Each mentor's complete record for one evaluation: the slots they released,
 * split into finished ("given") and upcoming, and how many of their students were marked present or
 * absent. A student counts towards the mentor of their latest active slot, the
 * same slot Coverage shows for them.
 */
export function buildMentorHistory({
  slots,
  bookings,
  attendance,
  freedBookingIds,
  now = new Date(),
}) {
  const slotById = new Map(slots.map((slot) => [String(slot._id), slot]))
  const ownBookings = bookings.filter((booking) => slotById.has(String(booking.slotId)))
  const activeSlotsByStudent = groupActiveSlotsByStudent(slotById, ownBookings, freedBookingIds)

  const attendanceByAdmin = new Map()
  for (const [username, held] of activeSlotsByStudent) {
    const mark = attendance.get(username)
    if (mark !== ATTENDANCE.present && mark !== ATTENDANCE.absent) continue

    const { adminUsername } = latestSlot(held)
    const counts = attendanceByAdmin.get(adminUsername) ?? { presentCount: 0, absentCount: 0 }
    counts[mark === ATTENDANCE.present ? 'presentCount' : 'absentCount'] += 1
    attendanceByAdmin.set(adminUsername, counts)
  }

  const mentors = groupBy(slots, (slot) => slot.adminUsername).map(
    ([adminUsername, adminSlots]) => {
      const { presentCount, absentCount } = attendanceByAdmin.get(adminUsername) ?? {
        presentCount: 0,
        absentCount: 0,
      }
      // A slot is "given" once it has finished: an hour the mentor actually spent.
      const slotsGiven = adminSlots.filter((slot) => slotEnd(slot) <= now).length
      return {
        adminUsername,
        adminName: adminSlots[0].adminName,
        slotsGiven,
        slotsUpcoming: adminSlots.length - slotsGiven,
        totalSlots: adminSlots.length,
        presentCount,
        absentCount,
      }
    },
  )

  const sum = (field) => mentors.reduce((total, mentor) => total + mentor[field], 0)

  return {
    mentors,
    totals: {
      slotsGiven: sum('slotsGiven'),
      slotsUpcoming: sum('slotsUpcoming'),
      totalSlots: sum('totalSlots'),
      presentCount: sum('presentCount'),
      absentCount: sum('absentCount'),
    },
  }
}

/**
 * Coverage for one evaluation, summed across every admin. Deliberately global,
 * not admin-scoped — see backend.md rule 8's Coverage exception. With no
 * evaluation requested it uses the most recently released one.
 */
export async function getCoverage(requestedEvaluationId) {
  if (requestedEvaluationId !== undefined && !getEvaluation(requestedEvaluationId)) {
    throw new AppError('Unknown evaluation.', 400, 'VALIDATION_ERROR')
  }

  const evaluationId = requestedEvaluationId ?? (await latestReleasedEvaluationId())
  const slots = await Slot.find({ evaluationId }).lean()

  // The directory is `Credentials`: the narrower, current answer to who can
  // actually log in and book. Attendance comes from the shared mirror, so this
  // page adds no per-student sheet reads.
  await refreshAttendanceMirror()

  const [bookings, profiles, attendance, freed] = await Promise.all([
    Booking.find(
      { slotId: { $in: slots.map((slot) => slot._id) } },
      'slotId studentUsername',
    ).lean(),
    listAllCredentialProfiles(),
    getMirroredAttendanceForEvaluation(evaluationId),
    AdminConfig.find(
      { type: 'booking_evaluation_freed', 'data.evaluationId': evaluationId },
      'data.bookingId',
    ).lean(),
  ])

  return buildCoverage({
    evaluationId,
    slots,
    bookings,
    profiles,
    attendance,
    freedBookingIds: new Set(freed.map((entry) => String(entry.data.bookingId))),
  })
}

/**
 * The mentor history for one evaluation, across every admin — the same
 * cross-admin exception as Coverage (backend.md rule 8).
 */
export async function getMentorHistory(evaluationId) {
  if (!getEvaluation(evaluationId)) {
    throw new AppError('Unknown evaluation.', 400, 'VALIDATION_ERROR')
  }

  const slots = await Slot.find({ evaluationId }).lean()
  await refreshAttendanceMirror()

  const [bookings, attendance, freed] = await Promise.all([
    Booking.find(
      { slotId: { $in: slots.map((slot) => slot._id) } },
      'slotId studentUsername',
    ).lean(),
    getMirroredAttendanceForEvaluation(evaluationId),
    AdminConfig.find(
      { type: 'booking_evaluation_freed', 'data.evaluationId': evaluationId },
      'data.bookingId',
    ).lean(),
  ])

  return {
    evaluationId,
    ...buildMentorHistory({
      slots,
      bookings,
      attendance,
      freedBookingIds: new Set(freed.map((entry) => String(entry.data.bookingId))),
    }),
  }
}
