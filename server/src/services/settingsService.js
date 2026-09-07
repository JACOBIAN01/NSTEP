import { AdminSettings } from '../models/AdminSettings.js'
import { AppError } from '../utils/AppError.js'

function isValidHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

// No upsert on read — a document that has never been created simply means no
// link has ever been set, which is exactly what an empty string already means.
export async function getMeetLinkFor(adminUsername) {
  const settings = await AdminSettings.findOne({ adminUsername }, 'meetLink')
  return settings?.meetLink ?? ''
}

// One round trip for a whole page's worth of bookings rather than one lookup
// per booking — a student can hold bookings under several admins at once.
export async function getMeetLinksFor(adminUsernames) {
  const unique = [...new Set(adminUsernames)]

  if (unique.length === 0) {
    return new Map()
  }

  const settings = await AdminSettings.find({ adminUsername: { $in: unique } }, 'adminUsername meetLink')
  return new Map(settings.map((s) => [s.adminUsername, s.meetLink]))
}

// Empty always clears the link; anything else must be a real https URL, so a
// pasted plain-text note or an http:// link never gets stored as if it worked.
export async function setMeetLinkFor(adminUsername, value) {
  const meetLink = typeof value === 'string' ? value.trim() : ''

  if (meetLink !== '' && !isValidHttpsUrl(meetLink)) {
    throw new AppError('The Meet link must be a valid https:// URL.', 400, 'VALIDATION_ERROR')
  }

  await AdminSettings.findOneAndUpdate(
    { adminUsername },
    { meetLink, updatedAt: new Date() },
    { upsert: true },
  )

  return meetLink
}
