import mongoose from 'mongoose'
import { Slot } from '../models/Slot.js'
import { Booking } from '../models/Booking.js'
import { SyncFailure } from '../models/SyncFailure.js'
import { AppError } from '../utils/AppError.js'
import { appendBookingLog } from './sheetsSyncService.js'
import { assignVivaWindows } from './vivaSchedule.js'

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
    startHour: bookedSlot.startHour,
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

export async function listMyBookings(studentUsername) {
  return Booking.find({ studentUsername }).populate('slotId', 'date startHour endHour').sort({ bookedAt: -1 })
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
    const windows = assignVivaWindows(booking.slotId.startHour, roster)
    const mine = windows.find((w) => w.booking._id.toString() === booking._id.toString())

    return { booking, viva: mine?.viva ?? null }
  })
}

export async function listAllBookings() {
  return Booking.find().populate('slotId', 'date startHour endHour').sort({ bookedAt: -1 })
}
