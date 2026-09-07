import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  startTestServer,
  apiRequest,
  disconnectTestDb,
  TEST_ADMIN,
  signAdminCookie,
  createSlot as createSlotWith,
  deleteBookingLogRowsByBookingId,
} from '../helpers.js'

const { AdminSettings } = await import('../../src/models/AdminSettings.js')
const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')

let server
let adminCookie
let studentCookie

function createSlot(overrides = {}) {
  return createSlotWith(Slot, overrides)
}

const strayBookingLogIds = []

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
  await AdminSettings.deleteMany({})
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
})

after(async () => {
  // Let any in-flight fire-and-forget BookingLog appends land before cleaning them up.
  await new Promise((resolve) => setTimeout(resolve, 2000))
  try {
    await deleteBookingLogRowsByBookingId(strayBookingLogIds)
  } catch (err) {
    console.error('BookingLog cleanup failed (leftover test rows may remain):', err.message)
  }

  await AdminSettings.deleteMany({})
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await server.close()
  await disconnectTestDb()
})

function getLink(cookie) {
  return apiRequest(server.baseUrl, '/admin/settings/meet-link', {}, cookie)
}

function putLink(url, cookie) {
  return apiRequest(
    server.baseUrl,
    '/admin/settings/meet-link',
    { method: 'PUT', body: JSON.stringify({ url }) },
    cookie,
  )
}

test('an admin starts with no link, sets one, and reads it back', async () => {
  const before = await getLink(adminCookie)
  assert.equal(before.status, 200)
  assert.equal(before.data.meetLink, '')

  const put = await putLink('https://meet.google.com/abc-defg-hij', adminCookie)
  assert.equal(put.status, 200)
  assert.equal(put.data.meetLink, 'https://meet.google.com/abc-defg-hij')

  const after = await getLink(adminCookie)
  assert.equal(after.data.meetLink, 'https://meet.google.com/abc-defg-hij')
})

test('an invalid url is rejected and does not overwrite the existing link', async () => {
  await putLink('https://meet.google.com/abc-defg-hij', adminCookie)

  const invalid = await putLink('not a link', adminCookie)
  assert.equal(invalid.status, 400)
  assert.equal(invalid.data.error.code, 'VALIDATION_ERROR')

  const unchanged = await getLink(adminCookie)
  assert.equal(unchanged.data.meetLink, 'https://meet.google.com/abc-defg-hij')
})

test('an empty url clears the link', async () => {
  await putLink('https://meet.google.com/abc-defg-hij', adminCookie)
  const cleared = await putLink('', adminCookie)

  assert.equal(cleared.status, 200)
  assert.equal(cleared.data.meetLink, '')
})

test('each admin has their own link', async () => {
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  await putLink('https://meet.google.com/aaa-aaaa-aaa', adminCookie)
  await putLink('https://meet.google.com/bbb-bbbb-bbb', otherAdminCookie)

  assert.equal((await getLink(adminCookie)).data.meetLink, 'https://meet.google.com/aaa-aaaa-aaa')
  assert.equal((await getLink(otherAdminCookie)).data.meetLink, 'https://meet.google.com/bbb-bbbb-bbb')
})

test('a student cannot read or write the meet link setting', async () => {
  const get = await getLink(studentCookie)
  assert.equal(get.status, 403)

  const put = await putLink('https://meet.google.com/abc-defg-hij', studentCookie)
  assert.equal(put.status, 403)
})

test('an unauthenticated caller cannot read or write the meet link setting', async () => {
  const get = await getLink()
  assert.equal(get.status, 401)

  const put = await putLink('https://meet.google.com/abc-defg-hij')
  assert.equal(put.status, 401)
})

test('a booking carries its own admin\'s meet link, or null if none is set', async () => {
  const slot = await createSlot({ startHour: 8, endHour: 9 })
  const book = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slot._id.toString() }) },
    studentCookie,
  )
  assert.equal(book.status, 201)
  strayBookingLogIds.push(book.data.booking.id)

  const before = await apiRequest(server.baseUrl, '/bookings/me', {}, studentCookie)
  assert.equal(before.data.bookings[0].slot.meetLink, null, 'no link has been set yet')

  await putLink('https://meet.google.com/abc-defg-hij', adminCookie)

  const after = await apiRequest(server.baseUrl, '/bookings/me', {}, studentCookie)
  assert.equal(after.data.bookings[0].slot.meetLink, 'https://meet.google.com/abc-defg-hij')
})

test('bookings under two different admins each carry their own admin\'s link', async () => {
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')
  await putLink('https://meet.google.com/aaa-aaaa-aaa', adminCookie)
  await putLink('https://meet.google.com/bbb-bbbb-bbb', otherAdminCookie)

  const slotA = await createSlot({ adminUsername: TEST_ADMIN.username, startHour: 8, startMinute: 0 })
  const slotB = await createSlot({ adminUsername: 'otheradmin', startHour: 9, startMinute: 0 })

  const bookA = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slotA._id.toString() }) },
    studentCookie,
  )
  strayBookingLogIds.push(bookA.data.booking.id)
  const bookB = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: slotB._id.toString() }) },
    studentCookie,
  )
  strayBookingLogIds.push(bookB.data.booking.id)

  const mine = await apiRequest(server.baseUrl, '/bookings/me', {}, studentCookie)
  const links = new Set(mine.data.bookings.map((b) => b.slot.meetLink))
  assert.deepEqual(links, new Set(['https://meet.google.com/aaa-aaaa-aaa', 'https://meet.google.com/bbb-bbbb-bbb']))
})
