import mongoose from 'mongoose'
import { Slot } from '../models/Slot.js'
import { AdminConfig } from '../models/AdminConfig.js'
import { Booking } from '../models/Booking.js'
import { SyncFailure } from '../models/SyncFailure.js'
import { ScheduleLock } from '../models/ScheduleLock.js'
import { AppError } from '../utils/AppError.js'
import { appendBookingLog, deleteBookingLogRows } from './sheetsSyncService.js'
import { assignVivaWindows, slotStartMinutes, slotEndMinutes, ticksForSlot, instantFor } from './vivaSchedule.js'
import { EVALUATIONS } from '../config/rubrics.js'
import { listStudentProfiles } from './studentDirectoryService.js'

// session.withTransaction() retries the whole transaction on a write conflict
// (TransientTransactionError) and, left to its own default, keeps retrying
// silently for up to 2 minutes before giving up. Under real contention (many
// students hitting one popular slot at once) that turns a "losing" request
// into a multi-minute hang instead of a fast, clear rejection. Bounding it
// here makes contention fail fast with a typed error instead.
const BOOKING_TRANSACTION_TIMEOUT_MS = 5000

export async function bookSlot(slotId, studentUsername) {
  if (!mongoose.isValidObjectId(slotId)) {
    throw new AppError('Invalid slot id.', 400, 'VALIDATION_ERROR')
  }

  const session = await mongoose.startSession()
  let booking
  let bookedSlot

  try {
    await session.withTransaction(async () => {
      const slot = await Slot.findOneAndUpdate(
        { _id: slotId, isOpenByAdmin: true, bookedCount: { $lt: 5 } },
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

      bookedSlot = slot

      try {
        const created = await Booking.create(
          [{ slotId, studentUsername, batchId: slot.batchId, bookedAt: new Date() }],
          { session },
        )
        booking = created[0]
      } catch (err) {
        if (err.code === 11000) {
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
    }, { timeoutMS: BOOKING_TRANSACTION_TIMEOUT_MS })
  } catch (err) {
    if (err.name === 'MongoOperationTimeoutError') {
      throw new AppError(
        'This slot is receiving a lot of requests right now. Please try again in a moment.',
        503,
        'BOOKING_CONTENTION_TIMEOUT',
      )
    }
    throw err
  } finally {
    await session.endSession()
  }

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
 * It also compacts the session: the viva windows behind them move twelve
 * minutes earlier, because those windows are derived from booking order.
 */
export async function removeBooking(bookingId, changedBy) {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw new AppError('Invalid booking id.', 400, 'VALIDATION_ERROR')
  }

  const session = await mongoose.startSession()
  let removed = null

  try {
    await session.withTransaction(
      async () => {
        const booking = await Booking.findById(bookingId).session(session)

        if (!booking) {
          throw new AppError('Booking not found.', 404, 'NOT_FOUND')
        }

        const slot = await Slot.findById(booking.slotId).session(session)

        if (slot && slot.adminUsername !== changedBy) {
          throw new AppError('This booking belongs to another admin.', 403, 'FORBIDDEN')
        }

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

        removed = {
          bookingId: booking._id.toString(),
          studentUsername: booking.studentUsername,
          slotId: booking.slotId.toString(),
        }
      },
      { timeoutMS: REMOVAL_TRANSACTION_TIMEOUT_MS },
    )
  } catch (err) {
    if (err.name === 'MongoOperationTimeoutError') {
      throw new AppError(
        'This slot is receiving a lot of requests right now. Please try again in a moment.',
        503,
        'REMOVAL_CONTENTION_TIMEOUT',
      )
    }
    throw err
  } finally {
    await session.endSession()
  }

  // Best-effort, after commit: the mirror is not authoritative, so a Sheets
  // outage must never turn a successful removal into an error for the admin.
  deleteBookingLogRows([removed.bookingId]).catch((err) => {
    console.error('Booking log cleanup failed:', err.message)
  })

  return removed
}

export async function listMyBookings(studentUsername) {
  return Booking.find({ studentUsername })
    .populate('slotId', 'date startHour endHour startMinute endMinute adminName adminUsername')
    .sort({ bookedAt: -1 })
}

/**
 * A student's bookings, each carrying the twelve-minute viva window their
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
 * examiner actually runs: up to five students share one hour, one roster and
 * one marks form, so five bookings are one unit of work.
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
  ).populate('slotId', 'date startHour endHour startMinute endMinute bookedCount')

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
      })),
    }))
    .sort((a, b) =>
      a.slot.date === b.slot.date
        ? slotStartMinutes(a.slot) - slotStartMinutes(b.slot)
        : a.slot.date.localeCompare(b.slot.date),
    )
}
