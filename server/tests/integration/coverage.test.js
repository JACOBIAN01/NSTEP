import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  startTestServer,
  apiRequest,
  disconnectTestDb,
  TEST_ADMIN,
  signAdminCookie,
} from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')

let server
let adminCookie
let otherAdminCookie
let studentCookie

before(async () => {
  server = await startTestServer()

  const admin = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })
  adminCookie = admin.cookie

  otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const student = await apiRequest(server.baseUrl, '/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'teststudent', password: 'Test@1234' }),
  })
  studentCookie = student.cookie
})

beforeEach(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await AdminConfig.deleteMany({})
})

after(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await AdminConfig.deleteMany({})
  await server.close()
  await disconnectTestDb()
})

// One release covering `hours` on a single date, through the real endpoint so
// the batch is created exactly as an admin would create it.
async function release(date, hours, cookie = adminCookie, evaluationId = 'midPoint') {
  const res = await apiRequest(
    server.baseUrl,
    '/admin/slots/release',
    {
      method: 'POST',
      body: JSON.stringify({
        days: [{ date, hourBlocks: hours.map((h) => ({ startHour: h, endHour: h + 1 })) }],
        evaluationId,
      }),
    },
    cookie,
  )
  assert.equal(res.status, 200, JSON.stringify(res.data))
  return res.data.batchId
}

test('coverage sums seats and bookings across every admin, not just the caller', async () => {
  const mineBatch = await release('2027-11-03', [11, 12], adminCookie)
  const theirsBatch = await release('2027-11-03', [14], otherAdminCookie)

  const mineSlot = await Slot.findOne({ batchId: mineBatch })
  const booked = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: mineSlot._id.toString() }) },
    studentCookie,
  )
  assert.equal(booked.status, 201)

  const theirsSlot = await Slot.findOne({ batchId: theirsBatch })
  await Booking.create({
    slotId: theirsSlot._id,
    studentUsername: 'ghost-covered-by-other-admin',
    batchId: theirsBatch,
    bookedAt: new Date(),
  })

  // Both admins see the identical, combined totals — this endpoint is
  // deliberately global, not scoped to whoever asks (backend.md rule 8).
  for (const cookie of [adminCookie, otherAdminCookie]) {
    const res = await apiRequest(server.baseUrl, '/admin/coverage', {}, cookie)
    assert.equal(res.status, 200)
    assert.equal(res.data.slotCount, 3, 'slots from both admins are counted')
    assert.equal(res.data.seatCount, 12)
    assert.equal(res.data.seatsTaken, 2, 'bookings from both admins are counted')
    assert.equal(res.data.bookedCount, 2)
    assert.ok(
      res.data.students.find((s) => s.userId === 'teststudent').status !== 'needsSlot',
      'a student booked under one admin is covered when the other admin checks',
    )
    assert.equal(res.data.students.find((s) => s.userId === 'teststudent').status, 'booked')
  }
})

test('coverage reports a per-admin breakdown alongside the combined totals', async () => {
  const mineBatch = await release('2027-11-04', [11, 12], adminCookie)
  await release('2027-11-04', [14], otherAdminCookie)

  const mineSlot = await Slot.findOne({ batchId: mineBatch })
  await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: mineSlot._id.toString() }) },
    studentCookie,
  )

  const res = await apiRequest(server.baseUrl, '/admin/coverage', {}, adminCookie)
  assert.equal(res.status, 200)

  const mine = res.data.byAdmin.find((a) => a.adminUsername === TEST_ADMIN.username)
  const theirs = res.data.byAdmin.find((a) => a.adminUsername === 'otheradmin')

  assert.ok(mine, "the caller's own contribution appears in byAdmin")
  assert.equal(mine.slotCount, 2)
  assert.equal(mine.seatCount, 8)
  assert.equal(mine.bookedCount, 1)
  assert.equal(mine.seatsFree, 7)

  assert.ok(theirs, "another admin's contribution appears in byAdmin too")
  assert.equal(theirs.slotCount, 1)
  assert.equal(theirs.seatCount, 4)
  assert.equal(theirs.bookedCount, 0)

  const combinedSlots = res.data.byAdmin.reduce((sum, a) => sum + a.slotCount, 0)
  assert.equal(combinedSlots, res.data.slotCount, 'byAdmin rows sum to the top-level total')
})

test('coverage sums slots and seats per upcoming date across every admin', async () => {
  await release('2027-11-07', [11, 12], adminCookie)
  await release('2027-11-07', [14], otherAdminCookie)
  await release('2027-11-08', [11], adminCookie)

  const res = await apiRequest(server.baseUrl, '/admin/coverage', {}, otherAdminCookie)
  assert.equal(res.status, 200)

  const day7 = res.data.days.find((d) => d.date === '2027-11-07')
  const day8 = res.data.days.find((d) => d.date === '2027-11-08')

  assert.equal(day7.slotCount, 3, "both admins' releases on the same date are combined")
  assert.equal(day7.seatCount, 12)
  assert.equal(day7.bookedCount, 0)
  assert.equal(day7.seatsFree, 12)

  assert.equal(day8.slotCount, 1)
  assert.equal(day8.seatCount, 4)
})

test('a booked id with no directory row is reported, never silently dropped', async () => {
  const batchId = await release('2027-11-06', [11])
  const slot = await Slot.findOne({ batchId })

  // Only possible if the Credentials and Students tabs have drifted apart.
  await Booking.create({ slotId: slot._id, studentUsername: 'ghost-id', batchId })

  const res = await apiRequest(server.baseUrl, '/admin/coverage', {}, adminCookie)

  assert.ok(res.data.unknownBooked.includes('ghost-id'))
})

test('a student cannot read coverage', async () => {
  const coverage = await apiRequest(server.baseUrl, '/admin/coverage', {}, studentCookie)
  assert.equal(coverage.status, 403)
})

test('coverage is separate for each evaluation and opens on the latest release', async () => {
  await release('2027-11-09', [11], adminCookie, 'midPoint')
  await release('2027-11-10', [11, 12], adminCookie, 'final')

  const opened = await apiRequest(server.baseUrl, '/admin/coverage', {}, adminCookie)
  assert.equal(opened.data.evaluationId, 'final')
  assert.equal(opened.data.slotCount, 2)

  const midPoint = await apiRequest(
    server.baseUrl,
    '/admin/coverage?evaluationId=midPoint',
    {},
    adminCookie,
  )
  assert.equal(midPoint.data.evaluationId, 'midPoint')
  assert.equal(midPoint.data.slotCount, 1)
})

test('an unknown evaluation is rejected', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/coverage?evaluationId=nope', {}, adminCookie)

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test("mentor history lists every mentor's slots for the chosen evaluation only", async () => {
  await release('2027-11-09', [11], adminCookie, 'midPoint')
  await release('2027-11-10', [11, 12], adminCookie, 'final')
  await release('2027-11-10', [14], otherAdminCookie, 'final')

  const final = await apiRequest(
    server.baseUrl,
    '/admin/coverage/mentors?evaluationId=final',
    {},
    otherAdminCookie,
  )
  assert.equal(final.status, 200)
  assert.equal(final.data.evaluationId, 'final')
  const byMentor = Object.fromEntries(
    final.data.mentors.map((m) => [m.adminUsername, [m.totalSlots, m.slotsUpcoming, m.slotsGiven]]),
  )
  assert.deepEqual(byMentor, { [TEST_ADMIN.username]: [2, 2, 0], otheradmin: [1, 1, 0] })
  assert.equal(final.data.totals.totalSlots, 3)

  const midPoint = await apiRequest(
    server.baseUrl,
    '/admin/coverage/mentors?evaluationId=midPoint',
    {},
    adminCookie,
  )
  assert.equal(midPoint.data.totals.totalSlots, 1)
})

test('mentor history rejects a missing or unknown evaluation', async () => {
  for (const search of ['', '?evaluationId=nope']) {
    const res = await apiRequest(
      server.baseUrl,
      `/admin/coverage/mentors${search}`,
      {},
      adminCookie,
    )
    assert.equal(res.status, 400)
    assert.equal(res.data.error.code, 'VALIDATION_ERROR')
  }
})

test('a student cannot read mentor history', async () => {
  const res = await apiRequest(
    server.baseUrl,
    '/admin/coverage/mentors?evaluationId=final',
    {},
    studentCookie,
  )
  assert.equal(res.status, 403)
})
