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
} from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')
const { Booking } = await import('../../src/models/Booking.js')

let server
let adminCookie
let studentCookie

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
  await server.close()
  await disconnectTestDb()
})

function release(days) {
  return apiRequest(
    server.baseUrl,
    '/admin/slots/release',
    { method: 'POST', body: JSON.stringify({ days }) },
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
    { date: '2027-04-01', hourBlocks: [{ startHour: 9, endHour: 10 }] },
    {
      date: '2027-04-02',
      hourBlocks: [
        { startHour: 9, endHour: 10 },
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
    ['2027-04-01 9', '2027-04-02 9', '2027-04-02 14'],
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

test('release rejects a range longer than the safety cap', async () => {
  const days = Array.from({ length: 91 }, (_, i) => {
    const date = new Date(Date.UTC(2028, 0, 1 + i)).toISOString().slice(0, 10)
    return { date, hourBlocks: [{ startHour: 10, endHour: 11 }] }
  })

  const res = await release(days)
  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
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
    date: '2025-09-13',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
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

test('toggling a slot rejects a non-boolean isOpenByAdmin', async () => {
  const config = await AdminConfig.create({ type: 'slot_release', data: {}, changedBy: 'admin' })
  const slot = await Slot.create({
    date: '2025-09-13',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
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
    date: '2025-09-13',
    startHour: 10,
    endHour: 11,
    batchId: config._id,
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
    'id',
    'isOpenByAdmin',
    'startHour',
    'startMinute',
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
    ['bookedCount', 'date', 'endHour', 'endMinute', 'id', 'isOpenByAdmin', 'startHour', 'startMinute'],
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
  const res = await release([{ date: '2027-08-13', hourBlocks: [{ startHour: 9, endHour: 10 }] }])
  assert.equal(res.status, 200)

  const list = await apiRequest(server.baseUrl, '/admin/slots', {}, adminCookie)
  const slot = list.data.slots.find((s) => s.date === '2027-08-13')

  assert.equal(slot.startMinute, 0)
  assert.equal(slot.endMinute, 0)
})

test('a start minute off the quarter hour is rejected', async () => {
  const res = await release([
    { date: '2027-08-14', hourBlocks: [{ startHour: 9, endHour: 10, startMinute: 20, endMinute: 20 }] },
  ])

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('a block that does not end on the minute it started is rejected', async () => {
  const res = await release([
    { date: '2027-08-15', hourBlocks: [{ startHour: 9, endHour: 10, startMinute: 15, endMinute: 30 }] },
  ])

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('the same start time twice in one day is rejected', async () => {
  const res = await release([
    {
      date: '2027-08-16',
      hourBlocks: [
        { startHour: 9, endHour: 10, startMinute: 30, endMinute: 30 },
        { startHour: 9, endHour: 10, startMinute: 30, endMinute: 30 },
      ],
    },
  ])

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})
