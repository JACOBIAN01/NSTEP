import mongoose from 'mongoose'

const bookingSchema = new mongoose.Schema({
  slotId: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot', required: true },
  studentUsername: { type: String, required: true },
  // Copied from the slot's batchId at booking time. A student may hold at most
  // one booking per batch (one admin release), not one booking ever.
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminConfig', required: true },
  // Copied from the slot's evaluationId at booking time, the same snapshot
  // treatment as batchId. Lets the uniqueness constraint below span batches:
  // a student may hold at most one pending booking per evaluation, not just
  // per batch, closing the gap where two different makeup batches for the
  // same evaluation could otherwise both be booked before either is marked.
  evaluationId: { type: String, enum: ['midPoint', 'final', null], default: null },
  bookedAt: { type: Date, default: Date.now },
})

bookingSchema.index({ batchId: 1, studentUsername: 1 }, { unique: true })

// Spans every batch, unlike the index above — an ordinary (evaluationId: null)
// booking is excluded via the partial filter, so legacy/ungated bookings never
// collide with each other on the shared null value.
bookingSchema.index(
  { studentUsername: 1, evaluationId: 1 },
  { unique: true, partialFilterExpression: { evaluationId: { $type: 'string' } } },
)

// Not a uniqueness constraint — this supports the per-slot lookups that the
// deletion cascade and the slot-details view both perform.
bookingSchema.index({ slotId: 1 })

export const Booking = mongoose.model('Booking', bookingSchema)
export default Booking
