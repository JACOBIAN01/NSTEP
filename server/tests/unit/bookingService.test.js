import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { connectTestDb, disconnectTestDb, disableSheetsWrites, createSlot as createSlotWith } from '../helpers.js'

disableSheetsWrites()

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')
const { bookSlot } = await import('../../src/services/bookingService.js')
const { SLOT_CAPACITY } = await import('../../src/services/vivaSchedule.js')
const { AppError } = await import('../../src/utils/AppError.js')

before(connectTestDb)

beforeEach(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await SyncFailure.deleteMany({})
})

after(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await SyncFailure.deleteMany({})
  await disconnectTestDb()
})

function createSlot(overrides = {}) {
  return createSlotWith(Slot, overrides)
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
  const slot = await createSlot({ bookedCount: SLOT_CAPACITY })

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

test('rejects booking a second, different slot in the same batch', async () => {
  const batchId = new mongoose.Types.ObjectId()
  const slotOne = await createSlot({ batchId, startHour: 10, endHour: 11 })
  const slotTwo = await createSlot({ batchId, startHour: 14, endHour: 15 })

  await bookSlot(slotOne._id.toString(), 'henry')

  await assert.rejects(
    () => bookSlot(slotTwo._id.toString(), 'henry'),
    (err) => assertAppError(err, 'ALREADY_BOOKED', 409),
  )

  const updatedTwo = await Slot.findById(slotTwo._id)
  assert.equal(updatedTwo.bookedCount, 0, 'the second slot must not show a booking that failed')
})

test('allows booking slots in two different batches', async () => {
  const slotInBatchA = await createSlot({ startHour: 10, endHour: 11 })
  const slotInBatchB = await createSlot({ startHour: 14, endHour: 15 })

  const bookingA = await bookSlot(slotInBatchA._id.toString(), 'iris')
  const bookingB = await bookSlot(slotInBatchB._id.toString(), 'iris')

  assert.equal(bookingA.studentUsername, 'iris')
  assert.equal(bookingB.studentUsername, 'iris')
  assert.notEqual(bookingA.batchId.toString(), bookingB.batchId.toString())
})

// Evaluation-scoped cross-batch conflict tests live in
// bookingService.evaluationConflict.test.js, not here: this file disables
// Sheets entirely (see disableSheetsWrites() above), but any evaluationId-
// tagged slot's booking flow always makes a live Sheets attendance check
// first (evaluationGateService.assertEligibleForEvaluation), which would
// simply fail against the fake spreadsheet id this file relies on.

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

test('rejects a slot whose start has passed, even though the admin left it open', async () => {
  const slot = await createSlot({ date: '2020-01-01' })

  await assert.rejects(
    () => bookSlot(slot._id.toString(), 'alice'),
    (err) => assertAppError(err, 'NOT_OPEN', 400),
  )

  assert.equal((await Slot.findById(slot._id)).bookedCount, 0)
  assert.equal(await Booking.countDocuments({ slotId: slot._id }), 0)
  assert.equal(await ScheduleLock.countDocuments({ studentUsername: 'alice' }), 0)
})
