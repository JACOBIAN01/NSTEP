import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import {
  startTestServer,
  apiRequest,
  disconnectTestDb,
  TEST_ADMIN,
  readBookingLogIds,
  deleteBookingLogRowsByBookingId,
  createSlot as createSlotWith,
  signAdminCookie,
} from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')

let server
let adminCookie
let studentCookie

function createSlot(overrides = {}) {
  return createSlotWith(Slot, overrides)
}

// Rows this file writes to the real BookingLog tab. The deletion test is meant
// to remove its own row; this is the net for when it doesn't.
const strayBookingLogIds = []

before(async () => {
  server = await startTestServer()

  const login = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })
  adminCookie = login.cookie

  const studentLogin = await apiRequest(server.baseUrl, '/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'teststudent', password: 'Test@1234' }),
  })
  studentCookie = studentLogin.cookie
})

beforeEach(async () => {
  await Slot.deleteMany({})
  await AdminConfig.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
})

after(async () => {
  try {
    await deleteBookingLogRowsByBookingId(strayBookingLogIds)
  } catch (err) {
    console.error('BookingLog cleanup failed (leftover test rows may remain):', err.message)
  }

  await Slot.deleteMany({})
  await AdminConfig.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await server.close()
  await disconnectTestDb()
})

// This file tests release mechanics, not evaluation gating (see
// evaluationGate.test.js for that) — every call defaults to a valid
// evaluationId purely because the field is now mandatory.
function release(days, evaluationId = 'midPoint') {
  return apiRequest(
    server.baseUrl,
    '/admin/slots/release',
    { method: 'POST', body: JSON.stringify({ days, evaluationId }) },
    adminCookie,
  )
}

test('admin can release slots for an explicit, arbitrary date range', async () => {
  // 2027-03-10 is a Wednesday — proves the release is no longer weekend-only.
  const res = await release([
    { date: '2027-03-10', hourBlocks: [{ startHour: 10, endHour: 11 }] },
    { date: '2027-03-11', hourBlocks: [{ startHour: 10, endHour: 11 }] },
  ])
  assert.equal(res.status, 200)
  assert.ok(res.data.batchId)
  assert.equal(res.data.slotCount, 2)

  const list = await apiRequest(server.baseUrl, '/admin/slots', {}, adminCookie)
  assert.equal(list.status, 200)
  assert.equal(list.data.slots.length, 2)
  assert.ok(list.data.slots.every((s) => s.isOpenByAdmin))
})

test('admin can give different days different hours in one release', async () => {
  const res = await release([
    { date: '2027-04-01', hourBlocks: [{ startHour: 11, endHour: 12 }] },
    {
      date: '2027-04-02',
      hourBlocks: [
        { startHour: 11, endHour: 12 },
        { startHour: 14, endHour: 15 },
      ],
    },
  ])
  assert.equal(res.status, 200)
  assert.equal(res.data.slotCount, 3)

  const slots = await Slot.find({ batchId: res.data.batchId }).sort({ date: 1, startHour: 1 })
  assert.equal(slots.length, 3)
  assert.deepEqual(
    slots.map((s) => `${s.date} ${s.startHour}`),
    ['2027-04-01 11', '2027-04-02 11', '2027-04-02 14'],
  )
})

test('release rejects a past date and writes nothing', async () => {
  const res = await release([{ date: '2020-01-01', hourBlocks: [{ startHour: 10, endHour: 11 }] }])
  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
  assert.equal(await Slot.countDocuments({}), 0)
})

test('release rejects a duplicate date within the same call', async () => {
  const res = await release([
    { date: '2027-05-01', hourBlocks: [{ startHour: 10, endHour: 11 }] },
    { date: '2027-05-01', hourBlocks: [{ startHour: 14, endHour: 15 }] },
  ])
  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
  assert.equal(await Slot.countDocuments({}), 0)
})

test('release rejects an invalid hour block partway through and writes nothing at all', async () => {
  const res = await release([
    { date: '2027-06-01', hourBlocks: [{ startHour: 10, endHour: 11 }] },
    { date: '2027-06-02', hourBlocks: [{ startHour: 25, endHour: 26 }] },
  ])
  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
  assert.equal(await Slot.countDocuments({}), 0, 'the whole call must fail closed, not partially write')
})

test('release accepts the viva-day boundary hours and rejects outside them', async () => {
  const earliest = await release([{ date: '2027-06-03', hourBlocks: [{ startHour: 10, endHour: 11 }] }])
  assert.equal(earliest.status, 200, 'the earliest valid start, 10 AM, must be accepted')

  const latest = await release([{ date: '2027-06-04', hourBlocks: [{ startHour: 19, endHour: 20 }] }])
  assert.equal(latest.status, 200, 'the latest valid start, 7 PM, must be accepted')

  const tooEarly = await release([{ date: '2027-06-05', hourBlocks: [{ startHour: 9, endHour: 10 }] }])
  assert.equal(tooEarly.status, 400)
  assert.equal(tooEarly.data.error.code, 'VALIDATION_ERROR')

  const tooLate = await release([{ date: '2027-06-06', hourBlocks: [{ startHour: 20, endHour: 21 }] }])
  assert.equal(tooLate.status, 400)
  assert.equal(tooLate.data.error.code, 'VALIDATION_ERROR')
})

test('release rejects a range longer than the safety cap', async () => {
  const days = Array.from({ length: 91 }, (_, i) => {
    const date = new Date(Date.UTC(2028, 0, 1 + i)).toISOString().slice(0, 10)
    return { date, hourBlocks: [{ startHour: 10, endHour: 11 }] }
  })

  const res = await release(days)
  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('release rejects a missing or unrecognised evaluationId', async () => {
  const day = [{ date: '2027-07-03', hourBlocks: [{ startHour: 10, endHour: 11 }] }]

  const missing = await apiRequest(
    server.baseUrl,
    '/admin/slots/release',
    { method: 'POST', body: JSON.stringify({ days: day }) },
    adminCookie,
  )
  assert.equal(missing.status, 400)
  assert.equal(missing.data.error.code, 'VALIDATION_ERROR')

  const unrecognised = await release(day, 'not-real')
  assert.equal(unrecognised.status, 400)
  assert.equal(unrecognised.data.error.code, 'VALIDATION_ERROR')
})

test('two concurrent releases targeting the same not-yet-existing slot never crash or duplicate', async () => {
  const day = { date: '2027-07-04', hourBlocks: [{ startHour: 10, endHour: 11 }] }

  const [first, second] = await Promise.all([release([day]), release([day])])

  assert.equal(first.status, 200)
  assert.equal(second.status, 200)

  const slots = await Slot.find({ date: '2027-07-04', startHour: 10 })
  assert.equal(slots.length, 1, 'the same date+hour must never produce two Slot documents')
  assert.ok(
    slots[0].batchId.toString() === first.data.batchId.toString() ||
      slots[0].batchId.toString() === second.data.batchId.toString(),
    "the slot's batch must be whichever release actually won the insert race",
  )
})

test('admin can toggle a slot closed and back open', async () => {
  const config = await AdminConfig.create({ type: 'slot_release', data: {}, changedBy: 'admin' })
  const slot = await Slot.create({
    date: '2999-09-13',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    bookedCount: 0,
  })

  const close = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}`,
    { method: 'PATCH', body: JSON.stringify({ isOpenByAdmin: false }) },
    adminCookie,
  )
  assert.equal(close.status, 200)
  assert.equal(close.data.slot.isOpenByAdmin, false)

  const reopen = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}`,
    { method: 'PATCH', body: JSON.stringify({ isOpenByAdmin: true }) },
    adminCookie,
  )
  assert.equal(reopen.status, 200)
  assert.equal(reopen.data.slot.isOpenByAdmin, true)
})

test('a different admin cannot toggle another admin\'s slot', async () => {
  const config = await AdminConfig.create({ type: 'slot_release', data: {}, changedBy: 'admin' })
  const slot = await Slot.create({
    date: '2999-09-13',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    bookedCount: 0,
  })
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const res = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}`,
    { method: 'PATCH', body: JSON.stringify({ isOpenByAdmin: false }) },
    otherAdminCookie,
  )
  assert.equal(res.status, 403)
  assert.equal(res.data.error.code, 'FORBIDDEN')

  const unchanged = await Slot.findById(slot._id)
  assert.equal(unchanged.isOpenByAdmin, true, 'the rejected toggle must not have taken effect')
})

test('a different admin cannot delete another admin\'s slot', async () => {
  const config = await AdminConfig.create({ type: 'slot_release', data: {}, changedBy: 'admin' })
  const slot = await Slot.create({
    date: '2027-08-09',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    bookedCount: 0,
  })
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const res = await removeSlot(slot._id, otherAdminCookie)
  assert.equal(res.status, 403)
  assert.equal(res.data.error.code, 'FORBIDDEN')
  assert.ok(await Slot.findById(slot._id), 'the rejected delete must not have taken effect')
})

test('toggling a slot rejects a non-boolean isOpenByAdmin', async () => {
  const config = await AdminConfig.create({ type: 'slot_release', data: {}, changedBy: 'admin' })
  const slot = await Slot.create({
    date: '2999-09-13',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    bookedCount: 0,
  })

  const res = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}`,
    { method: 'PATCH', body: JSON.stringify({ isOpenByAdmin: 'yes' }) },
    adminCookie,
  )
  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('toggling a slot rejects a malformed id instead of throwing an uncaught CastError', async () => {
  const res = await apiRequest(
    server.baseUrl,
    '/admin/slots/not-an-object-id',
    { method: 'PATCH', body: JSON.stringify({ isOpenByAdmin: true }) },
    adminCookie,
  )
  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('slot list and toggle responses return a clean shape, not raw Mongoose fields', async () => {
  const config = await AdminConfig.create({ type: 'slot_release', data: {}, changedBy: 'admin' })
  const slot = await Slot.create({
    date: '2999-09-13',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    bookedCount: 0,
  })

  const list = await apiRequest(server.baseUrl, '/admin/slots', {}, adminCookie)
  assert.equal(list.status, 200)
  const listed = list.data.slots.find((s) => s.id === slot._id.toString())
  assert.ok(listed, 'the created slot should appear, addressable by "id"')
  assert.deepEqual(Object.keys(listed).sort(), [
    'bookedCount',
    'date',
    'endHour',
    'endMinute',
    'evaluationId',
    'id',
    'isOpenByAdmin',
    'startHour',
    'startMinute',
    'startsAt',
  ])

  const toggle = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}`,
    { method: 'PATCH', body: JSON.stringify({ isOpenByAdmin: false }) },
    adminCookie,
  )
  assert.equal(toggle.status, 200)
  assert.equal(toggle.data.slot.id, slot._id.toString())
  assert.deepEqual(
    Object.keys(toggle.data.slot).sort(),
    ['bookedCount', 'date', 'endHour', 'endMinute', 'evaluationId', 'id', 'isOpenByAdmin', 'startHour', 'startMinute', 'startsAt'],
  )
})

function removeSlot(id, cookie) {
  return apiRequest(server.baseUrl, `/admin/slots/${id}`, { method: 'DELETE' }, cookie)
}

test('admin can remove a released slot and its bookings in one call', async () => {
  const config = await AdminConfig.create({ type: 'slot_release', data: {}, changedBy: 'admin' })
  const slot = await Slot.create({
    date: '2027-08-01',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    bookedCount: 2,
  })
  await Booking.create([
    { slotId: slot._id, studentUsername: 'alice', batchId: config._id, bookedAt: new Date() },
    { slotId: slot._id, studentUsername: 'bob', batchId: config._id, bookedAt: new Date() },
  ])

  const res = await removeSlot(slot._id, adminCookie)

  assert.equal(res.status, 200)
  assert.equal(res.data.success, true)
  assert.equal(res.data.removedBookings, 2)

  const list = await apiRequest(server.baseUrl, '/admin/slots', {}, adminCookie)
  assert.equal(list.data.slots.length, 0)
  assert.equal(await Booking.countDocuments({ slotId: slot._id }), 0)
})

test('removing a slot rejects a malformed id', async () => {
  const res = await removeSlot('not-an-object-id', adminCookie)
  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('removing a slot that does not exist returns 404', async () => {
  const res = await removeSlot(new mongoose.Types.ObjectId(), adminCookie)
  assert.equal(res.status, 404)
  assert.equal(res.data.error.code, 'NOT_FOUND')
})

test('a student cannot remove a slot', async () => {
  const config = await AdminConfig.create({ type: 'slot_release', data: {}, changedBy: 'admin' })
  const slot = await Slot.create({
    date: '2027-08-02',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    bookedCount: 0,
  })

  const res = await removeSlot(slot._id, studentCookie)

  assert.equal(res.status, 403)
  assert.equal(await Slot.countDocuments({ _id: slot._id }), 1, 'the slot must survive a rejected delete')
})

test('an unauthenticated request cannot remove a slot', async () => {
  const config = await AdminConfig.create({ type: 'slot_release', data: {}, changedBy: 'admin' })
  const slot = await Slot.create({
    date: '2027-08-03',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    bookedCount: 0,
  })

  const res = await removeSlot(slot._id)

  assert.equal(res.status, 401)
  assert.equal(await Slot.countDocuments({ _id: slot._id }), 1)
})

test('removing a slot also removes its rows from the BookingLog sheet', async () => {
  const { appendBookingLog } = await import('../../src/services/sheetsSyncService.js')

  const config = await AdminConfig.create({ type: 'slot_release', data: {}, changedBy: 'admin' })
  const slot = await Slot.create({
    date: '2027-09-05',
    startHour: 11,
    endHour: 12,
    batchId: config._id,
    adminUsername: TEST_ADMIN.username,
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    bookedCount: 1,
  })
  const booking = await Booking.create({
    slotId: slot._id,
    studentUsername: 'teststudent',
    batchId: config._id,
    bookedAt: new Date(),
  })
  const bookingId = booking._id.toString()
  strayBookingLogIds.push(bookingId)

  // Awaited rather than relying on the fire-and-forget append's timing, so the
  // row is definitely present before the deletion is asked to remove it.
  await appendBookingLog({
    bookingId,
    date: slot.date,
    startHour: slot.startHour,
    studentUsername: booking.studentUsername,
    bookedAt: booking.bookedAt,
    source: 'booking',
  })
  assert.ok((await readBookingLogIds()).includes(bookingId), 'the row must exist before the delete')

  const res = await removeSlot(slot._id, adminCookie)
  assert.equal(res.status, 200)

  // The cleanup is fire-and-forget, so poll rather than assert immediately.
  let ids = []
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 500))
    ids = await readBookingLogIds()
    if (!ids.includes(bookingId)) break
  }

  assert.ok(!ids.includes(bookingId), 'the mirrored row must be gone from the sheet')
})

test('two slots an hour apart in start minute coexist on one date', async () => {
  const res = await release([
    {
      date: '2027-08-12',
      hourBlocks: [
        { startHour: 10, endHour: 11, startMinute: 0, endMinute: 0 },
        { startHour: 10, endHour: 11, startMinute: 15, endMinute: 15 },
        { startHour: 10, endHour: 11, startMinute: 45, endMinute: 45 },
      ],
    },
  ])
  assert.equal(res.status, 200)
  assert.equal(res.data.slotCount, 3)

  const list = await apiRequest(server.baseUrl, '/admin/slots', {}, adminCookie)
  const onTheDay = list.data.slots.filter((s) => s.date === '2027-08-12')

  assert.deepEqual(
    onTheDay.map((s) => s.startMinute),
    [0, 15, 45],
    'the list must be ordered by whole start time, not by hour alone',
  )
  assert.deepEqual(
    onTheDay.map((s) => s.endMinute),
    [0, 15, 45],
    'a block is still exactly an hour, so it ends on the minute it started',
  )
})

test('an omitted start minute still means on the hour', async () => {
  const res = await release([{ date: '2027-08-13', hourBlocks: [{ startHour: 11, endHour: 12 }] }])
  assert.equal(res.status, 200)

  const list = await apiRequest(server.baseUrl, '/admin/slots', {}, adminCookie)
  const slot = list.data.slots.find((s) => s.date === '2027-08-13')

  assert.equal(slot.startMinute, 0)
  assert.equal(slot.endMinute, 0)
})

test('a start minute off the quarter hour is rejected', async () => {
  const res = await release([
    { date: '2027-08-14', hourBlocks: [{ startHour: 11, endHour: 12, startMinute: 20, endMinute: 20 }] },
  ])

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('a block that does not end on the minute it started is rejected', async () => {
  const res = await release([
    { date: '2027-08-15', hourBlocks: [{ startHour: 11, endHour: 12, startMinute: 15, endMinute: 30 }] },
  ])

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('the same start time twice in one day is rejected', async () => {
  const res = await release([
    {
      date: '2027-08-16',
      hourBlocks: [
        { startHour: 11, endHour: 12, startMinute: 30, endMinute: 30 },
        { startHour: 11, endHour: 12, startMinute: 30, endMinute: 30 },
      ],
    },
  ])

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('admin can remove one booking without touching the rest of the slot', async () => {
  const slot = await createSlot({ startHour: 11, endHour: 12, bookedCount: 0 })

  const mine = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(mine.status, 201)
  strayBookingLogIds.push(mine.data.booking.id)

  // Two more on the same slot, created directly so they need no credentials.
  const others = await Booking.create([
    { slotId: slot._id, studentUsername: 'other-a', batchId: slot.batchId, bookedAt: new Date(Date.now() + 1000) },
    { slotId: slot._id, studentUsername: 'other-b', batchId: slot.batchId, bookedAt: new Date(Date.now() + 2000) },
  ])
  await Slot.updateOne({ _id: slot._id }, { $inc: { bookedCount: 2 } })

  const res = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${mine.data.booking.id}`,
    { method: 'DELETE' },
    adminCookie,
  )

  assert.equal(res.status, 200, JSON.stringify(res.data))
  assert.equal(res.data.studentUsername, 'teststudent')

  // The slot survives, and so do the other two bookings.
  assert.ok(await Slot.findById(slot._id), 'the slot itself must survive')
  assert.equal(await Booking.countDocuments({ slotId: slot._id }), 2)
  assert.equal(
    await Booking.countDocuments({ _id: { $in: others.map((b) => b._id) } }),
    2,
    'the other students must keep their bookings',
  )

  // bookedCount tracks the surviving bookings, decremented in the same
  // transaction as the delete.
  assert.equal((await Slot.findById(slot._id)).bookedCount, 2)

  const audit = await AdminConfig.findOne({ type: 'booking_removal' }).sort({ changedAt: -1 })
  assert.equal(audit.data.studentUsername, 'teststudent')
  assert.equal(audit.changedBy, TEST_ADMIN.username)
  assert.ok(audit.data.bookedAt, 'the audit must record when they had booked')
})

test('a removed student can book again in the same release', async () => {
  const batchId = new mongoose.Types.ObjectId()
  const wrong = await createSlot({ batchId, startHour: 8, endHour: 9 })
  const right = await createSlot({ batchId, startHour: 11, endHour: 12 })

  const first = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: wrong._id.toString() }) },
    studentCookie,
  )
  assert.equal(first.status, 201)

  // Blocked while the wrong booking stands — one per release.
  const blocked = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: right._id.toString() }) },
    studentCookie,
  )
  assert.equal(blocked.status, 409)

  const removed = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${first.data.booking.id}`,
    { method: 'DELETE' },
    adminCookie,
  )
  assert.equal(removed.status, 200)

  // Freeing the (batchId, studentUsername) key is the point of the feature.
  const retry = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: right._id.toString() }) },
    studentCookie,
  )
  assert.equal(retry.status, 201, 'the freed student must be able to rebook in the same release')
  strayBookingLogIds.push(retry.data.booking.id)
})

test('removing a booking rejects a malformed id and an unknown one', async () => {
  const malformed = await apiRequest(server.baseUrl, '/admin/bookings/not-an-id', { method: 'DELETE' }, adminCookie)
  assert.equal(malformed.status, 400)
  assert.equal(malformed.data.error.code, 'VALIDATION_ERROR')

  const unknown = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${new mongoose.Types.ObjectId()}`,
    { method: 'DELETE' },
    adminCookie,
  )
  assert.equal(unknown.status, 404)
})

test('a different admin cannot remove another admin\'s booking', async () => {
  const slot = await createSlot({ startHour: 15, endHour: 16 })
  const booked = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(booked.status, 201)
  strayBookingLogIds.push(booked.data.booking.id)
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const res = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${booked.data.booking.id}`,
    { method: 'DELETE' },
    otherAdminCookie,
  )
  assert.equal(res.status, 403)
  assert.equal(res.data.error.code, 'FORBIDDEN')
  assert.ok(await Booking.findById(booked.data.booking.id), 'the rejected removal must not have taken effect')
})

test('a student cannot remove a booking, not even their own', async () => {
  const slot = await createSlot({ startHour: 13, endHour: 14 })
  const mine = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(mine.status, 201)
  strayBookingLogIds.push(mine.data.booking.id)

  const res = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${mine.data.booking.id}`,
    { method: 'DELETE' },
    studentCookie,
  )

  assert.equal(res.status, 403)
  assert.equal(await Booking.countDocuments({ _id: mine.data.booking.id }), 1, 'the booking must survive')
})

test('admin can free a booking\'s evaluationId without touching anything else', async () => {
  const slot = await createSlot({ startHour: 9, endHour: 10, evaluationId: 'midPoint', bookedCount: 1 })
  // Created directly, like the sibling removeBooking tests above — this
  // action doesn't need a real Sheets attendance check to exercise it.
  const booking = await Booking.create({
    slotId: slot._id,
    studentUsername: 'freed-student',
    batchId: slot.batchId,
    evaluationId: 'midPoint',
    bookedAt: new Date(),
  })
  await ScheduleLock.create({ studentUsername: 'freed-student', date: slot.date, tick: 540, bookingId: booking._id })

  const res = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${booking._id}/free-evaluation`,
    { method: 'PATCH' },
    adminCookie,
  )

  assert.equal(res.status, 200, JSON.stringify(res.data))
  assert.equal(res.data.studentUsername, 'freed-student')
  assert.equal(res.data.evaluationId, 'midPoint', 'reports the evaluation that was just cleared')

  const updated = await Booking.findById(booking._id)
  assert.equal(updated.evaluationId, null, 'the booking survives — only evaluationId is cleared')

  assert.equal((await Slot.findById(slot._id)).bookedCount, 1, 'bookedCount is untouched by this action')
  assert.equal(
    await ScheduleLock.countDocuments({ bookingId: booking._id }),
    1,
    'ScheduleLock rows survive — only removeBooking frees those',
  )

  const audit = await AdminConfig.findOne({ type: 'booking_evaluation_freed' })
  assert.equal(audit.data.studentUsername, 'freed-student')
  assert.equal(audit.data.evaluationId, 'midPoint')
  assert.equal(audit.changedBy, TEST_ADMIN.username)
})

test('freeing an evaluation rejects a malformed id, an unknown one, and a non-gated booking', async () => {
  const malformed = await apiRequest(
    server.baseUrl,
    '/admin/bookings/not-an-id/free-evaluation',
    { method: 'PATCH' },
    adminCookie,
  )
  assert.equal(malformed.status, 400)
  assert.equal(malformed.data.error.code, 'VALIDATION_ERROR')

  const unknown = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${new mongoose.Types.ObjectId()}/free-evaluation`,
    { method: 'PATCH' },
    adminCookie,
  )
  assert.equal(unknown.status, 404)

  const slot = await createSlot({ startHour: 16, endHour: 17 })
  const ungated = await Booking.create({
    slotId: slot._id,
    studentUsername: 'ungated-student',
    batchId: slot.batchId,
    bookedAt: new Date(),
  })
  const notGated = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${ungated._id}/free-evaluation`,
    { method: 'PATCH' },
    adminCookie,
  )
  assert.equal(notGated.status, 400)
  assert.equal(notGated.data.error.code, 'NOT_EVALUATION_GATED')
})

test('a different admin cannot free another admin\'s booking', async () => {
  const slot = await createSlot({ startHour: 17, endHour: 18, evaluationId: 'final' })
  const booking = await Booking.create({
    slotId: slot._id,
    studentUsername: 'someone',
    batchId: slot.batchId,
    evaluationId: 'final',
    bookedAt: new Date(),
  })
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const res = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${booking._id}/free-evaluation`,
    { method: 'PATCH' },
    otherAdminCookie,
  )
  assert.equal(res.status, 403)
  assert.equal(res.data.error.code, 'FORBIDDEN')
  assert.equal(
    (await Booking.findById(booking._id)).evaluationId,
    'final',
    'the rejected call must not have taken effect',
  )
})

test('a student cannot free an evaluation booking, not even their own', async () => {
  const slot = await createSlot({ startHour: 18, endHour: 19, evaluationId: 'midPoint' })
  const booking = await Booking.create({
    slotId: slot._id,
    studentUsername: 'teststudent',
    batchId: slot.batchId,
    evaluationId: 'midPoint',
    bookedAt: new Date(),
  })

  const res = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${booking._id}/free-evaluation`,
    { method: 'PATCH' },
    studentCookie,
  )

  assert.equal(res.status, 403)
  assert.equal((await Booking.findById(booking._id)).evaluationId, 'midPoint', 'the booking must be untouched')
})

test('a second admin is blocked from every one of admin A\'s resources, end to end', async () => {
  const release = await apiRequest(
    server.baseUrl,
    '/admin/slots/release',
    {
      method: 'POST',
      body: JSON.stringify({
        days: [{ date: '2027-10-04', hourBlocks: [{ startHour: 11, endHour: 12 }] }],
        evaluationId: 'midPoint',
      }),
    },
    adminCookie,
  )
  assert.equal(release.status, 200)
  const { batchId } = release.data

  const slot = await Slot.findOne({ batchId })
  const booked = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(booked.status, 201)
  strayBookingLogIds.push(booked.data.booking.id)

  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const slotsList = await apiRequest(server.baseUrl, '/admin/slots', {}, otherAdminCookie)
  assert.ok(
    slotsList.data.slots.every((s) => s.id !== slot._id.toString()),
    'GET /admin/slots must never surface another admin\'s slot',
  )

  const sessions = await apiRequest(server.baseUrl, '/admin/sessions', {}, otherAdminCookie)
  assert.ok(sessions.data.sessions.every((s) => s.slot.id !== slot._id.toString()))

  // Coverage is the one deliberate exception (backend.md rule 8, Phase 136):
  // it's institution-wide by design, so the second admin *does* see this
  // slot reflected in the global totals — verified separately in
  // coverage.test.js, not asserted as blocked here.

  const roster = await apiRequest(server.baseUrl, `/admin/slots/${slot._id}/roster`, {}, otherAdminCookie)
  assert.equal(roster.status, 403)

  const marks = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks`,
    {
      method: 'POST',
      body: JSON.stringify({
        evaluationId: 'midPoint',
        marks: [{ userId: 'teststudent', scores: [10, 10, 10, 10, 10] }],
      }),
    },
    otherAdminCookie,
  )
  assert.equal(marks.status, 403)

  const freeEvaluationRes = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${booked.data.booking.id}/free-evaluation`,
    { method: 'PATCH' },
    otherAdminCookie,
  )
  assert.equal(freeEvaluationRes.status, 403)

  const removeBookingRes = await apiRequest(
    server.baseUrl,
    `/admin/bookings/${booked.data.booking.id}`,
    { method: 'DELETE' },
    otherAdminCookie,
  )
  assert.equal(removeBookingRes.status, 403)

  const students = await apiRequest(server.baseUrl, '/admin/students/teststudent', {}, otherAdminCookie)
  assert.equal(students.status, 404)

  const marksRelease = await apiRequest(
    server.baseUrl,
    '/admin/students/teststudent/marks-release',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: true }) },
    otherAdminCookie,
  )
  assert.equal(marksRelease.status, 404)

  const bulkMarksRelease = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: true }) },
    otherAdminCookie,
  )
  assert.equal(bulkMarksRelease.status, 403, 'scoped by slot ownership, like the roster and marks routes')

  const toggle = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}`,
    { method: 'PATCH', body: JSON.stringify({ isOpenByAdmin: false }) },
    otherAdminCookie,
  )
  assert.equal(toggle.status, 403)

  const deleteSlotRes = await removeSlot(slot._id, otherAdminCookie)
  assert.equal(deleteSlotRes.status, 403)

  // Every rejection above must have been inert - admin A's world is untouched.
  assert.ok(await Slot.findById(slot._id), 'the slot must still exist')
  assert.equal((await Slot.findById(slot._id)).isOpenByAdmin, true)
  assert.ok(await Booking.findById(booked.data.booking.id), 'the booking must still exist')
})
