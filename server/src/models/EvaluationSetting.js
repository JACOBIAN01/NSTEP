import mongoose from 'mongoose'

// Cohort-wide settings for one evaluation, shared by every admin rather than
// owned by one — the seat total is a promise made to all students at once.
// One document per evaluation, overwritten in place, recording who last set it.
const evaluationSettingSchema = new mongoose.Schema({
  evaluationId: { type: String, required: true, unique: true },
  totalSeats: { type: Number, required: true, min: 1 },
  updatedBy: { type: String, required: true },
  updatedAt: { type: Date, default: Date.now },
})

export const EvaluationSetting = mongoose.model('EvaluationSetting', evaluationSettingSchema)
export default EvaluationSetting
