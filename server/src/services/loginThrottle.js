import { LoginAttempt } from '../models/LoginAttempt.js'
import { AppError } from '../utils/AppError.js'

// Generous enough that a student mistyping a generated 8-character password is
// never locked out in practice, tight enough that guessing is not viable.
export const MAX_FAILURES = 8
export const WINDOW_MS = 15 * 60 * 1000
export const LOCK_MS = 15 * 60 * 1000

function key(role, username) {
  // Usernames come from a spreadsheet where case is not guaranteed consistent,
  // and a lock that could be sidestepped by changing case would be no lock.
  return { role, username: String(username).trim().toLowerCase() }
}

/**
 * Refuses a login that has failed too often recently.
 *
 * Called before the credential check, so a locked account costs no Sheets read
 * at all — which is the second reason this exists. Every login attempt reads
 * the credentials sheet live, so an unthrottled run of attempts exhausts the
 * Sheets quota and takes everyone else's login down with it.
 *
 * The error says nothing about whether the account exists.
 */
export async function assertNotLocked(role, username) {
  const record = await LoginAttempt.findOne(key(role, username))

  if (!record?.lockedUntil) {
    return
  }

  const remainingMs = record.lockedUntil.getTime() - Date.now()

  if (remainingMs <= 0) {
    return
  }

  throw new AppError(
    `Too many failed attempts. Try again in ${Math.ceil(remainingMs / 60_000)} minute(s).`,
    429,
    'TOO_MANY_ATTEMPTS',
  )
}

/**
 * Counts one failure, locking the account once the window's allowance is spent.
 *
 * The window restarts rather than sliding: a failure more than WINDOW_MS after
 * the first one begins a fresh count, so a couple of typos months apart never
 * accumulate into a lock.
 */
export async function recordFailure(role, username) {
  const now = Date.now()

  // One pipeline update rather than a read followed by a write: with a
  // read-then-write, parallel failures all read the same count and each write
  // back the same +1, so a concurrent burst of guesses never reaches the lock.
  // The window check, the increment and the lock decision all happen inside
  // the single atomic document update instead.
  const windowRestarts = {
    $or: [{ $eq: [{ $type: '$firstFailedAt' }, 'missing'] }, { $lt: ['$firstFailedAt', new Date(now - WINDOW_MS)] }],
  }

  await LoginAttempt.updateOne(
    key(role, username),
    [
      {
        $set: {
          failures: { $cond: [windowRestarts, 1, { $add: ['$failures', 1] }] },
          firstFailedAt: { $cond: [windowRestarts, new Date(now), '$firstFailedAt'] },
        },
      },
      {
        $set: {
          lockedUntil: { $cond: [{ $gte: ['$failures', MAX_FAILURES] }, new Date(now + LOCK_MS), null] },
          // Always ahead of both the window and any lock, so a record is never
          // swept while it still has something to say.
          expiresAt: new Date(now + WINDOW_MS + LOCK_MS),
        },
      },
    ],
    { upsert: true },
  )
}

/**
 * Clears the count after a successful login, so a student who eventually
 * remembers their password starts clean.
 */
export async function clearFailures(role, username) {
  await LoginAttempt.deleteOne(key(role, username))
}
