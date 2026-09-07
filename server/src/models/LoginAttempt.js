import mongoose from 'mongoose'

// Failed login attempts, counted per account so a run of wrong passwords can be
// slowed down.
//
// Persisted rather than held in memory because the API is one Vercel serverless
// function scaled to many instances: an in-memory counter would be bypassed by
// hitting a parallel instance and reset on every recycle, which is no
// protection at all. `sync_failures` is the existing precedent for a counter
// that has to survive an invocation.
//
// Keyed on the *submitted* username, whether or not that account exists, so the
// endpoint cannot be used to tell real usernames from invented ones.
const loginAttemptSchema = new mongoose.Schema({
  // Scoped by role because the student and admin credential stores are
  // different sheets: one may legitimately hold a username the other does not.
  role: { type: String, required: true, enum: ['student', 'admin'] },
  username: { type: String, required: true },
  failures: { type: Number, required: true, default: 0 },
  firstFailedAt: { type: Date, required: true, default: Date.now },
  lockedUntil: { type: Date, default: null },
  // Expiry is driven off this rather than off createdAt, so an account under a
  // sustained run of attempts is not released while the run is still going.
  expiresAt: { type: Date, required: true },
})

loginAttemptSchema.index({ role: 1, username: 1 }, { unique: true })

// Records clear themselves, so no cleanup job is added. Mongo's TTL monitor
// sweeps about once a minute, which means a record can outlive its expiry
// briefly — harmless, because every read compares the window itself rather than
// trusting the record's mere existence.
loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const LoginAttempt = mongoose.model('LoginAttempt', loginAttemptSchema)
export default LoginAttempt
