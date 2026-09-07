import mongoose from 'mongoose'

// One row per quarter-hour a booking occupies. A 1-hour slot starting at
// minute `m` occupies exactly [m, m+15, m+30, m+45] — see
// bookingService.js's ticksFor(). The unique index turns "does this overlap a
// booking I already hold" into a real database conflict: capacity and
// same-batch double-booking are both already enforced by a single atomic DB
// operation (database.md rule 17), and a cross-admin time overlap needs the
// same treatment, not a read-then-write app-level check — two concurrent
// bookings for two *different* slots don't touch the same Slot or Booking
// document, so nothing else would serialize them.
const scheduleLockSchema = new mongoose.Schema({
  studentUsername: { type: String, required: true },
  date: { type: String, required: true }, // YYYY-MM-DD IST, same meaning as Slot.date
  tick: { type: Number, required: true, min: 0, max: 1425 }, // minutes past midnight, quarter-hour aligned
  // The booking that claimed this tick, so removal is one deleteMany rather
  // than recomputing which ticks a since-deleted slot used to occupy.
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
})

scheduleLockSchema.index({ studentUsername: 1, date: 1, tick: 1 }, { unique: true })
scheduleLockSchema.index({ bookingId: 1 })

export const ScheduleLock = mongoose.model('ScheduleLock', scheduleLockSchema)
export default ScheduleLock
