import mongoose from 'mongoose'

// Admin-authored records, both of which double as an audit log of what the admin did.
//   slot_release:  data = { days: [{ date, hourBlocks: [{ startHour, endHour }] }], evaluationId }
//                  The doc's _id is the batchId stamped onto every slot it creates.
//                  evaluationId (optional, null default) is one evaluation this whole
//                  release is a makeup for, stamped onto every slot the same way.
//   slot_deletion: data = { slotId, date, startHour, endHour,
//                           removedBookings: [{ studentUsername, bookedAt }] }
//                  Written inside the delete transaction, before the bookings are
//                  destroyed — afterwards nothing else records who held them.
//   booking_removal: data = { bookingId, slotId, date, startHour, startMinute,
//                             studentUsername, bookedAt }
//                  One student dropped from a surviving slot, for the same
//                  reason: after the delete nothing records that they held it.
//   booking_evaluation_freed: data = { bookingId, slotId, studentUsername, evaluationId }
//                  The booking itself survives (roster/history intact) — only
//                  its evaluationId is cleared, freeing the student to book a
//                  new slot for that evaluation. A deliberate, separate action
//                  from marking attendance, never an implicit side effect of it.
const adminConfigSchema = new mongoose.Schema({
  type: {
    type: String,
    required: true,
    enum: ['slot_release', 'slot_deletion', 'booking_removal', 'booking_evaluation_freed'],
  },
  data: { type: mongoose.Schema.Types.Mixed, required: true },
  changedBy: { type: String, required: true },
  changedAt: { type: Date, default: Date.now },
})

export const AdminConfig = mongoose.model('AdminConfig', adminConfigSchema)
export default AdminConfig
