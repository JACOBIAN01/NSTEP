import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import {
  startTestServer,
  apiRequest,
  createSlot as createSlotWith,
  disconnectTestDb,
  deleteBookingLogRowsByBookingId,
  TEST_ADMIN,
} from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { SLOT_CAPACITY } = await import('../../src/services/vivaSchedule.js')

let server
let adminCookie
let studentCookie

// These tests log in for real, so bookSlot()'s fire-and-forget append also
// fires for real against the live BookingLog tab — tracked here so `after`
// can remove exactly those rows and leave the rest of the sheet untouched.
const createdBookingIds = []

before(async () => {
  server = await startTestServer()

  const adminLogin = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })
  adminCookie = adminLogin.cookie

  const studentLogin = await apiRequest(server.baseUrl, '/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'teststudent', password: 'Test@1234' }),
  })
  studentCookie = studentLogin.cookie
})

beforeEach(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await SyncFailure.deleteMany({})
  await ScheduleLock.deleteMany({})
})

after(async () => {
  // Let any in-flight fire-and-forget BookingLog appends land before cleaning them up.
  await new Promise((resolve) => setTimeout(resolve, 2000))
  try {
    await deleteBookingLogRowsByBookingId(createdBookingIds)
  } catch (err) {
    console.error('BookingLog cleanup failed (leftover test rows may remain):', err.message)
  }

  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await SyncFailure.deleteMany({})
  await ScheduleLock.deleteMany({})
  await server.close()
  await disconnectTestDb()
})

function createSlot(overrides = {}) {
  return createSlotWith(Slot, overrides)
}

test('a student sees an open slot and can book it end-to-end', async () => {
  const slot = await createSlot()

  const list = await apiRequest(server.baseUrl, '/slots', {}, studentCookie)
  assert.equal(list.status, 200)
  assert.equal(list.data.slots[0].slots[0].bookedCount, 0)
  assert.equal(
    list.data.slots[0].slots[0].adminName,
    'Test Admin',
    'a student needs to see whose session each open slot belongs to',
  )

  const book = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(book.status, 201)
  assert.equal(book.data.success, true)
  createdBookingIds.push(book.data.booking.id)

  const mine = await apiRequest(server.baseUrl, '/bookings/me', {}, studentCookie)
  assert.equal(mine.status, 200)
  assert.equal(mine.data.bookings.length, 1)
  assert.equal(mine.data.bookings[0].slot.id, slot._id.toString())
  assert.equal(mine.data.bookings[0].slot.adminName, 'Test Admin')

  // The client counts down against these, so the response has to carry both a
  // window as instants and the server's own clock to measure them from.
  const { viva } = mine.data.bookings[0]
  assert.equal(viva.position, 0)
  assert.equal(viva.startLabel, '10:00 AM')
  assert.equal(viva.startsAt, '2999-09-13T04:30:00.000Z', '10:00 IST is 04:30 UTC')
  assert.equal(viva.endsAt, '2999-09-13T04:42:00.000Z')
  assert.ok(
    Math.abs(Date.now() - Date.parse(mine.data.now)) < 60_000,
    'the response must carry the server clock so the client can correct its own',
  )

  const adminView = await apiRequest(server.baseUrl, '/admin/sessions', {}, adminCookie)
  assert.equal(adminView.status, 200)
  assert.equal(adminView.data.sessions.length, 1)
  assert.equal(adminView.data.sessions[0].studentCount, 1)
  assert.equal(adminView.data.sessions[0].students[0].userId, 'teststudent')
})

test('booking a full slot returns 409 FULL', async () => {
  const slot = await createSlot({ bookedCount: SLOT_CAPACITY })

  const res = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(res.status, 409)
  assert.equal(res.data.error.code, 'FULL')
})

test('booking a slot the admin has not opened returns 400 NOT_OPEN', async () => {
  const slot = await createSlot({ isOpenByAdmin: false })

  const res = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'NOT_OPEN')

  const list = await apiRequest(server.baseUrl, '/slots', {}, studentCookie)
  assert.equal(list.data.slots.length, 0, 'a closed slot must never appear in the student-facing list')
})

test('booking the same slot twice returns 409 ALREADY_BOOKED', async () => {
  const slot = await createSlot()

  const first = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(first.status, 201)
  createdBookingIds.push(first.data.booking.id)

  const second = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(second.status, 409)
  assert.equal(second.data.error.code, 'ALREADY_BOOKED')
})

test('booking a different slot in the same batch returns 409, but a different batch still succeeds', async () => {
  const batchId = new mongoose.Types.ObjectId()
  const slotOne = await createSlot({ batchId, startHour: 10, endHour: 11 })
  const slotTwo = await createSlot({ batchId, startHour: 14, endHour: 15 })
  const slotInAnotherBatch = await createSlot({ startHour: 16, endHour: 17 })

  const first = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slotOne._id.toString() }) },
    studentCookie,
  )
  assert.equal(first.status, 201)
  createdBookingIds.push(first.data.booking.id)

  const sameBatch = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slotTwo._id.toString() }) },
    studentCookie,
  )
  assert.equal(sameBatch.status, 409)
  assert.equal(sameBatch.data.error.code, 'ALREADY_BOOKED')

  const otherBatch = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slotInAnotherBatch._id.toString() }) },
    studentCookie,
  )
  assert.equal(otherBatch.status, 201, 'a booking in a different batch must still succeed')
  createdBookingIds.push(otherBatch.data.booking.id)
})

test('GET /slots reflects bookedByMe and blockedByOtherBooking after a booking', async () => {
  const batchId = new mongoose.Types.ObjectId()
  const slotOne = await createSlot({ batchId, startHour: 10, endHour: 11 })
  const slotTwo = await createSlot({ batchId, startHour: 14, endHour: 15 })

  const book = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slotOne._id.toString() }) },
    studentCookie,
  )
  assert.equal(book.status, 201)
  createdBookingIds.push(book.data.booking.id)

  const list = await apiRequest(server.baseUrl, '/slots', {}, studentCookie)
  const seen = list.data.slots.flatMap((group) => group.slots)

  assert.equal(seen.find((s) => s.id === slotOne._id.toString()).status, 'bookedByMe')
  assert.equal(seen.find((s) => s.id === slotTwo._id.toString()).status, 'blockedByOtherBooking')
})

test('an overlapping slot under a different admin is blocked, a non-overlapping one is not', async () => {
  const mine = await createSlot({ adminUsername: TEST_ADMIN.username, startHour: 10, startMinute: 0 })
  // Shares the 10:30 and 10:45 ticks with `mine` — a real conflict a
  // batch-scoped check alone would miss, since these are different admins.
  const overlapping = await createSlot({ adminUsername: 'otheradmin', startHour: 10, startMinute: 30 })
  const clear = await createSlot({ adminUsername: 'otheradmin', startHour: 11, startMinute: 0 })

  const book = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: mine._id.toString() }) },
    studentCookie,
  )
  assert.equal(book.status, 201)
  createdBookingIds.push(book.data.booking.id)

  const clash = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: overlapping._id.toString() }) },
    studentCookie,
  )
  assert.equal(clash.status, 409)
  assert.equal(clash.data.error.code, 'SCHEDULE_CONFLICT')

  const list = await apiRequest(server.baseUrl, '/slots', {}, studentCookie)
  const seen = list.data.slots.flatMap((group) => group.slots)
  assert.equal(
    seen.find((s) => s.id === overlapping._id.toString()).status,
    'blockedByOtherBooking',
    'the overlap must show before the student even tries to book it',
  )
  assert.equal(
    seen.find((s) => s.id === clear._id.toString()).status,
    'open',
    "a slot right after mine, under a different admin, doesn't overlap and stays bookable",
  )

  const free = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: clear._id.toString() }) },
    studentCookie,
  )
  assert.equal(free.status, 201, 'a non-overlapping booking under a different admin must still succeed')
  createdBookingIds.push(free.data.booking.id)
})

test('booking without a slotId returns 400 VALIDATION_ERROR', async () => {
  const res = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({}) },
    studentCookie,
  )
  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})
