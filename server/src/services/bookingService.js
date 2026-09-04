import mongoose from 'mongoose'
import { Slot } from '../models/Slot.js'
import { Booking } from '../models/Booking.js'
import { AppError } from '../utils/AppError.js'

export async function bookSlot(slotId, studentUsername) {
  if (!mongoose.isValidObjectId(slotId)) {
    throw new AppError('Invalid slot id.', 400, 'VALIDATION_ERROR')
  }

  const session = await mongoose.startSession()
  let booking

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

    return booking
  } finally {
    await session.endSession()
  }
}

export async function listMyBookings(studentUsername) {
  return Booking.find({ studentUsername }).populate('slotId', 'date startHour endHour').sort({ bookedAt: -1 })
}

export async function listAllBookings() {
  return Booking.find().populate('slotId', 'date startHour endHour').sort({ bookedAt: -1 })
}
