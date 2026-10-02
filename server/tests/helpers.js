import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mongoose from 'mongoose'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

export const TEST_DB_NAME = 'nstep_test'

// Admin login reads the Admin sheet rather than an env var, so the suite
// needs a real row's credentials to sign in with — but a dedicated test row
// would be just as visible to students as any other admin (nothing in the
// app distinguishes them, and released slots show whichever admin's account
// released them). Pointing this at an existing admin instead means no new
// account exists at all; the password lives only in a local .env, never in
// git, the same way MONGODB_URI/JWT_SECRET already do.
const TEST_ADMIN_USERNAME = process.env.TEST_ADMIN_USERNAME
const TEST_ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD

if (!TEST_ADMIN_USERNAME || !TEST_ADMIN_PASSWORD) {
  throw new Error(
    'TEST_ADMIN_USERNAME/TEST_ADMIN_PASSWORD are not set for tests. Point them at a real row in the ' +
      'live Admin sheet (see .env.example) — admin login has no env-var fallback, so the suite needs ' +
      'real credentials to sign in with.',
  )
}

export const TEST_ADMIN = { username: TEST_ADMIN_USERNAME, password: TEST_ADMIN_PASSWORD }

// A second admin identity for isolation tests. There is only one real row in
// the live Admin sheet, and adding a second is an out-of-band, manual step —
// so this signs a token directly rather than logging in, the same shortcut
// the login-throttle tests already take by seeding Mongo state instead of
// exercising real logins where the extra Sheets read buys nothing.
export async function signAdminCookie(username, name) {
  const { signToken } = await import('../src/auth/jwt.js')
  return `token=${signToken({ role: 'admin', username, name })}`
}

// Clears both evaluations' columns, plus their submission links, for one
// student, so a directory test starts and finishes with a blank row.
export async function clearStudentMarks(userId) {
  const { getSheetsClient } = await import('../src/config/sheetsClient.js')
  const sheets = getSheetsClient()
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID

  const { data } = await sheets.spreadsheets.values.get({ spreadsheetId, range: 'Students!A2:A' })
  const rowIndex = (data.values ?? []).findIndex((row) => String(row[0] ?? '').trim() === String(userId))

  if (rowIndex === -1) {
    return
  }

  const rowNumber = rowIndex + 2
  await sheets.spreadsheets.values.clear({ spreadsheetId, range: `Students!E${rowNumber}:V${rowNumber}` })
}

// Opt-in for tests that call bookSlot() directly (not through a real login) and
// don't need Sheets reachable at all — points the fire-and-forget booking-log
// append at a spreadsheet id that can't exist, so it always fails fast and
// never reaches the real BookingLog tab (Phase 21's sync_failures handling
// already guarantees this can never affect the booking response). Do not call
// this from a test that also needs student login, since verifyCredentials
// reads the same env var to find the Credentials tab.
export function disableSheetsWrites() {
  process.env.GOOGLE_SHEETS_SPREADSHEET_ID = 'unit-test-nonexistent-spreadsheet'
}

// Mongoose builds missing schema indexes on its own but never drops a stale
// one, so a test database carried over from an earlier schema keeps enforcing
// indexes the code no longer declares. syncIndexes reconciles both directions —
// the same job scripts/migrateSlotStartMinute.js does for production.
async function syncSlotIndexes() {
  const { Slot } = await import('../src/models/Slot.js')
  const { Booking } = await import('../src/models/Booking.js')
  await Slot.syncIndexes()
  // Booking's (studentUsername, evaluationId) partial unique index — see
  // scripts/migrateBookingEvaluationConstraint.js for the production equivalent.
  await Booking.syncIndexes()
}

export async function connectTestDb() {
  await mongoose.connect(process.env.MONGODB_URI, { dbName: TEST_DB_NAME })
  await syncSlotIndexes()
}

export async function disconnectTestDb() {
  // Let any still-in-flight fire-and-forget sync attempts from the last test settle
  // before disconnecting, so they don't log against a closed connection or leak a
  // SyncFailure write into the next run's clean slate.
  await new Promise((resolve) => setTimeout(resolve, 1500))
  await mongoose.disconnect()
}

export function createSlot(Slot, overrides = {}) {
  return Slot.create({
    date: '2999-09-13',
    startHour: 10,
    endHour: 11,
    batchId: new mongoose.Types.ObjectId(),
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    bookedCount: 0,
    ...overrides,
  })
}

function testMongoUri() {
  const uri = process.env.MONGODB_URI
  if (!uri) {
    throw new Error('MONGODB_URI is not set for tests')
  }
  return uri.replace(/\/nstep(\?|$)/, `/${TEST_DB_NAME}$1`)
}

// Boots the real Express app (routes, middleware, services) on an ephemeral
// port, connected to the isolated nstep_test database — for integration tests
// that exercise the actual HTTP layer, not just the service functions.
export async function startTestServer() {
  process.env.MONGODB_URI = testMongoUri()

  const { default: connectDB } = await import('../src/config/db.js')
  await connectDB()
  await syncSlotIndexes()

  const { default: app } = await import('../src/app.js')
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s))
  })
  const port = server.address().port

  return {
    baseUrl: `http://localhost:${port}/api`,
    close: () =>
      new Promise((resolve) => {
        // fetch's keep-alive sockets stay open after each response, which would
        // otherwise make server.close() hang forever waiting for them to end.
        server.closeAllConnections()
        server.close(resolve)
      }),
  }
}

// Integration tests that book through the real HTTP layer trigger the real
// fire-and-forget BookingLog append (student login needs the real spreadsheet
// id to be reachable, so disableSheetsWrites() isn't an option there). This
// removes exactly the rows those test bookings wrote, by bookingId, leaving
// everything else in the real sheet untouched. Delegates to the same function
// the application uses when a slot deletion cleans up its mirrored rows.
export async function deleteBookingLogRowsByBookingId(bookingIds) {
  const { deleteBookingLogRows } = await import('../src/services/sheetsSyncService.js')
  await deleteBookingLogRows(bookingIds)
}

// Reads column A of the real BookingLog tab, for tests that assert a row was
// written or removed there.
export async function readBookingLogIds() {
  const { getSheetsClient } = await import('../src/config/sheetsClient.js')
  const sheets = getSheetsClient()
  const { data } = await sheets.spreadsheets.values.get({
    spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID,
    range: 'BookingLog!A:A',
  })
  return (data.values ?? []).map((row) => row[0])
}

export async function apiRequest(baseUrl, path, opts = {}, cookie) {
  const res = await fetch(baseUrl + path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...opts.headers,
    },
  })
  const setCookie = res.headers.get('set-cookie')
  const data = await res.json().catch(() => null)

  return { status: res.status, data, cookie: setCookie ? setCookie.split(';')[0] : null }
}
