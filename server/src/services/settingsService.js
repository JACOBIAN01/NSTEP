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
