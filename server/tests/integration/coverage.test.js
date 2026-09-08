import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { startTestServer, apiRequest, disconnectTestDb, TEST_ADMIN, signAdminCookie } from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')

let server
let adminCookie
let studentCookie

before(async () => {
  server = await startTestServer()

  const admin = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })
  adminCookie = admin.cookie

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
// the batch is created exactly as the admin would create it.
async function release(date, hours) {
  const res = await apiRequest(
    server.baseUrl,
    '/admin/slots/release',
    {
      method: 'POST',
      body: JSON.stringify({
        days: [{ date, hourBlocks: hours.map((h) => ({ startHour: h, endHour: h + 1 })) }],
      }),
    },
    adminCookie,
  )
  assert.equal(res.status, 200, JSON.stringify(res.data))
  return res.data.batchId
}

test('a release is listed with its seat count, newest first', async () => {
  const older = await release('2027-11-01', [11, 12])
  const newer = await release('2027-11-02', [11, 12, 13])

  const res = await apiRequest(server.baseUrl, '/admin/batches', {}, adminCookie)
  assert.equal(res.status, 200)

  const ids = res.data.batches.map((b) => b.batchId)
  assert.equal(ids[0], newer, 'the newest release comes first')
  assert.ok(ids.includes(older))

  const first = res.data.batches[0]
  assert.equal(first.slotCount, 3)
  assert.equal(first.seatCount, 15, 'three slots at five students each')
  assert.equal(first.seatsTaken, 0)
  assert.equal(first.firstDate, '2027-11-02')
  assert.equal(first.releasedBy, TEST_ADMIN.username)
})

test('coverage reports who holds no booking in the release', async () => {
  const batchId = await release('2027-11-03', [11, 12])

  const before = await apiRequest(server.baseUrl, `/admin/coverage?batchId=${batchId}`, {}, adminCookie)
  assert.equal(before.status, 200)
  assert.equal(before.data.seatCount, 10)
  assert.equal(before.data.seatsTaken, 0)
  assert.equal(before.data.bookedCount, 0)
  assert.ok(before.data.studentCount > 1, 'the real directory has students in it')
  assert.equal(
    before.data.unbookedCount,
    before.data.studentCount,
    'with nothing booked, every student is unbooked',
  )
  assert.ok(
    before.data.unbooked.some((s) => s.userId === 'teststudent'),
    'the test student appears while they hold no booking',
  )

  const slot = await Slot.findOne({ batchId })
  const booked = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(booked.status, 201)

  const after = await apiRequest(server.baseUrl, `/admin/coverage?batchId=${batchId}`, {}, adminCookie)
  assert.equal(after.data.seatsTaken, 1)
  assert.equal(after.data.bookedCount, 1)
  assert.equal(after.data.unbookedCount, before.data.unbookedCount - 1)
  assert.ok(
    !after.data.unbooked.some((s) => s.userId === 'teststudent'),
    'a booked student drops off the list',
  )
  assert.ok(
    after.data.bookedStudents.some((s) => s.userId === 'teststudent'),
    'a booked student appears in bookedStudents by name',
  )
})

test('daily coverage sums slots and seats per date across every batch', async () => {
  await release('2027-11-07', [11, 12])
  await release('2027-11-07', [14])
  await release('2027-11-08', [11])

  const res = await apiRequest(server.baseUrl, '/admin/coverage/daily', {}, adminCookie)
  assert.equal(res.status, 200)

  const day7 = res.data.days.find((d) => d.date === '2027-11-07')
  const day8 = res.data.days.find((d) => d.date === '2027-11-08')

  assert.equal(day7.slotCount, 3, 'both releases on the same date are combined')
  assert.equal(day7.seatCount, 15)
  assert.equal(day7.bookedCount, 0)
  assert.equal(day7.seatsFree, 15)

  assert.equal(day8.slotCount, 1)
  assert.equal(day8.seatCount, 5)
})

test('daily coverage never includes another admin\'s slots', async () => {
  await release('2027-11-09', [11])
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const res = await apiRequest(server.baseUrl, '/admin/coverage/daily', {}, otherAdminCookie)
  assert.equal(res.status, 200)
  assert.ok(
    res.data.days.every((d) => d.date !== '2027-11-09'),
    'admin B must never see admin A\'s day totals',
  )
})

test('a student cannot read daily coverage', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/coverage/daily', {}, studentCookie)
  assert.equal(res.status, 403)
})

test('coverage is per release, so booking one batch leaves the other short', async () => {
  const mine = await release('2027-11-04', [11])
  const other = await release('2027-11-05', [11])

  const slot = await Slot.findOne({ batchId: mine })
  await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )

  const first = await apiRequest(server.baseUrl, `/admin/coverage?batchId=${mine}`, {}, adminCookie)
  const second = await apiRequest(server.baseUrl, `/admin/coverage?batchId=${other}`, {}, adminCookie)

  assert.equal(first.data.bookedCount, 1)
  assert.equal(second.data.bookedCount, 0, 'a booking in one release says nothing about another')
  assert.equal(second.data.unbookedCount, second.data.studentCount)
})

test('a booked id with no directory row is reported, never silently dropped', async () => {
  const batchId = await release('2027-11-06', [11])
  const slot = await Slot.findOne({ batchId })

  // Only possible if the Credentials and Students tabs have drifted apart.
  await Booking.create({ slotId: slot._id, studentUsername: 'ghost-id', batchId })

  const res = await apiRequest(server.baseUrl, `/admin/coverage?batchId=${batchId}`, {}, adminCookie)

  assert.deepEqual(res.data.unknownBooked, ['ghost-id'])
})

test('coverage rejects a missing, malformed or unknown batch', async () => {
  const missing = await apiRequest(server.baseUrl, '/admin/coverage', {}, adminCookie)
  assert.equal(missing.status, 400)
  assert.equal(missing.data.error.code, 'VALIDATION_ERROR')

  const malformed = await apiRequest(server.baseUrl, '/admin/coverage?batchId=nope', {}, adminCookie)
  assert.equal(malformed.status, 400)

  const unknown = await apiRequest(
    server.baseUrl,
    `/admin/coverage?batchId=${new mongoose.Types.ObjectId()}`,
    {},
    adminCookie,
  )
  assert.equal(unknown.status, 404)
})

test('a different admin never sees another admin\'s batches or coverage', async () => {
  const batchId = await release('2027-11-05', [11, 12])
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const batches = await apiRequest(server.baseUrl, '/admin/batches', {}, otherAdminCookie)
  assert.equal(batches.status, 200)
  assert.ok(
    batches.data.batches.every((b) => b.batchId !== batchId),
    'admin B must never see a batch admin A released',
  )

  const coverage = await apiRequest(server.baseUrl, `/admin/coverage?batchId=${batchId}`, {}, otherAdminCookie)
  assert.equal(coverage.status, 404, 'a real batch belonging to another admin reads the same as no such batch')
})

test('a student cannot read batches or coverage', async () => {
  const batches = await apiRequest(server.baseUrl, '/admin/batches', {}, studentCookie)
  assert.equal(batches.status, 403)

  const coverage = await apiRequest(
    server.baseUrl,
    `/admin/coverage?batchId=${new mongoose.Types.ObjectId()}`,
    {},
    studentCookie,
  )
  assert.equal(coverage.status, 403)
})
