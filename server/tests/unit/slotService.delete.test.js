import { test, before, beforeEach, after, mock } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import {
  connectTestDb,
  disconnectTestDb,
  disableSheetsWrites,
  createSlot as createSlotWith,
  TEST_ADMIN,
} from '../helpers.js'

disableSheetsWrites()

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')
const { deleteSlot } = await import('../../src/services/slotService.js')
const { bookSlot } = await import('../../src/services/bookingService.js')
const { AppError } = await import('../../src/utils/AppError.js')

before(connectTestDb)

beforeEach(async () => {
  mock.restoreAll()
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await AdminConfig.deleteMany({})
  await SyncFailure.deleteMany({})
})

after(async () => {
  mock.restoreAll()
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await AdminConfig.deleteMany({})
  await SyncFailure.deleteMany({})
  await disconnectTestDb()
})

function createSlot(overrides = {}) {
  return createSlotWith(Slot, overrides)
}

function bookingFor(slot, studentUsername) {
  return Booking.create({
    slotId: slot._id,
    studentUsername,
    batchId: slot.batchId,
    bookedAt: new Date(),
  })
}

test('deletes the slot and every booking on it', async () => {
  const slot = await createSlot({ bookedCount: 2 })
  await bookingFor(slot, 'alice')
  await bookingFor(slot, 'bob')

  const result = await deleteSlot(slot._id.toString(), TEST_ADMIN.username)

  assert.equal(result.removedBookings, 2)
  assert.equal(await Slot.countDocuments({ _id: slot._id }), 0)
  assert.equal(await Booking.countDocuments({ slotId: slot._id }), 0)
})

test('leaves other slots and their bookings untouched', async () => {
  const batchId = new mongoose.Types.ObjectId()
  const target = await createSlot({ startHour: 10, endHour: 11, batchId, bookedCount: 1 })
  const other = await createSlot({ startHour: 14, endHour: 15, batchId, bookedCount: 1 })
  await bookingFor(target, 'alice')
  await bookingFor(other, 'bob')

  await deleteSlot(target._id.toString(), TEST_ADMIN.username)

  assert.equal(await Slot.countDocuments({ _id: other._id }), 1)
  assert.equal(await Booking.countDocuments({ slotId: other._id }), 1)
})

test('records who was removed in a slot_deletion audit doc', async () => {
  const slot = await createSlot({ bookedCount: 1 })
  const booking = await bookingFor(slot, 'alice')

  await deleteSlot(slot._id.toString(), TEST_ADMIN.username)

  const audit = await AdminConfig.findOne({ type: 'slot_deletion' })
  assert.ok(audit, 'a slot_deletion doc must exist')
  assert.equal(audit.changedBy, TEST_ADMIN.username)
  assert.equal(audit.data.slotId.toString(), slot._id.toString())
  assert.equal(audit.data.date, slot.date)
  assert.equal(audit.data.startHour, slot.startHour)
  assert.deepEqual(
    audit.data.removedBookings.map((b) => b.studentUsername),
    ['alice'],
  )
  assert.equal(
    new Date(audit.data.removedBookings[0].bookedAt).getTime(),
    booking.bookedAt.getTime(),
    "the audit must preserve the destroyed booking's bookedAt",
  )
})

test('deleting a slot with no bookings still succeeds and reports zero', async () => {
  const slot = await createSlot()

  const result = await deleteSlot(slot._id.toString(), TEST_ADMIN.username)

  assert.equal(result.removedBookings, 0)
  assert.equal(await Slot.countDocuments({ _id: slot._id }), 0)
})

test('rejects an unknown slot id', async () => {
  await assert.rejects(deleteSlot(new mongoose.Types.ObjectId().toString(), TEST_ADMIN.username), (err) => {
    assert.ok(err instanceof AppError)
    assert.equal(err.code, 'NOT_FOUND')
    assert.equal(err.statusCode, 404)
    return true
  })
})

test('rejects a malformed slot id before touching the database', async () => {
  await assert.rejects(deleteSlot('not-an-object-id', TEST_ADMIN.username), (err) => {
    assert.ok(err instanceof AppError)
    assert.equal(err.code, 'VALIDATION_ERROR')
    assert.equal(err.statusCode, 400)
    return true
  })
})

test('a failure partway through rolls back the bookings and the audit doc', async () => {
  const slot = await createSlot({ bookedCount: 2 })
  await bookingFor(slot, 'alice')
  await bookingFor(slot, 'bob')

  // deleteOne is the last write in the transaction: by the time it runs, the
  // audit doc is written and the bookings are deleted. Both must come back.
  mock.method(Slot, 'deleteOne', () => {
    throw new Error('simulated database failure')
  })

  await assert.rejects(deleteSlot(slot._id.toString(), TEST_ADMIN.username), /simulated database failure/)

  mock.restoreAll()

  assert.equal(await Slot.countDocuments({ _id: slot._id }), 1, 'the slot must survive')
  assert.equal(await Booking.countDocuments({ slotId: slot._id }), 2, 'both bookings must come back')
  assert.equal(await AdminConfig.countDocuments({ type: 'slot_deletion' }), 0, 'the audit doc must roll back too')
})

test('a student freed by a deletion can book another slot in the same release', async () => {
  const batchId = new mongoose.Types.ObjectId()
  const doomed = await createSlot({ startHour: 10, endHour: 11, batchId })
  const survivor = await createSlot({ startHour: 14, endHour: 15, batchId })

  await bookSlot(doomed._id.toString(), 'alice')

  // The batch-scoped unique index blocks a second booking while the first stands.
  await assert.rejects(bookSlot(survivor._id.toString(), 'alice'), (err) => {
    assert.equal(err.code, 'ALREADY_BOOKED')
    return true
  })

  await deleteSlot(doomed._id.toString(), TEST_ADMIN.username)

  const rebooking = await bookSlot(survivor._id.toString(), 'alice')
  assert.equal(rebooking.slotId.toString(), survivor._id.toString())
  assert.equal((await Slot.findById(survivor._id)).bookedCount, 1)
})

test('drops unresolved sync_failures for the deleted bookings, leaving others alone', async () => {
  const slot = await createSlot({ bookedCount: 1 })
  const booking = await bookingFor(slot, 'alice')
  const unrelatedBookingId = new mongoose.Types.ObjectId()

  await SyncFailure.create([
    { bookingId: booking._id, payload: {}, attempts: 1, lastError: 'boom' },
    { bookingId: unrelatedBookingId, payload: {}, attempts: 1, lastError: 'boom' },
  ])

  await deleteSlot(slot._id.toString(), TEST_ADMIN.username)

  assert.equal(
    await SyncFailure.countDocuments({ bookingId: booking._id }),
    0,
    'a pending retry would otherwise re-append the deleted booking to the sheet',
  )
  assert.equal(await SyncFailure.countDocuments({ bookingId: unrelatedBookingId }), 1)
})

test('succeeds even though the booking-log cleanup cannot reach Sheets', async () => {
  // disableSheetsWrites() at the top of this file points every Sheets call at a
  // spreadsheet id that cannot exist, so the fire-and-forget cleanup genuinely
  // fails here. The deletion must still resolve and still be committed.
  const slot = await createSlot({ bookedCount: 1 })
  await bookingFor(slot, 'alice')

  const result = await deleteSlot(slot._id.toString(), TEST_ADMIN.username)

  assert.equal(result.removedBookings, 1)
  assert.equal(await Slot.countDocuments({ _id: slot._id }), 0)
  assert.equal(await Booking.countDocuments({ slotId: slot._id }), 0)
})
