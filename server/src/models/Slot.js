import mongoose from 'mongoose'

const slotSchema = new mongoose.Schema(
  {
    date: { type: String, required: true }, // YYYY-MM-DD, IST
    startHour: { type: Number, required: true, min: 0, max: 23 },
    endHour: { type: Number, required: true, min: 0, max: 23 },
    // Quarter-hour granularity. Defaulting to 0 is what lets every slot written
    // before start minutes existed keep meaning exactly what it meant — on the
    // hour — with no backfill.
    startMinute: { type: Number, default: 0, enum: [0, 15, 30, 45] },
    endMinute: { type: Number, default: 0, enum: [0, 15, 30, 45] },
    // The admin_config('slot_release') doc whose submission first created this slot.
    // Set once via $setOnInsert and never changed by a later re-release.
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminConfig', required: true },
    isOpenByAdmin: { type: Boolean, default: false },
    bookedCount: { type: Number, default: 0, min: 0, max: 5 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

// One slot per start time per date. This supersedes a (date, startHour) unique
// index, which would reject a 10:15 slot on a date that already has 10:00 —
// dropping it is what scripts/migrateSlotStartMinute.js is for.
slotSchema.index({ date: 1, startHour: 1, startMinute: 1 }, { unique: true })

export const Slot = mongoose.model('Slot', slotSchema)
export default Slot
