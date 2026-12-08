import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb, disableSheetsWrites, createSlot as createSlotWith, TEST_ADMIN } from '../helpers.js'

// No real Sheets calls are exercised here: createSlots/upsertSlot never touch
// Sheets, and this nonexistent spreadsheet id makes every mirror refresh fail,
// which the slot list has to survive.
disableSheetsWrites()

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { EvaluationAttendance } = await import('../../src/models/EvaluationAttendance.js')
const { MirrorRefresh } = await import('../../src/models/MirrorRefresh.js')
const { createSlots, listOpenSlots } = await import('../../src/services/slotService.js')
const { AppError } = await import('../../src/utils/AppError.js')

before(connectTestDb)

async function clean() {
  await Promise.all(
    [Slot, Booking, AdminConfig, ScheduleLock, EvaluationAttendance, MirrorRefresh].map((m) => m.deleteMany({})),
  )
}

beforeEach(clean)

after(async () => {
  await clean()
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

test('a Sheets failure does not tell an unevaluated student they were evaluated', async () => {
  const gated = await createSlot({ evaluationId: 'midPoint' })

  const [{ slots }] = await listOpenSlots('nobody-has-booked-anything')

  assert.equal(slots.find((s) => s.id.toString() === gated._id.toString()).status, 'open')
})

test('listOpenSlots reports alreadyEvaluated from mirrored attendance', async () => {
  const midPoint = await createSlot({ evaluationId: 'midPoint' })
  const final = await createSlot({ startHour: 12, endHour: 13, evaluationId: 'final' })
  await EvaluationAttendance.create({ studentUsername: 'alice', evaluationId: 'midPoint', attendance: 'Present' })

  const [{ slots }] = await listOpenSlots('alice')
  const statusOf = (slot) => slots.find((s) => s.id.toString() === slot._id.toString()).status

  assert.equal(statusOf(midPoint), 'alreadyEvaluated')
  assert.equal(statusOf(final), 'open', 'attendance for one evaluation says nothing about the other')
})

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

  const groups = await listOpenSlots('nobody-has-booked-anything')

  assert.equal(groups[0].slots[0].status, 'open')
  assert.equal(await MirrorRefresh.countDocuments(), 0, 'no refresh is even claimed')
})

test('listOpenSlots lets a re-viva (absent, then freed) book that evaluation again', async () => {
  const final = await createSlot({ evaluationId: 'final' })
  await EvaluationAttendance.create({ studentUsername: 'alice', evaluationId: 'final', attendance: 'Absent' })
  await AdminConfig.create({
    type: 'booking_evaluation_freed',
    data: { studentUsername: 'alice', evaluationId: 'final', previousAttendance: 'Absent' },
    changedBy: TEST_ADMIN.username,
  })

  const [{ slots }] = await listOpenSlots('alice')
  assert.equal(slots.find((s) => s.id.toString() === final._id.toString()).status, 'open')
})
