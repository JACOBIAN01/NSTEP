import mongoose from 'mongoose'

// Admin-authored records, both of which double as an audit log of what the admin did.
//   slot_release:  data = { days: [{ date, hourBlocks: [{ startHour, endHour }] }] }
//                  The doc's _id is the batchId stamped onto every slot it creates.
//   slot_deletion: data = { slotId, date, startHour, endHour,
//                           removedBookings: [{ studentUsername, bookedAt }] }
//                  Written inside the delete transaction, before the bookings are
//                  destroyed — afterwards nothing else records who held them.
//   booking_removal: data = { bookingId, slotId, date, startHour, startMinute,
//                             studentUsername, bookedAt }
//                  One student dropped from a surviving slot, for the same
//                  reason: after the delete nothing records that they held it.
const adminConfigSchema = new mongoose.Schema({
  type: { type: String, required: true, enum: ['slot_release', 'slot_deletion', 'booking_removal'] },
  data: { type: mongoose.Schema.Types.Mixed, required: true },
  changedBy: { type: String, required: true },
  changedAt: { type: Date, default: Date.now },
})

export const AdminConfig = mongoose.model('AdminConfig', adminConfigSchema)
export default AdminConfig
