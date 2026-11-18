import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb, disableSheetsWrites, createSlot as createSlotWith } from '../helpers.js'

// The nonexistent spreadsheet id makes every Sheets read fail, which is exactly
// the outage these tests are about.
disableSheetsWrites()

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')
const { EvaluationAttendance } = await import('../../src/models/EvaluationAttendance.js')
const { bookSlot } = await import('../../src/services/bookingService.js')
const { getMirroredAttendance } = await import('../../src/services/evaluationGateService.js')

async function clean() {
  await Promise.all([Slot, Booking, ScheduleLock, SyncFailure, EvaluationAttendance].map((m) => m.deleteMany({})))
}

before(connectTestDb)
beforeEach(clean)

after(async () => {
  await clean()
  await disconnectTestDb()
})

const mirror = (studentUsername, attendance) =>
  EvaluationAttendance.create({ studentUsername, evaluationId: 'midPoint', attendance })

test('a Sheets failure does not block a booking on an evaluation slot', async () => {
  const slot = await createSlotWith(Slot, { evaluationId: 'midPoint' })

  const booking = await bookSlot(slot._id.toString(), 'alice')

  assert.equal(booking.studentUsername, 'alice')
  assert.equal((await Slot.findById(slot._id)).bookedCount, 1)
})

test('during a Sheets failure the mirror still stops an evaluated student', async () => {
  const slot = await createSlotWith(Slot, { evaluationId: 'midPoint' })
  await mirror('alice', 'Absent')

  await assert.rejects(() => bookSlot(slot._id.toString(), 'alice'), { code: 'ALREADY_EVALUATED' })
  assert.equal((await Slot.findById(slot._id)).bookedCount, 0)
})

test('a mirrored blank attendance does not stop a booking during a Sheets failure', async () => {
  const slot = await createSlotWith(Slot, { evaluationId: 'midPoint' })
  await mirror('alice', null)

  assert.ok(await bookSlot(slot._id.toString(), 'alice'))
})

test('mirrored attendance is read per student', async () => {
  await mirror('alice', 'Present')

  assert.deepEqual(await getMirroredAttendance('alice'), { midPoint: 'Present' })
  assert.deepEqual(await getMirroredAttendance('bob'), {})
})
