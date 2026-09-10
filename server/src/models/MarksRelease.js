import mongoose from 'mongoose'

// A visibility flag layered on top of Sheets-authoritative marks, not a copy
// of them — the scores themselves stay exactly where they are (Students
// sheet). Absence of a document means "on hold", the default: a document
// only needs to exist once an admin has actually released (or re-held) an
// evaluation, one per (studentUsername, evaluationId).
const marksReleaseSchema = new mongoose.Schema({
  studentUsername: { type: String, required: true },
  evaluationId: { type: String, required: true },
  released: { type: Boolean, default: false },
  updatedAt: { type: Date, default: Date.now },
  updatedBy: { type: String, required: true },
})

marksReleaseSchema.index({ studentUsername: 1, evaluationId: 1 }, { unique: true })

export const MarksRelease = mongoose.model('MarksRelease', marksReleaseSchema)
export default MarksRelease
