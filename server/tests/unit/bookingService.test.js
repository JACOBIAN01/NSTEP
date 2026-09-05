import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mongoose from 'mongoose'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env') })

// These are unit tests for booking rules, not Sheets sync — point the async
// booking-log append at a spreadsheet id that can't exist, so it always fails
// fast and never reaches the real BookingLog tab (Phase 21 already guarantees
// this can never affect the booking response).
process.env.GOOGLE_SHEETS_SPREADSHEET_ID = 'unit-test-nonexistent-spreadsheet'

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')
const { bookSlot } = await import('../../src/services/bookingService.js')
const { AppError } = await import('../../src/utils/AppError.js')

const TEST_DB_NAME = 'nstep_test'

before(async () => {
  await mongoose.connect(process.env.MONGODB_URI, { dbName: TEST_DB_NAME })
})

beforeEach(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await SyncFailure.deleteMany({})
})

after(async () => {
  // Let any still-in-flight fire-and-forget sync attempts from the last test settle
  // before disconnecting, so they don't log against a closed connection.
  await new Promise((resolve) => setTimeout(resolve, 500))
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await SyncFailure.deleteMany({})
  await mongoose.disconnect()
})

function createSlot(overrides = {}) {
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

function assertAppError(err, code, statusCode) {
  assert.ok(err instanceof AppError)
  assert.equal(err.code, code)
  assert.equal(err.statusCode, statusCode)
  return true
}

test('books an empty open slot and creates a booking', async () => {
  const slot = await createSlot()
  const booking = await bookSlot(slot._id.toString(), 'alice')

  assert.equal(booking.studentUsername, 'alice')
  assert.equal(booking.slotId.toString(), slot._id.toString())

  const updated = await Slot.findById(slot._id)
  assert.equal(updated.bookedCount, 1)
})

test('joins an under-capacity slot instead of creating a new one', async () => {
  const slot = await createSlot({ bookedCount: 2 })
  await bookSlot(slot._id.toString(), 'bob')

  const updated = await Slot.findById(slot._id)
  assert.equal(updated.bookedCount, 3)

  const slotCount = await Slot.countDocuments({ date: slot.date, startHour: slot.startHour })
  assert.equal(slotCount, 1)
})

test('rejects booking a full slot', async () => {
  const slot = await createSlot({ bookedCount: 5 })

  await assert.rejects(
    () => bookSlot(slot._id.toString(), 'carol'),
    (err) => assertAppError(err, 'FULL', 409),
  )
})

test('rejects booking a slot the admin has not opened', async () => {
  const slot = await createSlot({ isOpenByAdmin: false })

  await assert.rejects(
    () => bookSlot(slot._id.toString(), 'dave'),
    (err) => assertAppError(err, 'NOT_OPEN', 400),
  )
})

test('rejects a student double-booking the same slot', async () => {
  const slot = await createSlot()
  await bookSlot(slot._id.toString(), 'erin')

  await assert.rejects(
    () => bookSlot(slot._id.toString(), 'erin'),
    (err) => assertAppError(err, 'ALREADY_BOOKED', 409),
  )

  const updated = await Slot.findById(slot._id)
  assert.equal(updated.bookedCount, 1, 'the capacity increment must roll back with the failed insert')
})

test('rejects booking a slot that does not exist', async () => {
  const missingId = new mongoose.Types.ObjectId().toString()

  await assert.rejects(
    () => bookSlot(missingId, 'frank'),
    (err) => assertAppError(err, 'NOT_FOUND', 404),
  )
})

test('rejects an invalid slot id', async () => {
  await assert.rejects(
    () => bookSlot('not-an-object-id', 'grace'),
    (err) => assertAppError(err, 'VALIDATION_ERROR', 400),
  )
})
