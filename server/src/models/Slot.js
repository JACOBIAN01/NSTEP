import mongoose from 'mongoose'

const slotSchema = new mongoose.Schema(
  {
    date: { type: String, required: true }, // YYYY-MM-DD, IST
    startHour: { type: Number, required: true, min: 0, max: 23 },
    endHour: { type: Number, required: true, min: 0, max: 23 },
    // The admin_config('slot_release') doc whose submission first created this slot.
    // Set once via $setOnInsert and never changed by a later re-release.
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminConfig', required: true },
    isOpenByAdmin: { type: Boolean, default: false },
    bookedCount: { type: Number, default: 0, min: 0, max: 5 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

slotSchema.index({ date: 1, startHour: 1 }, { unique: true })

export const Slot = mongoose.model('Slot', slotSchema)
export default Slot
