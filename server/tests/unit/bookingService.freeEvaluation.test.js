import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { connectTestDb, disconnectTestDb, disableSheetsWrites, createSlot as createSlotWith } from '../helpers.js'

disableSheetsWrites()

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')
const { EvaluationAttendance } = await import('../../src/models/EvaluationAttendance.js')
const { freeEvaluationBooking } = await import('../../src/services/bookingService.js')
const { AppError } = await import('../../src/utils/AppError.js')

before(connectTestDb)

beforeEach(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await AdminConfig.deleteMany({})
  await EvaluationAttendance.deleteMany({})
})

after(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await AdminConfig.deleteMany({})
  await EvaluationAttendance.deleteMany({})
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

function createGatedBooking(slot, overrides = {}) {
  return Booking.create({
    slotId: slot._id,
    studentUsername: 'alice',
    batchId: slot.batchId,
    evaluationId: slot.evaluationId,
    bookedAt: new Date(),
    ...overrides,
  })
}

test('frees a booking by clearing its evaluationId, leaving everything else untouched', async () => {
  const slot = await createSlot({ evaluationId: 'midPoint', bookedCount: 1 })
  const booking = await createGatedBooking(slot)
  await ScheduleLock.create({ studentUsername: 'alice', date: slot.date, tick: 600, bookingId: booking._id })

  const result = await freeEvaluationBooking(booking._id.toString(), slot.adminUsername)

  assert.equal(result.bookingId, booking._id.toString())
  assert.equal(result.studentUsername, 'alice')
  assert.equal(result.evaluationId, 'midPoint', 'the response reports the evaluation that was just cleared')

  const updated = await Booking.findById(booking._id)
  assert.equal(updated.evaluationId, null, 'the booking survives, only its evaluationId is cleared')

  const stillSlot = await Slot.findById(slot._id)
  assert.equal(stillSlot.bookedCount, 1, 'bookedCount is not touched by this action')

  assert.equal(
    await ScheduleLock.countDocuments({ bookingId: booking._id }),
    1,
    'ScheduleLock rows survive — only removeBooking frees those',
  )

  const audit = await AdminConfig.findOne({ type: 'booking_evaluation_freed' })
  assert.equal(audit.data.bookingId.toString(), booking._id.toString())
  assert.equal(audit.data.studentUsername, 'alice')
  assert.equal(audit.data.evaluationId, 'midPoint', 'the audit records the value before clearing')
  assert.equal(audit.changedBy, slot.adminUsername)
})

test('rejects an unknown booking id', async () => {
  await assert.rejects(
    () => freeEvaluationBooking(new mongoose.Types.ObjectId().toString(), 'some-admin'),
    (err) => assertAppError(err, 'NOT_FOUND', 404),
  )
})

test('rejects a malformed booking id', async () => {
  await assert.rejects(
    () => freeEvaluationBooking('not-an-id', 'some-admin'),
    (err) => assertAppError(err, 'VALIDATION_ERROR', 400),
  )
})

test('rejects a booking that is not tied to an evaluation', async () => {
  const slot = await createSlot({ evaluationId: null })
  const booking = await createGatedBooking(slot, { evaluationId: null })

  await assert.rejects(
    () => freeEvaluationBooking(booking._id.toString(), slot.adminUsername),
    (err) => assertAppError(err, 'NOT_EVALUATION_GATED', 400),
  )

  assert.equal((await Booking.findById(booking._id)).evaluationId, null)
})

test('rejects a different admin trying to free another admin\'s booking', async () => {
  const slot = await createSlot({ evaluationId: 'final', adminUsername: 'admin-a' })
  const booking = await createGatedBooking(slot)

  await assert.rejects(
    () => freeEvaluationBooking(booking._id.toString(), 'admin-b'),
    (err) => assertAppError(err, 'FORBIDDEN', 403),
  )

  assert.equal(
    (await Booking.findById(booking._id)).evaluationId,
    'final',
    'the rejected call must not have taken effect',
  )
})

test('under concurrent calls, exactly one free succeeds and the booking ends up cleared', async () => {
  const slot = await createSlot({ evaluationId: 'midPoint' })
  const booking = await createGatedBooking(slot)

  const results = await Promise.allSettled([
    freeEvaluationBooking(booking._id.toString(), slot.adminUsername),
    freeEvaluationBooking(booking._id.toString(), slot.adminUsername),
  ])

  const fulfilled = results.filter((r) => r.status === 'fulfilled')
  const rejected = results.filter((r) => r.status === 'rejected')

  assert.equal(fulfilled.length, 1, 'only one call can find a still-gated booking to clear')
  assert.equal(rejected.length, 1)
  assert.ok(
    ['NOT_EVALUATION_GATED', 'FREE_EVALUATION_CONTENTION_TIMEOUT'].includes(rejected[0].reason.code),
    `unexpected rejection code: ${rejected[0].reason.code}`,
  )

  assert.equal((await Booking.findById(booking._id)).evaluationId, null)
})

// Sheets reads fail in these tests (disableSheetsWrites), so the attendance
// mirror is what the free action sees.
test('freeing an absent student records the absence and makes them a re-viva', async () => {
  const slot = await createSlot({ evaluationId: 'final' })
  const booking = await createGatedBooking(slot)
  await EvaluationAttendance.create({ studentUsername: 'alice', evaluationId: 'final', attendance: 'Absent' })

  const result = await freeEvaluationBooking(booking._id.toString(), slot.adminUsername)

  assert.equal(result.reviva, true)
  const audit = await AdminConfig.findOne({ type: 'booking_evaluation_freed' })
  assert.equal(audit.data.previousAttendance, 'Absent')
})

test('freeing a present or unmarked student is not a re-viva', async () => {
  const slot = await createSlot({ evaluationId: 'final' })
  const present = await createGatedBooking(slot)
  const unmarked = await createGatedBooking(slot, { studentUsername: 'bob' })
  await EvaluationAttendance.create({ studentUsername: 'alice', evaluationId: 'final', attendance: 'Present' })

  assert.equal((await freeEvaluationBooking(present._id.toString(), slot.adminUsername)).reviva, false)
  assert.equal((await freeEvaluationBooking(unmarked._id.toString(), slot.adminUsername)).reviva, false)

  const audits = await AdminConfig.find({ type: 'booking_evaluation_freed' }).sort({ 'data.studentUsername': 1 })
  assert.deepEqual(audits.map((a) => a.data.previousAttendance), ['Present', null])
})
