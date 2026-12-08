import { Slot } from '../models/Slot.js'
import { AdminConfig } from '../models/AdminConfig.js'
import { Booking } from '../models/Booking.js'
import { SyncFailure } from '../models/SyncFailure.js'
import { ScheduleLock } from '../models/ScheduleLock.js'
import { AppError } from '../utils/AppError.js'
import { assertValidObjectId } from '../utils/validation.js'
import { assertOwnsSlot } from '../utils/ownership.js'
import { runTransaction } from '../utils/txn.js'
import { appendBookingLog, deleteBookingLogRows } from './sheetsSyncService.js'
import {
  assignVivaWindows,
  SLOT_CAPACITY,
  slotStartMinutes,
  slotEndMinutes,
  ticksForSlot,
  instantFor,
  hasSlotStarted,
} from './vivaSchedule.js'
import { EVALUATIONS, ATTENDANCE } from '../config/rubrics.js'
import { listStudentProfiles } from './studentDirectoryService.js'
import { assertEligibleForEvaluation, currentAttendance } from './evaluationGateService.js'

// Same bound and reason as removeBooking's below: a losing request under real
// contention should fail fast with a typed error, not hang for up to 2 minutes.
const BOOKING_TRANSACTION_TIMEOUT_MS = 5000

export async function bookSlot(slotId, studentUsername) {
  assertValidObjectId(slotId, 'slot')

  // A Sheets read can't participate in the Mongo transaction below, so a
  // gated slot's eligibility is checked first, outside it. If Sheets is
  // unavailable the check falls back to the Mongo mirror rather than failing
  // the booking.
  const slotPreview = await Slot.findById(slotId, 'evaluationId date startHour startMinute')

  // Time-derived closure: a started slot is closed whatever isOpenByAdmin says.
  // Checked here, ahead of the transaction, because "now" is not a field the
  // atomic capacity gate can condition on; a request landing in the same
  // instant as the start is not worth a stricter guarantee than that.
  if (slotPreview && hasSlotStarted(slotPreview)) {
    throw new AppError('This slot has already started and is closed for booking.', 400, 'NOT_OPEN')
  }

  if (slotPreview?.evaluationId) {
    await assertEligibleForEvaluation(studentUsername, slotPreview.evaluationId)
  }

  const { booking, bookedSlot } = await runTransaction(
    async (session) => {
      const slot = await Slot.findOneAndUpdate(
        { _id: slotId, isOpenByAdmin: true, bookedCount: { $lt: SLOT_CAPACITY } },
        { $inc: { bookedCount: 1 } },
        { session, new: true },
      )

      if (!slot) {
        const existing = await Slot.findById(slotId).session(session)

        if (!existing) {
          throw new AppError('Slot not found.', 404, 'NOT_FOUND')
        }
        if (!existing.isOpenByAdmin) {
          throw new AppError('This slot is not open for booking.', 400, 'NOT_OPEN')
        }
        throw new AppError('This slot is full.', 409, 'FULL')
      }

      let booking

      try {
        const created = await Booking.create(
          [{ slotId, studentUsername, batchId: slot.batchId, evaluationId: slot.evaluationId, bookedAt: new Date() }],
          { session },
        )
        booking = created[0]
      } catch (err) {
        if (err.code === 11000) {
          // Two different unique indexes can produce this: (batchId,
          // studentUsername) for a duplicate in this same release, or
          // (studentUsername, evaluationId) for a pending booking already
          // held in a *different* batch for this same evaluation — the gate
          // check above only catches attendance already marked, not this.
          if ('evaluationId' in (err.keyPattern ?? {})) {
            throw new AppError(
              'You already have a booking for this evaluation. Cancel it before booking another.',
              409,
              'ALREADY_BOOKED_FOR_EVALUATION',
            )
          }
          throw new AppError('You already have a booking for this release.', 409, 'ALREADY_BOOKED')
        }
        throw err
      }

      // Claims the slot's four quarter-hour ticks for this student. No
      // pre-check for the same reason Booking.create above has none: attempt
      // the write, let the unique index catch a real conflict. A collision
      // here means this student already holds a booking (any admin) whose
      // time overlaps this one, and aborts the whole transaction — the
      // capacity increment and the Booking insert above roll back with it.
      try {
        await ScheduleLock.insertMany(
          ticksForSlot(slot).map((tick) => ({ studentUsername, date: slot.date, tick, bookingId: booking._id })),
          { session, ordered: true },
        )
      } catch (err) {
        if (err.code === 11000) {
          throw new AppError('This overlaps a viva you already have booked.', 409, 'SCHEDULE_CONFLICT')
        }
        throw err
      }

      return { booking, bookedSlot: slot }
    },
    {
      timeoutMS: BOOKING_TRANSACTION_TIMEOUT_MS,
      contentionMessage: 'This slot is receiving a lot of requests right now. Please try again in a moment.',
      contentionCode: 'BOOKING_CONTENTION_TIMEOUT',
    },
  )

  // Best-effort, non-blocking: the booking is already committed above regardless of this outcome.
  const bookingLogPayload = {
    bookingId: booking._id.toString(),
    date: bookedSlot.date,
    // A slot can start at 10:15, so the mirror logs the whole start time rather
    // than an hour that would silently round it.
    startTime: formatStartTime(bookedSlot),
    studentUsername: booking.studentUsername,
    bookedAt: booking.bookedAt,
    source: 'booking',
  }

  appendBookingLog(bookingLogPayload).catch(async (err) => {
    console.error('Booking log sync failed:', err.message)
    try {
      await SyncFailure.create({
        bookingId: booking._id,
        payload: bookingLogPayload,
        attempts: 1,
        lastError: err.message,
      })
    } catch (persistErr) {
      console.error('Failed to record sync failure:', persistErr.message)
    }
  })

  return booking
}

// 24-hour HH:MM for the BookingLog mirror, which is read in a spreadsheet where
// an unambiguous, sortable time matters more than a friendly one.
function formatStartTime(slot) {
  return `${String(slot.startHour).padStart(2, '0')}:${String(slot.startMinute ?? 0).padStart(2, '0')}`
}

// Same bound and the same reason as the booking transaction: a concurrent
// booking on this slot writes the same slot document, so the two conflict and
// one is retried.
const REMOVAL_TRANSACTION_TIMEOUT_MS = 5000

/**
 * Drops one student from a slot the slot itself survives.
 *
 * The only other deletion path takes the whole slot with every booking on it,
 * which is far too blunt for correcting one student's mistaken booking.
 *
 * Removing frees that student's (batchId, studentUsername) key, so they can
 * book another slot in the same release — that is the point, not a side effect.
 * It also compacts the session: the viva windows behind them move fifteen
 * minutes earlier, because those windows are derived from booking order.
 */
export async function removeBooking(bookingId, changedBy) {
  assertValidObjectId(bookingId, 'booking')

  const removed = await runTransaction(
    async (session) => {
      const booking = await Booking.findById(bookingId).session(session)

      if (!booking) {
        throw new AppError('Booking not found.', 404, 'NOT_FOUND')
      }

      const slot = await Slot.findById(booking.slotId).session(session)

      assertOwnsSlot(slot, changedBy, 'This booking belongs to another admin.')

      // Written before the delete, inside the same transaction: afterwards
      // nothing else records that this student held this slot.
      await AdminConfig.create(
        [
          {
            type: 'booking_removal',
            data: {
              bookingId: booking._id,
              slotId: booking.slotId,
              date: slot?.date ?? null,
              startHour: slot?.startHour ?? null,
              startMinute: slot?.startMinute ?? null,
              studentUsername: booking.studentUsername,
              bookedAt: booking.bookedAt,
            },
            changedBy,
          },
        ],
        { session },
      )

      await Booking.deleteOne({ _id: booking._id }).session(session)

      // Atomic, and in the same transaction as the delete, so bookedCount can
      // never drift from the number of bookings. The $gt guard is what stops
      // a double removal driving it negative — the schema's min is a document
      // validator and does not apply to an update like this.
      await Slot.updateOne(
        { _id: booking.slotId, bookedCount: { $gt: 0 } },
        { $inc: { bookedCount: -1 } },
      ).session(session)

      // An unresolved failure row would let the retry job re-append this
      // booking to the sheet after the cleanup below has already run.
      await SyncFailure.deleteMany({ bookingId: booking._id }).session(session)

      // Frees the ticks this booking claimed, so the student can hold a new
      // overlapping booking again.
      await ScheduleLock.deleteMany({ bookingId: booking._id }).session(session)

      return {
        bookingId: booking._id.toString(),
        studentUsername: booking.studentUsername,
        slotId: booking.slotId.toString(),
      }
    },
    {
      timeoutMS: REMOVAL_TRANSACTION_TIMEOUT_MS,
      contentionMessage: 'This slot is receiving a lot of requests right now. Please try again in a moment.',
      contentionCode: 'REMOVAL_CONTENTION_TIMEOUT',
    },
  )

  // Best-effort, after commit: the mirror is not authoritative, so a Sheets
  // outage must never turn a successful removal into an error for the admin.
  deleteBookingLogRows([removed.bookingId]).catch((err) => {
    console.error('Booking log cleanup failed:', err.message)
  })

  return removed
}

// Same bound and reason as the other two transactions: this only touches two
// documents, but a losing request under contention should still fail fast.
const FREE_EVALUATION_TRANSACTION_TIMEOUT_MS = 5000

/**
 * Clears one booking's evaluationId so it drops out of the partial unique
 * index on (studentUsername, evaluationId), without deleting the booking.
 *
 * Unlike removeBooking, the slot's bookedCount, the roster entry, the recorded
 * marks, and any ScheduleLock rows are all left untouched — this only frees the
 * student to hold a *new* booking for the same evaluation (typically after
 * being marked absent). It is a deliberate, separate admin action, never an
 * implicit side effect of marking attendance.
 */
export async function freeEvaluationBooking(bookingId, changedBy) {
  assertValidObjectId(bookingId, 'booking')

  // Attendance lives in the Sheet, so it is read before the transaction rather
  // than inside it. Recording it is what makes a freed absentee a re-viva. The
  // checks here are repeated inside the transaction, which is what decides.
  let previousAttendance = null
  const preview = await Booking.findById(bookingId, 'slotId studentUsername evaluationId').lean()

  if (preview?.evaluationId) {
    assertOwnsSlot(
      await Slot.findById(preview.slotId, 'adminUsername').lean(),
      changedBy,
      'This booking belongs to another admin.',
    )
    previousAttendance = await currentAttendance(preview.studentUsername, preview.evaluationId)
  }

  return runTransaction(
    async (session) => {
      const booking = await Booking.findById(bookingId).session(session)

      if (!booking) {
        throw new AppError('Booking not found.', 404, 'NOT_FOUND')
      }

      if (booking.evaluationId === null) {
        throw new AppError('This booking is not tied to an evaluation.', 400, 'NOT_EVALUATION_GATED')
      }

      const slot = await Slot.findById(booking.slotId).session(session)

      assertOwnsSlot(slot, changedBy, 'This booking belongs to another admin.')

      const previousEvaluationId = booking.evaluationId

      // Written before the update, inside the same transaction — the same
      // "audit first" ordering removeBooking uses for its own correction.
      await AdminConfig.create(
        [
          {
            type: 'booking_evaluation_freed',
            data: {
              bookingId: booking._id,
              slotId: booking.slotId,
              studentUsername: booking.studentUsername,
              evaluationId: previousEvaluationId,
              previousAttendance,
            },
            changedBy,
          },
        ],
        { session },
      )

      await Booking.updateOne({ _id: booking._id }, { $set: { evaluationId: null } }).session(session)

      return {
        bookingId: booking._id.toString(),
        studentUsername: booking.studentUsername,
        evaluationId: previousEvaluationId,
        reviva: previousAttendance === ATTENDANCE.absent,
      }
    },
    {
      timeoutMS: FREE_EVALUATION_TRANSACTION_TIMEOUT_MS,
      contentionMessage: 'This booking is receiving a lot of requests right now. Please try again in a moment.',
      contentionCode: 'FREE_EVALUATION_CONTENTION_TIMEOUT',
    },
  )
}

async function listMyBookings(studentUsername) {
  return Booking.find({ studentUsername })
    .populate('slotId', 'date startHour endHour startMinute endMinute adminName adminUsername')
    .sort({ bookedAt: -1 })
}

/**
 * A student's bookings, each carrying the fifteen-minute viva window their
 * position in the slot earns them.
 *
 * The position depends on every booking on the slot, not just this student's,
 * so the slot's full roster is fetched in one $in query rather than one query
 * per booking.
 */
export async function listMyBookingsWithViva(studentUsername) {
  const myBookings = await listMyBookings(studentUsername)

  if (myBookings.length === 0) {
    return []
  }

  const slotIds = myBookings.filter((b) => b.slotId).map((b) => b.slotId._id)
  const slotRoster = await Booking.find({ slotId: { $in: slotIds } }, 'slotId bookedAt')

  const rosterBySlot = new Map()
  for (const booking of slotRoster) {
    const key = booking.slotId.toString()
    if (!rosterBySlot.has(key)) {
      rosterBySlot.set(key, [])
    }
    rosterBySlot.get(key).push(booking)
  }

  return myBookings.map((booking) => {
    if (!booking.slotId) {
      return { booking, viva: null }
    }

    const roster = rosterBySlot.get(booking.slotId._id.toString()) ?? []
    const windows = assignVivaWindows(slotStartMinutes(booking.slotId), roster)
    const mine = windows.find((w) => w.booking._id.toString() === booking._id.toString())

    return { booking, viva: mine?.viva ?? null }
  })
}

/**
 * Every slot that has at least one booking, with the students in it.
 *
 * Grouped by slot rather than listed per booking because a slot is what an
 * examiner actually runs: up to four students share one hour, one roster and
 * one marks form, so those bookings are one unit of work.
 *
 * The directory is read once for the whole list, so the cost is flat regardless
 * of how many sessions or students there are.
 */
// Which evaluations this student already has marks for. Keyed from the rubric
// config rather than a literal list, so a third evaluation needs no change here.
// A student with no directory row reports false throughout, which is accurate —
// there is nowhere for their marks to have been written.
function markedFor(profile) {
  return Object.fromEntries(
    EVALUATIONS.map((evaluation) => [evaluation.id, Boolean(profile?.evaluations?.[evaluation.id])]),
  )
}

// The recorded attendance per evaluation, null where nothing is recorded yet.
function attendanceFor(profile) {
  return Object.fromEntries(
    EVALUATIONS.map((evaluation) => [evaluation.id, profile?.evaluations?.[evaluation.id]?.attendance ?? null]),
  )
}

// Whether a student has ever held a booking under this admin — the boundary
// for GET /admin/students/:userId, since the Students directory itself is
// shared, admin-agnostic data with no owner of its own.
export async function hasBookingUnderAdmin(studentUsername, adminUsername) {
  const ownedSlotIds = await Slot.find({ adminUsername }, '_id')
  return Boolean(
    await Booking.exists({ studentUsername, slotId: { $in: ownedSlotIds.map((s) => s._id) } }),
  )
}

// Scoped to the calling admin — each admin sees only their own sessions, with
// no visibility into another admin's bookings or students.
export async function listSessions(adminUsername) {
  const ownedSlotIds = await Slot.find({ adminUsername }, '_id')
  const bookings = await Booking.find(
    { slotId: { $in: ownedSlotIds.map((s) => s._id) } },
    'slotId studentUsername bookedAt',
  ).populate('slotId', 'date startHour endHour startMinute endMinute bookedCount evaluationId')

  const bySlot = new Map()

  for (const booking of bookings) {
    // A booking whose slot was deleted has nothing to group under. Slot
    // deletion removes its bookings in the same transaction, so this only
    // guards against a mid-failure remnant.
    if (!booking.slotId) {
      continue
    }

    const key = booking.slotId._id.toString()

    if (!bySlot.has(key)) {
      bySlot.set(key, { slot: booking.slotId, bookings: [] })
    }
    bySlot.get(key).bookings.push(booking)
  }

  const profiles = await listStudentProfiles(bookings.map((b) => b.studentUsername))

  return Array.from(bySlot.values())
    .map(({ slot, bookings: slotBookings }) => ({
      slot: {
        id: slot._id,
        date: slot.date,
        startHour: slot.startHour,
        startMinute: slot.startMinute,
        endMinute: slot.endMinute,
        endHour: slot.endHour,
        // So the list can show each evaluation separately and judge each
        // session's marks against its own evaluation, not whichever is selected.
        evaluationId: slot.evaluationId ?? null,
        // The same hour as absolute instants, so the admin list can tell which
        // session is running without re-deriving it from wall-clock fields.
        startsAt: instantFor(slot.date, slotStartMinutes(slot)),
        endsAt: instantFor(slot.date, slotEndMinutes(slot)),
      },
      studentCount: slotBookings.length,
      // Viva order, so the roster reads the same here as on the details page.
      students: assignVivaWindows(slotStartMinutes(slot), slotBookings).map(({ booking }) => ({
        userId: booking.studentUsername,
        name: profiles.get(booking.studentUsername)?.name ?? '',
        // A student with no directory row has nowhere for marks to be written,
        // so they must not hold a session permanently short of its marks.
        inDirectory: profiles.get(booking.studentUsername) != null,
        marked: markedFor(profiles.get(booking.studentUsername)),
        attendance: attendanceFor(profiles.get(booking.studentUsername)),
      })),
    }))
    .sort((a, b) =>
      a.slot.date === b.slot.date
        ? slotStartMinutes(a.slot) - slotStartMinutes(b.slot)
        : a.slot.date.localeCompare(b.slot.date),
    )
}
