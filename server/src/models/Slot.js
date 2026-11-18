import mongoose from 'mongoose'
import { SLOT_CAPACITY } from '../services/vivaSchedule.js'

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
    // The releasing admin. Both stamped once at release, the same snapshot
    // treatment as batchId above — adminName may go stale if that admin is
    // later renamed in the sheet, an accepted tradeoff for not joining through
    // batchId on every one of the many places a slot gets listed.
    adminUsername: { type: String, required: true },
    adminName: { type: String, required: true },
    isOpenByAdmin: { type: Boolean, default: false },
    bookedCount: { type: Number, default: 0, min: 0, max: SLOT_CAPACITY },
    // Optional evaluation this slot is a makeup for. Stamped once at release,
    // the same $setOnInsert treatment as batchId — a later re-release of the
    // same time never changes it. Null means an ordinary, ungated slot.
    evaluationId: { type: String, enum: ['midPoint', 'final', null], default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

// One slot per start time per date, per admin. Scoped by adminUsername (rather
// than a single (date, startHour, startMinute) index) so two different admins
// can independently release the identical date and time — this supersedes
// scripts/migrateSlotStartMinute.js's index, which is what
// scripts/migrateSlotAdminOwnership.js is for.
slotSchema.index({ adminUsername: 1, date: 1, startHour: 1, startMinute: 1 }, { unique: true })

export const Slot = mongoose.model('Slot', slotSchema)
export default Slot
