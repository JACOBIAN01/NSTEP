import mongoose from 'mongoose'

const slotSchema = new mongoose.Schema(
  {
    date: { type: String, required: true }, // YYYY-MM-DD, IST — must be a Saturday or Sunday
    startHour: { type: Number, required: true, min: 0, max: 23 },
    endHour: { type: Number, required: true, min: 0, max: 23 },
    weekNumber: { type: Number, required: true },
    isOpenByAdmin: { type: Boolean, default: false },
    bookedCount: { type: Number, default: 0, min: 0, max: 5 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

slotSchema.index({ date: 1, startHour: 1 }, { unique: true })

export const Slot = mongoose.model('Slot', slotSchema)
export default Slot
