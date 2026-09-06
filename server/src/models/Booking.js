import mongoose from 'mongoose'

const bookingSchema = new mongoose.Schema({
  slotId: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot', required: true },
  studentUsername: { type: String, required: true },
  // Copied from the slot's batchId at booking time. A student may hold at most
  // one booking per batch (one admin release), not one booking ever.
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminConfig', required: true },
  bookedAt: { type: Date, default: Date.now },
})

bookingSchema.index({ batchId: 1, studentUsername: 1 }, { unique: true })

export const Booking = mongoose.model('Booking', bookingSchema)
export default Booking
