import mongoose from 'mongoose'

const bookingSchema = new mongoose.Schema({
  slotId: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot', required: true },
  studentUsername: { type: String, required: true },
  bookedAt: { type: Date, default: Date.now },
})

bookingSchema.index({ slotId: 1, studentUsername: 1 }, { unique: true })

export const Booking = mongoose.model('Booking', bookingSchema)
export default Booking
