import mongoose from 'mongoose'
import { AppError } from './AppError.js'

// Shared by every route/service that takes an id straight off the URL or
// request body — rejects a malformed id before it ever reaches a query,
// rather than letting Mongoose throw an uncaught CastError.
export function assertValidObjectId(id, label) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(`Invalid ${label} id.`, 400, 'VALIDATION_ERROR')
  }
}

// Shared by every feature that stores an admin- or student-supplied link
// (the Meet link, the presentation submission link) — a plain-text note or an
// http:// link must never be stored as if it were a usable link.
export function isValidHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

// Shared by both login routes (student and admin) — rejects a malformed body
// before it ever reaches a throttle check or a Sheets read.
export function requireCredentials(body) {
  const { username, password } = body ?? {}

  if (
    typeof username !== 'string' ||
    username.length === 0 ||
    typeof password !== 'string' ||
    password.length === 0
  ) {
    throw new AppError('Username and password are required.', 400, 'VALIDATION_ERROR')
  }

  return { username, password }
}
