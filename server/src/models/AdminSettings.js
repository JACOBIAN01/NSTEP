import mongoose from 'mongoose'

// Per-admin operational config that isn't identity (that's the Admin sheet,
// read live at login — see backend.md rule 6) and isn't a one-time action
// (that's admin_config, whose types are each an audit record). A Meet link
// changes far more often than either, so it lives here as one document per
// admin, meant to be overwritten in place.
const adminSettingsSchema = new mongoose.Schema({
  adminUsername: { type: String, required: true, unique: true },
  meetLink: { type: String, default: '' },
  updatedAt: { type: Date, default: Date.now },
})

export const AdminSettings = mongoose.model('AdminSettings', adminSettingsSchema)
export default AdminSettings
