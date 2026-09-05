import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  startTestServer,
  apiRequest,
  createSlot as createSlotWith,
  disconnectTestDb,
  deleteBookingLogRowsByBookingId,
} from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')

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
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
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

  const adminView = await apiRequest(server.baseUrl, '/admin/bookings', {}, adminCookie)
  assert.equal(adminView.status, 200)
  assert.equal(adminView.data.bookings.length, 1)
  assert.equal(adminView.data.bookings[0].studentUsername, 'teststudent')
})

test('booking a full slot returns 409 FULL', async () => {
  const slot = await createSlot({ bookedCount: 5 })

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
