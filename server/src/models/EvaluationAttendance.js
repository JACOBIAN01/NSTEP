import mongoose from 'mongoose'

// A mirror of one evaluation's Sheets attendance cell, not an authoritative
// copy — the Sheet stays the source of truth (see database.md rule 8). Every
// gate check reads the Sheet live and overwrites this document with what it
// found, and a shared refresh keeps it current for the slot list, which every
// student polls and so cannot afford a sheet read each. A booking consults the
// mirror only when its live read fails, so a Sheets outage cannot block it. One
// per (studentUsername, evaluationId).
const evaluationAttendanceSchema = new mongoose.Schema({
  studentUsername: { type: String, required: true },
  evaluationId: { type: String, required: true },
  attendance: { type: String, enum: ['Present', 'Absent', null], default: null },
  syncedAt: { type: Date, default: Date.now },
})

evaluationAttendanceSchema.index({ studentUsername: 1, evaluationId: 1 }, { unique: true })

export const EvaluationAttendance = mongoose.model('EvaluationAttendance', evaluationAttendanceSchema)
export default EvaluationAttendance
