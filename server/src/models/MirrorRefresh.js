import mongoose from 'mongoose'

// When a shared Sheets-to-Mongo mirror was last claimed for refreshing. Kept in
// Mongo because the API runs on many serverless instances: this is what lets
// exactly one of them do the Sheets read, however many students are polling.
const mirrorRefreshSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  claimedAt: { type: Date, required: true },
})

export const MirrorRefresh = mongoose.model('MirrorRefresh', mirrorRefreshSchema)
export default MirrorRefresh
