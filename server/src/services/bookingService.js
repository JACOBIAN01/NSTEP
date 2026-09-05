import mongoose from 'mongoose'
import { Slot } from '../models/Slot.js'
import { Booking } from '../models/Booking.js'
import { AppError } from '../utils/AppError.js'
import { appendBookingLog } from './sheetsSyncService.js'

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
        const created = await Booking.create([{ slotId, studentUsername, bookedAt: new Date() }], {
          session,
        })
        booking = created[0]
      } catch (err) {
        if (err.code === 11000) {
          throw new AppError('You have already booked this slot.', 409, 'ALREADY_BOOKED')
        }
        throw err
      }
    })
  } finally {
    await session.endSession()
  }

  // Best-effort, non-blocking: the booking is already committed above regardless of this outcome.
  appendBookingLog({
    bookingId: booking._id.toString(),
    date: bookedSlot.date,
    startHour: bookedSlot.startHour,
    studentUsername: booking.studentUsername,
    bookedAt: booking.bookedAt,
    source: 'booking',
  }).catch((err) => {
    console.error('Booking log sync failed:', err.message)
  })

  return booking
}

export async function listMyBookings(studentUsername) {
  return Booking.find({ studentUsername }).populate('slotId', 'date startHour endHour').sort({ bookedAt: -1 })
}

export async function listAllBookings() {
  return Booking.find().populate('slotId', 'date startHour endHour').sort({ bookedAt: -1 })
}
