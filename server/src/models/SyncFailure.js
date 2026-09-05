import mongoose from 'mongoose'

const syncFailureSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
  payload: { type: mongoose.Schema.Types.Mixed, required: true },
  attempts: { type: Number, required: true, default: 1 },
  lastError: { type: String, required: true },
  resolvedAt: { type: Date, default: null },
})

syncFailureSchema.index({ resolvedAt: 1 })

export const SyncFailure = mongoose.model('SyncFailure', syncFailureSchema)
