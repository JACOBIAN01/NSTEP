import { AdminConfig } from '../models/AdminConfig.js'
import { Slot } from '../models/Slot.js'
import { Booking } from '../models/Booking.js'
import { SyncFailure } from '../models/SyncFailure.js'
import { ScheduleLock } from '../models/ScheduleLock.js'
import { AppError } from '../utils/AppError.js'
import { assertValidObjectId } from '../utils/validation.js'
import { assertOwnsSlot } from '../utils/ownership.js'
import { runTransaction } from '../utils/txn.js'
import { deleteBookingLogRows } from './sheetsSyncService.js'
import { assignVivaWindows, SLOT_CAPACITY, slotStartMinutes, ticksForSlot, instantFor, hasSlotStarted } from './vivaSchedule.js'
import { listStudentProfiles } from './studentDirectoryService.js'
import { getReleaseMap } from './marksReleaseService.js'
import { getMirroredAttendance, refreshAttendanceMirror } from './evaluationGateService.js'
import { getEvaluation, EVALUATIONS, ATTENDANCE } from '../config/rubrics.js'
import { findRevivas, revivaKey, revivaMaxTotal } from './revivaService.js'

// Each admin manages only their own slots. Deliberately silent when the slot
// doesn't exist at all — the caller is expected to have already tried (and
// failed) the operation it actually wants, and reports that as its own 404;
// this only ever escalates an existing slot belonging to someone else to 403.
async function assertSlotOwnership(slotId, adminUsername) {
  const slot = await Slot.findById(slotId, 'adminUsername')
  assertOwnsSlot(slot, adminUsername)
}

// The fields every client-facing slot shape shares, regardless of who's
// asking or what else they need alongside them (admin-only fields here,
// booking-only fields in student.routes.js's /bookings/me).
export function pickSlotFields(slot) {
  return {
    id: slot._id,
    date: slot.date,
    startHour: slot.startHour,
    endHour: slot.endHour,
    startMinute: slot.startMinute,
    endMinute: slot.endMinute,
  }
}

function toSlotDTO(slot) {
  return {
    ...pickSlotFields(slot),
    // Lets the admin grid show a started slot as Closed without re-deriving
    // an IST instant from the wall-clock fields in the browser.
    startsAt: instantFor(slot.date, slotStartMinutes(slot)),
    isOpenByAdmin: slot.isOpenByAdmin,
    bookedCount: slot.bookedCount,
    // Surfaced so the gate is visible on the admin's own slot table, not just
    // enforced invisibly against students.
    evaluationId: slot.evaluationId ?? null,
  }
}

// Fat-finger insurance (e.g. a wrong end-year), not a business rule.
const MAX_DAYS_PER_RELEASE = 90

const QUARTER_HOURS = [0, 15, 30, 45]

function todayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false
  }

  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))

  // Date auto-rolls over invalid components (e.g. Feb 30 -> Mar 2); round-tripping
  // the parsed value back to y/m/d catches that instead of silently accepting it.
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

function validateDayHourBlocks(hourBlocks) {
  if (!Array.isArray(hourBlocks) || hourBlocks.length === 0) {
    throw new AppError('Each day needs a non-empty array of hour blocks.', 400, 'VALIDATION_ERROR')
  }

  const seenStartTimes = new Set()

  for (const block of hourBlocks) {
    const { startHour, endHour } = block ?? {}
    // Absent means on the hour, so a payload written before start minutes
    // existed still describes the slot it always described.
    const startMinute = block?.startMinute ?? 0
    const endMinute = block?.endMinute ?? 0

    // Vivas run 10 AM to 7 PM — a 7 PM start still runs a full hour to 8 PM,
    // so 19 (not 18) is the last valid start hour.
    if (
      !Number.isInteger(startHour) ||
      !Number.isInteger(endHour) ||
      startHour < 10 ||
      startHour > 19 ||
      endHour !== startHour + 1
    ) {
      throw new AppError(
        'Each hour block must have an integer startHour (10-19) and endHour = startHour + 1.',
        400,
        'VALIDATION_ERROR',
      )
    }

    // A block is still exactly one hour, so its end minute always matches its
    // start minute — anything else would be a different duration, not a
    // different start time.
    if (!QUARTER_HOURS.includes(startMinute) || endMinute !== startMinute) {
      throw new AppError(
        `Each hour block must start on a quarter hour (${QUARTER_HOURS.join(', ')}) and end on the same minute.`,
        400,
        'VALIDATION_ERROR',
      )
    }

    const startTime = startHour * 60 + startMinute

    if (seenStartTimes.has(startTime)) {
      throw new AppError(
        `Duplicate hour block starting at ${startHour}:${String(startMinute).padStart(2, '0')}.`,
        400,
        'VALIDATION_ERROR',
      )
    }

    seenStartTimes.add(startTime)
  }
}

function validateDay(day) {
  const { date, hourBlocks } = day ?? {}

  if (!isValidCalendarDate(date)) {
    throw new AppError(`"${date}" is not a valid date (expected YYYY-MM-DD).`, 400, 'VALIDATION_ERROR')
  }

  if (date < todayIST()) {
    throw new AppError(`"${date}" is in the past.`, 400, 'VALIDATION_ERROR')
  }

  validateDayHourBlocks(hourBlocks)
}

async function upsertSlot({
  date,
  startHour,
  endHour,
  startMinute,
  endMinute,
  batchId,
  adminUsername,
  adminName,
  evaluationId,
  session,
}) {
  // Matches on the whole start time *and* the admin, so 10:00 and 10:15 on one
  // date are two slots rather than one being mistaken for the other — and so
  // two different admins releasing the identical date and time each get their
  // own slot rather than one reopening the other's.
  const identity = { adminUsername, date, startHour, startMinute }

  try {
    await Slot.findOneAndUpdate(
      identity,
      // evaluationId is set once, same as batchId/adminName — a later
      // re-release of this same time never overwrites it.
      { $setOnInsert: { endHour, endMinute, batchId, adminName, evaluationId }, $set: { isOpenByAdmin: true } },
      { upsert: true, session },
    )
  } catch (err) {
    if (err.code !== 11000) {
      throw err
    }
    // Lost a race with a concurrent release targeting the same not-yet-existing
    // slot — the other call's insert already exists now, so just reopen it.
    await Slot.findOneAndUpdate(identity, { $set: { isOpenByAdmin: true } }, { session })
  }
}

// Same bound and reason as deleteSlot's below: an unbounded withTransaction
// retries a write-conflicted transaction for up to two minutes rather than
// failing fast.
const RELEASE_TRANSACTION_TIMEOUT_MS = 5000

// Every release must now say which evaluation it's for — there is no more
// "ungated" release going forward. Pre-existing slots created before this
// requirement keep their null evaluationId and stay bookable as before; this
// only closes the door on creating new ones that way.
function validateEvaluationId(evaluationId) {
  if (!getEvaluation(evaluationId)) {
    throw new AppError('evaluationId is required and must be "midPoint" or "final".', 400, 'VALIDATION_ERROR')
  }
  return evaluationId
}

export async function createSlots({ days, changedBy, adminUsername, adminName, evaluationId }) {
  if (!Array.isArray(days) || days.length === 0) {
    throw new AppError('days must be a non-empty array.', 400, 'VALIDATION_ERROR')
  }

  if (days.length > MAX_DAYS_PER_RELEASE) {
    throw new AppError(`A single release can cover at most ${MAX_DAYS_PER_RELEASE} days.`, 400, 'VALIDATION_ERROR')
  }

  const validEvaluationId = validateEvaluationId(evaluationId)

  const seenDates = new Set()

  for (const day of days) {
    if (seenDates.has(day?.date)) {
      throw new AppError(`Duplicate date "${day.date}" in the same release.`, 400, 'VALIDATION_ERROR')
    }
    seenDates.add(day.date)
    validateDay(day)
  }

  // The batch record and every slot it produces commit together or not at
  // all — previously the batch record was written first with no transaction,
  // so any interruption partway through the per-slot loop (a timeout, a
  // dropped connection) left a batch with no slots behind it, visible forever
  // afterward in Coverage/batches as a phantom "0 slots" release.
  return runTransaction(
    async (session) => {
      const [config] = await AdminConfig.create(
        [{ type: 'slot_release', data: { days, evaluationId: validEvaluationId }, changedBy }],
        { session },
      )
      const batchId = config._id
      let slotCount = 0

      for (const { date, hourBlocks } of days) {
        for (const block of hourBlocks) {
          await upsertSlot({
            date,
            startHour: block.startHour,
            endHour: block.endHour,
            startMinute: block.startMinute ?? 0,
            endMinute: block.endMinute ?? 0,
            batchId,
            adminUsername,
            adminName,
            evaluationId: validEvaluationId,
            session,
          })
          slotCount += 1
        }
      }

      return { batchId, slotCount }
    },
    {
      timeoutMS: RELEASE_TRANSACTION_TIMEOUT_MS,
      contentionMessage: 'Releasing these slots is taking longer than expected. Please try again.',
      contentionCode: 'RELEASE_CONTENTION_TIMEOUT',
    },
  )
}

// The evaluation people most likely mean right now: whichever was released last.
// Shared by Coverage and the student seat counter so both agree.
export async function latestReleasedEvaluationId() {
  const slot = await Slot.findOne({ evaluationId: { $type: 'string' } }, 'evaluationId').sort({
    createdAt: -1,
    _id: -1,
  })

  return slot?.evaluationId ?? EVALUATIONS[0].id
}

// Scoped to the calling admin — each admin manages their own releases only,
// with no visibility into another admin's slots.
export async function listSlots(adminUsername) {
  const slots = await Slot.find({ adminUsername }).sort({ date: 1, startHour: 1, startMinute: 1 })
  return slots.map(toSlotDTO)
}

export async function listOpenSlots(studentUsername) {
  // Earlier days can never be booked and My Bookings already shows the student's
  // own history, so they would only grow every poll. Today stays in full, with
  // anything already started reporting as closed below.
  const slots = await Slot.find({ isOpenByAdmin: true, date: { $gte: todayIST() } }).sort({
    date: 1,
    startHour: 1,
    startMinute: 1,
  })

  const myBookings = await Booking.find({ studentUsername }, 'slotId batchId evaluationId')
  const bookedSlotIds = new Set(myBookings.map((b) => b.slotId.toString()))
  const bookedBatchIds = new Set(myBookings.map((b) => b.batchId.toString()))
  // A pending booking for this evaluation blocks another one anywhere else,
  // not just within its own batch — same rule bookSlot's unique index enforces.
  const bookedEvaluationIds = new Set(myBookings.filter((b) => b.evaluationId).map((b) => b.evaluationId))

  // The same ticks bookSlot's transaction checks, read here for display so a
  // conflict shows before the student tries to book it rather than only after.
  const myLocks = await ScheduleLock.find({ studentUsername }, 'date tick')
  const occupiedTicks = new Set(myLocks.map((l) => `${l.date}|${l.tick}`))

  // Read from the Mongo mirror, never the sheet per student: every signed-in
  // student polls this list, and the status here is only a preview — bookSlot
  // still checks the sheet itself. Nothing bookable and gated in view means no
  // reason to refresh at all.
  if (slots.some((slot) => slot.evaluationId && !hasSlotStarted(slot))) {
    await refreshAttendanceMirror()
  }

  const attendance = await getMirroredAttendance(studentUsername)
  const revivas = await findRevivas([studentUsername])

  const byDate = new Map()

  for (const slot of slots) {
    if (!byDate.has(slot.date)) {
      byDate.set(slot.date, [])
    }

    const overlapsExistingBooking = ticksForSlot(slot).some((tick) => occupiedTicks.has(`${slot.date}|${tick}`))
    const recorded = slot.evaluationId ? (attendance[slot.evaluationId] ?? null) : null
    // A re-viva (Absent, then freed by an admin) may book again, as bookSlot allows.
    const isReviva = recorded === ATTENDANCE.absent && revivas.has(revivaKey(studentUsername, slot.evaluationId))
    const alreadyEvaluated = recorded !== null && !isReviva

    let status
    if (bookedSlotIds.has(slot._id.toString())) {
      status = 'bookedByMe'
    } else if (hasSlotStarted(slot)) {
      status = 'closed'
    } else if (
      bookedBatchIds.has(slot.batchId.toString()) ||
      overlapsExistingBooking ||
      (slot.evaluationId && bookedEvaluationIds.has(slot.evaluationId))
    ) {
      status = 'blockedByOtherBooking'
    } else if (alreadyEvaluated) {
      status = 'alreadyEvaluated'
    } else if (slot.bookedCount >= SLOT_CAPACITY) {
      status = 'full'
    } else {
      status = 'open'
    }

    byDate.get(slot.date).push({
      id: slot._id,
      startHour: slot.startHour,
      endHour: slot.endHour,
      startMinute: slot.startMinute,
      endMinute: slot.endMinute,
      bookedCount: slot.bookedCount,
      adminName: slot.adminName,
      evaluationId: slot.evaluationId ?? null,
      status,
    })
  }

  return Array.from(byDate, ([date, slots]) => ({ date, slots }))
}

// A concurrent booking on the same slot writes to the same slot document, so the
// two transactions conflict and one is retried. Bounded for the same reason as the
// booking transaction: an unbounded withTransaction retries for up to 2 minutes.
const DELETE_TRANSACTION_TIMEOUT_MS = 5000

// Removes a released slot along with every booking on it. This is the only path
// that deletes booking records, and it is deliberately destructive: it exists so
// that students stranded on a cancelled slot are freed from their one-booking-per-
// batch allowance and can book elsewhere in the same release.
export async function deleteSlot(slotId, changedBy) {
  assertValidObjectId(slotId, 'slot')

  const removedBookingIds = await runTransaction(
    async (session) => {
      const slot = await Slot.findById(slotId).session(session)

      if (!slot) {
        throw new AppError('Slot not found.', 404, 'NOT_FOUND')
      }

      assertOwnsSlot(slot, changedBy)

      const bookings = await Booking.find({ slotId }, 'studentUsername bookedAt').session(session)
      const bookingIds = bookings.map((b) => b._id)

      // Written before the deletes, inside the same transaction: once the bookings
      // are gone nothing else records who held them.
      await AdminConfig.create(
        [
          {
            type: 'slot_deletion',
            data: {
              slotId: slot._id,
              date: slot.date,
              startHour: slot.startHour,
              endHour: slot.endHour,
              startMinute: slot.startMinute,
              endMinute: slot.endMinute,
              removedBookings: bookings.map((b) => ({
                studentUsername: b.studentUsername,
                bookedAt: b.bookedAt,
              })),
            },
            changedBy,
          },
        ],
        { session },
      )

      await Booking.deleteMany({ slotId }).session(session)
      await Slot.deleteOne({ _id: slotId }).session(session)

      // An unresolved failure row would let the retry job re-append these
      // bookings to the sheet after the cleanup below has already run.
      await SyncFailure.deleteMany({ bookingId: { $in: bookingIds } }).session(session)

      // Frees the ticks every removed booking claimed.
      await ScheduleLock.deleteMany({ bookingId: { $in: bookingIds } }).session(session)

      return bookingIds
    },
    {
      timeoutMS: DELETE_TRANSACTION_TIMEOUT_MS,
      contentionMessage: 'This slot is receiving a lot of requests right now. Please try again in a moment.',
      contentionCode: 'DELETE_CONTENTION_TIMEOUT',
    },
  )

  // Best-effort, non-blocking: the deletion is already committed above. A Sheets
  // outage must never turn a successful deletion into an error for the admin.
  deleteBookingLogRows(removedBookingIds.map(String)).catch((err) => {
    console.error('Booking log cleanup failed:', err.message)
  })

  return { removedBookings: removedBookingIds.length }
}

export async function setSlotOpenState(slotId, isOpenByAdmin, adminUsername) {
  assertValidObjectId(slotId, 'slot')

  const slot = await Slot.findOneAndUpdate({ _id: slotId, adminUsername }, { isOpenByAdmin }, { new: true })

  if (!slot) {
    await assertSlotOwnership(slotId, adminUsername)
    throw new AppError('Slot not found.', 404, 'NOT_FOUND')
  }

  return toSlotDTO(slot)
}

/**
 * One slot with everyone booked into it: viva window, directory details and
 * existing marks per student.
 *
 * The directory is read once for the whole roster rather than once per student,
 * so the page costs a fixed two round trips no matter how many are booked.
 */
export async function getSlotRoster(slotId, adminUsername) {
  assertValidObjectId(slotId, 'slot')

  const slot = await Slot.findById(slotId)

  if (!slot) {
    throw new AppError('Slot not found.', 404, 'NOT_FOUND')
  }

  assertOwnsSlot(slot, adminUsername)

  const bookings = await Booking.find({ slotId }, 'studentUsername bookedAt evaluationId')
  const ordered = assignVivaWindows(slotStartMinutes(slot), bookings)
  const usernames = ordered.map(({ booking }) => booking.studentUsername)
  const [profiles, releaseMap, revivas, freedEntries] = await Promise.all([
    listStudentProfiles(usernames),
    getReleaseMap(usernames),
    findRevivas(usernames),
    AdminConfig.find(
      { type: 'booking_evaluation_freed', 'data.bookingId': { $in: bookings.map((b) => b._id) } },
      'data.bookingId data.evaluationId',
    ).lean(),
  ])
  const freedFor = new Map(freedEntries.map((entry) => [String(entry.data.bookingId), entry.data.evaluationId]))

  return {
    slot: toSlotDTO(slot),
    students: ordered.map(({ booking, viva }) => {
      const profile = profiles.get(booking.studentUsername) ?? null
      // Only the student's new booking (still holding the evaluation) is the
      // re-viva; the booking they were freed from carries freedFor instead.
      const freedAt = booking.evaluationId && revivas.get(revivaKey(booking.studentUsername, booking.evaluationId))

      return {
        bookingId: booking._id,
        userId: booking.studentUsername,
        // Non-null only for a booking still holding a per-evaluation
        // uniqueness key — what the roster's "Free for Rebooking" action
        // needs to decide whether it applies to this student.
        evaluationId: booking.evaluationId,
        // A booking whose student is missing from the directory still has to
        // render — the booking is the authoritative record, not the sheet row.
        name: profile?.name ?? '',
        enrollmentNo: profile?.enrollmentNo ?? '',
        email: profile?.email ?? '',
        inDirectory: profile !== null,
        bookedAt: booking.bookedAt,
        viva: {
          position: viva.position,
          startLabel: viva.startLabel,
          endLabel: viva.endLabel,
          // Labels are IST wall-clock strings for display; these are the same
          // window as absolute instants, which is what a status comparison needs.
          startsAt: instantFor(slot.date, viva.startMinutes),
          endsAt: instantFor(slot.date, viva.endMinutes),
        },
        evaluations: profile?.evaluations ?? null,
        submissionLinks: profile?.submissionLinks ?? null,
        released: releaseMap.get(booking.studentUsername),
        reviva: freedAt
          ? {
              evaluationId: booking.evaluationId,
              maxTotal: revivaMaxTotal(getEvaluation(booking.evaluationId)),
              freedAt,
            }
          : null,
        freedFor: freedFor.get(String(booking._id)) ?? null,
      }
    }),
  }
}
