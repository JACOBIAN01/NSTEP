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
const { MirrorRefresh } = await import('../../src/models/MirrorRefresh.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')
const { getMirroredAttendance, claimMirrorRefresh, attendanceMirrorWrites, refreshAttendanceMirror, MIRROR_REFRESH_INTERVAL_MS } =
  await import('../../src/services/evaluationGateService.js')

async function clean() {
  await Promise.all([Slot, Booking, ScheduleLock, SyncFailure, EvaluationAttendance, MirrorRefresh, AdminConfig].map((m) => m.deleteMany({})))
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

test('only one of many concurrent callers claims a mirror refresh', async () => {
  const now = new Date()

  const claims = await Promise.all(Array.from({ length: 20 }, () => claimMirrorRefresh(now)))

  assert.equal(claims.filter(Boolean).length, 1)
})

test('a mirror refresh can be claimed again only after the interval', async () => {
  const start = new Date()
  assert.equal(await claimMirrorRefresh(start), true)

  assert.equal(await claimMirrorRefresh(new Date(start.getTime() + MIRROR_REFRESH_INTERVAL_MS - 1)), false)
  assert.equal(await claimMirrorRefresh(new Date(start.getTime() + MIRROR_REFRESH_INTERVAL_MS)), true)
})

test('a failed refresh does not throw and is not retried until the next interval', async () => {
  await refreshAttendanceMirror()

  assert.equal(await claimMirrorRefresh(), false)
})

test('only attendance that differs from the mirror is written', () => {
  const profile = (midPoint, final) => ({
    evaluations: { midPoint: midPoint && { attendance: midPoint }, final: final && { attendance: final } },
  })
  const profiles = new Map([
    ['same', profile('Present', null)],
    ['newlyMarked', profile('Absent', null)],
    ['cleared', profile(null, null)],
  ])
  const mirror = [
    { studentUsername: 'same', evaluationId: 'midPoint', attendance: 'Present' },
    { studentUsername: 'cleared', evaluationId: 'midPoint', attendance: 'Present' },
  ]

  const writes = attendanceMirrorWrites(profiles, mirror).map(({ updateOne }) => [
    updateOne.filter.studentUsername,
    updateOne.filter.evaluationId,
    updateOne.update.attendance,
  ])

  assert.deepEqual(writes, [
    ['newlyMarked', 'midPoint', 'Absent'],
    ['cleared', 'midPoint', null],
  ])
})

// The audit entry the free action writes; previousAttendance is what makes it a re-viva.
const freed = (studentUsername, previousAttendance) =>
  AdminConfig.create({
    type: 'booking_evaluation_freed',
    data: { studentUsername, evaluationId: 'midPoint', previousAttendance },
    changedBy: 'some-admin',
  })

test('an absent student freed for rebooking (a re-viva) may book again', async () => {
  const slot = await createSlotWith(Slot, { evaluationId: 'midPoint' })
  await mirror('alice', 'Absent')
  await freed('alice', 'Absent')

  assert.ok(await bookSlot(slot._id.toString(), 'alice'))
})

test('a re-viva of another student does not let this one through', async () => {
  const slot = await createSlotWith(Slot, { evaluationId: 'midPoint' })
  await mirror('alice', 'Absent')
  await freed('bob', 'Absent')

  await assert.rejects(() => bookSlot(slot._id.toString(), 'alice'), { code: 'ALREADY_EVALUATED' })
})

test('a present student stays blocked even after being freed', async () => {
  const slot = await createSlotWith(Slot, { evaluationId: 'midPoint' })
  await mirror('alice', 'Present')
  await freed('alice', 'Present')

  await assert.rejects(() => bookSlot(slot._id.toString(), 'alice'), { code: 'ALREADY_EVALUATED' })
})
