import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mongoose from 'mongoose'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

// These are tests of application logic, not Sheets sync — point the async
// booking-log append at a spreadsheet id that can't exist, so it always fails
// fast and never reaches the real BookingLog tab (Phase 21's sync_failures
// handling already guarantees this can never affect the booking response).
process.env.GOOGLE_SHEETS_SPREADSHEET_ID = 'unit-test-nonexistent-spreadsheet'

export const TEST_DB_NAME = 'nstep_test'

export async function connectTestDb() {
  await mongoose.connect(process.env.MONGODB_URI, { dbName: TEST_DB_NAME })
}

export async function disconnectTestDb() {
  // Let any still-in-flight fire-and-forget sync attempts from the last test settle
  // before disconnecting, so they don't log against a closed connection.
  await new Promise((resolve) => setTimeout(resolve, 500))
  await mongoose.disconnect()
}

export function createSlot(Slot, overrides = {}) {
  return Slot.create({
    date: '2025-09-13',
    startHour: 10,
    endHour: 11,
    weekNumber: 1,
    isOpenByAdmin: true,
    bookedCount: 0,
    ...overrides,
  })
}
