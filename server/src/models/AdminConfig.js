import mongoose from 'mongoose'

const adminConfigSchema = new mongoose.Schema({
  type: { type: String, required: true, enum: ['slot_hour_template', 'weekend_release'] },
  data: { type: mongoose.Schema.Types.Mixed, required: true },
  changedBy: { type: String, required: true },
  changedAt: { type: Date, default: Date.now },
})

export const AdminConfig = mongoose.model('AdminConfig', adminConfigSchema)
export default AdminConfig
