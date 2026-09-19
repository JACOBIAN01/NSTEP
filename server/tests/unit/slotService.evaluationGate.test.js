import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb, disableSheetsWrites, createSlot as createSlotWith, TEST_ADMIN } from '../helpers.js'

// No real Sheets calls are exercised here: createSlots/upsertSlot never touch
// Sheets, and the fail-closed test below relies on this nonexistent
// spreadsheet id to force the attendance check to error.
disableSheetsWrites()

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { createSlots, listOpenSlots } = await import('../../src/services/slotService.js')
const { AppError } = await import('../../src/utils/AppError.js')

before(connectTestDb)

beforeEach(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await AdminConfig.deleteMany({})
  await ScheduleLock.deleteMany({})
})

after(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await AdminConfig.deleteMany({})
  await ScheduleLock.deleteMany({})
  await disconnectTestDb()
})

function createSlot(overrides = {}) {
  return createSlotWith(Slot, overrides)
}

function release(overrides = {}) {
  return createSlots({
    changedBy: TEST_ADMIN.username,
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    ...overrides,
  })
}

test('createSlots rejects an unrecognised evaluationId', async () => {
  await assert.rejects(
    () =>
      release({
        days: [{ date: '2999-01-01', hourBlocks: [{ startHour: 10, endHour: 11 }] }],
        evaluationId: 'not-real',
      }),
    (err) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
  )
})

test('createSlots rejects a release with no evaluationId at all', async () => {
  await assert.rejects(
    () => release({ days: [{ date: '2999-01-05', hourBlocks: [{ startHour: 10, endHour: 11 }] }] }),
    (err) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    'every new release must say which evaluation it belongs to',
  )
})

test('createSlots stamps evaluationId onto every slot it creates', async () => {
  await release({
    days: [{ date: '2999-01-02', hourBlocks: [{ startHour: 10, endHour: 11 }] }],
    evaluationId: 'midPoint',
  })

  const slot = await Slot.findOne({ date: '2999-01-02', adminUsername: TEST_ADMIN.username })
  assert.equal(slot.evaluationId, 'midPoint')
})

test('a pre-existing ungated slot (created before evaluationId was required) stays null', async () => {
  // Simulates a slot from before this requirement existed — createSlots itself
  // can no longer produce one, but old data must keep working.
  const slot = await createSlot()
  assert.equal(slot.evaluationId, null)
})

test('re-releasing an existing slot time keeps its original evaluationId', async () => {
  await release({
    days: [{ date: '2999-01-03', hourBlocks: [{ startHour: 10, endHour: 11 }] }],
    evaluationId: 'midPoint',
  })
  await release({
    days: [{ date: '2999-01-03', hourBlocks: [{ startHour: 10, endHour: 11 }] }],
    evaluationId: 'final',
  })

  const slot = await Slot.findOne({ date: '2999-01-03', adminUsername: TEST_ADMIN.username })
  assert.equal(slot.evaluationId, 'midPoint', 're-release must not overwrite the tag set at creation')
})

test(
  'listOpenSlots fails closed per-slot when the attendance check errors, without breaking ungated slots',
  async () => {
    const gated = await createSlot({ evaluationId: 'midPoint' })
    const ungated = await createSlot({ startHour: 12, endHour: 13 })

    const groups = await listOpenSlots('nobody-has-booked-anything')
    const allSlots = groups.flatMap((g) => g.slots)

    const gatedDTO = allSlots.find((s) => s.id.toString() === gated._id.toString())
    const ungatedDTO = allSlots.find((s) => s.id.toString() === ungated._id.toString())

    assert.equal(
      gatedDTO.status,
      'alreadyEvaluated',
      'a gated slot fails closed when the attendance check cannot be verified',
    )
    assert.equal(ungatedDTO.status, 'open', 'an ungated slot is unaffected by the Sheets failure')
  },
)

test('listOpenSlots blocks a second slot for an evaluation the student already has a pending booking for', async () => {
  const held = await createSlot({ evaluationId: 'midPoint' })
  const other = await createSlot({ startHour: 12, endHour: 13, evaluationId: 'midPoint' })

  await Booking.create({
    slotId: held._id,
    studentUsername: 'has-a-pending-booking',
    batchId: held.batchId,
    evaluationId: held.evaluationId,
    bookedAt: new Date(),
  })

  const groups = await listOpenSlots('has-a-pending-booking')
  const otherDTO = groups.flatMap((g) => g.slots).find((s) => s.id.toString() === other._id.toString())

  assert.equal(otherDTO.status, 'blockedByOtherBooking')
})

test('listOpenSlots never touches Sheets when nothing in view is gated', async () => {
  await createSlot()

  // No throw and a plain "open" status is the signal: if this reached Sheets
  // with the fake spreadsheet id from disableSheetsWrites(), it would fail
  // closed to alreadyEvaluated instead.
  const groups = await listOpenSlots('nobody-has-booked-anything')
  assert.equal(groups[0].slots[0].status, 'open')
})
