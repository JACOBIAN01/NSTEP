import { getSheetsClient } from '../config/sheetsClient.js'
import { SyncFailure } from '../models/SyncFailure.js'
import { secureCompare } from '../utils/secureCompare.js'
import { withTimeout } from '../utils/withTimeout.js'

// Shared by verifyCredentials and verifyAdminCredentials below: get the sheet
// client, read the range live (never cached), find the row by username, and
// constant-time-compare the password. Returns the raw matched row so each
// caller can shape its own distinct result from it.
async function readCredentialRow(range, label, username, password) {
  const sheets = getSheetsClient()
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID

  const { data } = await withTimeout(sheets.spreadsheets.values.get({ spreadsheetId, range }), label)

  const rows = data.values ?? []
  const match = rows.find((row) => row[0] === username)

  if (!match || !secureCompare(match[1], password)) {
    return null
  }

  return match
}

export async function verifyCredentials(username, password) {
  const match = await readCredentialRow('Credentials!A2:F', 'Sheets credential read', username, password)

  if (!match) {
    return null
  }

  // Columns D-F were added when the Students tab became the directory; rows
  // predating that (the seeded test student) simply have them empty.
  return {
    username: match[0],
    studentName: match[2] ?? '',
    userId: match[3] ?? match[0],
    enrollmentNo: match[4] ?? '',
    email: match[5] ?? '',
  }
}

// Every provisioned student, for Coverage's directory denominator — deliberately
// sourced from Credentials rather than Students. Students can be added to the
// Students tab before generateCredentials.js has been (re-)run over them, so
// Credentials is the narrower, more current answer to "who can actually log in
// right now". Never returns the password column; callers only need identity.
export async function listAllCredentialProfiles() {
  const sheets = getSheetsClient()
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID

  const { data } = await withTimeout(
    sheets.spreadsheets.values.get({ spreadsheetId, range: 'Credentials!A2:F' }),
    'Sheets credentials directory read',
  )

  const rows = data.values ?? []
  const byUsername = new Map()

  for (const row of rows) {
    const username = row[0]
    if (username && !byUsername.has(username)) {
      byUsername.set(username, {
        userId: username,
        name: row[2] ?? '',
        email: row[5] ?? '',
      })
    }
  }

  return byUsername
}

// Admin credentials live in their own tab so an administrator is never a row in
// the student directory. Same shape as the student read, and the same
// constant-time comparison. Column C (name) is what lets a student tell one
// admin's released slots apart from another's; a blank cell falls back to the
// username rather than blocking login over a data-entry gap, the same
// tolerance already given to a student's blank studentName above.
export async function verifyAdminCredentials(username, password) {
  const match = await readCredentialRow('Admin!A2:C', 'Sheets admin credential read', username, password)

  if (!match) {
    return null
  }

  return { username: match[0], name: match[2] || match[0] }
}

export async function appendBookingLog({
  bookingId,
  date,
  startTime,
  startHour,
  studentUsername,
  bookedAt,
  source,
}) {
  // A sync_failures row queued before slots had start minutes replays a payload
  // carrying startHour instead, and must still drain rather than log a blank.
  const loggedStartTime = startTime ?? startHour
  const sheets = getSheetsClient()
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID

  await withTimeout(
    sheets.spreadsheets.values.append({
      spreadsheetId,
      range: 'BookingLog!A:F',
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: {
        values: [[bookingId, date, loggedStartTime, studentUsername, bookedAt.toISOString(), source]],
      },
    }),
    'Sheets booking-log append',
  )
}

// Removes the mirrored rows for bookings that no longer exist, matched by the
// bookingId in column A — the same key the append path writes, so this never
// depends on row positions. Best-effort by contract: callers must not let a
// failure here affect the outcome of the database work it mirrors.
export async function deleteBookingLogRows(bookingIds) {
  if (!bookingIds || bookingIds.length === 0) {
    return { deleted: 0 }
  }

  const sheets = getSheetsClient()
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID

  const meta = await withTimeout(sheets.spreadsheets.get({ spreadsheetId }), 'Sheets metadata read')
  const sheet = meta.data.sheets.find((s) => s.properties.title === 'BookingLog')

  if (!sheet) {
    return { deleted: 0 }
  }

  const { data } = await withTimeout(
    sheets.spreadsheets.values.get({ spreadsheetId, range: 'BookingLog!A:A' }),
    'Sheets BookingLog read',
  )

  const idsToDelete = new Set(bookingIds.map(String))
  const rowIndexesToDelete = []

  ;(data.values ?? []).forEach((row, i) => {
    if (idsToDelete.has(row[0])) {
      rowIndexesToDelete.push(i)
    }
  })

  if (rowIndexesToDelete.length === 0) {
    return { deleted: 0 }
  }

  // Highest index first, so an earlier deletion never shifts the row number a
  // later deletion in the same batch still needs to target.
  rowIndexesToDelete.sort((a, b) => b - a)

  await withTimeout(
    sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: rowIndexesToDelete.map((rowIndex) => ({
          deleteDimension: {
            range: {
              sheetId: sheet.properties.sheetId,
              dimension: 'ROWS',
              startIndex: rowIndex,
              endIndex: rowIndex + 1,
            },
          },
        })),
      },
    }),
    'Sheets BookingLog row delete',
  )

  return { deleted: rowIndexesToDelete.length }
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
