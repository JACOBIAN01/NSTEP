import { getSheetsClient } from '../config/sheetsClient.js'
import { SyncFailure } from '../models/SyncFailure.js'

// The googleapis client has no default request timeout, so a network stall can
// otherwise hang a call forever. That's fatal in two different ways here: a
// hung login request would hang the student's whole HTTP request, and a hung
// fire-and-forget booking-log append would never reach its .catch(), so no
// sync_failures row would ever be recorded for the retry job to find.
const SHEETS_REQUEST_TIMEOUT_MS = 10000

function withTimeout(promise, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${SHEETS_REQUEST_TIMEOUT_MS}ms`)),
      SHEETS_REQUEST_TIMEOUT_MS,
    )
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

export async function verifyCredentials(username, password) {
  const sheets = getSheetsClient()
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID

  const { data } = await withTimeout(
    sheets.spreadsheets.values.get({ spreadsheetId, range: 'Credentials!A2:C' }),
    'Sheets credential read',
  )

  const rows = data.values ?? []
  const match = rows.find((row) => row[0] === username)

  if (!match || match[1] !== password) {
    return null
  }

  return { username: match[0], studentName: match[2] ?? '' }
}

export async function appendBookingLog({ bookingId, date, startHour, studentUsername, bookedAt, source }) {
  const sheets = getSheetsClient()
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID

  await withTimeout(
    sheets.spreadsheets.values.append({
      spreadsheetId,
      range: 'BookingLog!A:F',
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: {
        values: [[bookingId, date, startHour, studentUsername, bookedAt.toISOString(), source]],
      },
    }),
    'Sheets booking-log append',
  )
}

export async function retryFailedSyncs(limit = 20) {
  const failures = await SyncFailure.find({ resolvedAt: null }).sort({ _id: 1 }).limit(limit)

  let resolved = 0

  for (const failure of failures) {
    try {
      await appendBookingLog({
        ...failure.payload,
        bookedAt: new Date(failure.payload.bookedAt),
      })
      failure.resolvedAt = new Date()
      await failure.save()
      resolved += 1
    } catch (err) {
      failure.attempts += 1
      failure.lastError = err.message
      await failure.save()
    }
  }

  return { attempted: failures.length, resolved }
}
