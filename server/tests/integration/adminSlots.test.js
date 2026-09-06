import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { startTestServer, apiRequest, disconnectTestDb } from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')

let server
let adminCookie

before(async () => {
  server = await startTestServer()

  const login = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
  })
  adminCookie = login.cookie
})

beforeEach(async () => {
  await Slot.deleteMany({})
  await AdminConfig.deleteMany({})
})

after(async () => {
  await Slot.deleteMany({})
  await AdminConfig.deleteMany({})
  await server.close()
  await disconnectTestDb()
})

test('admin can set and read back the slot-hour template', async () => {
  const put = await apiRequest(
    server.baseUrl,
    '/admin/slot-template',
    { method: 'PUT', body: JSON.stringify({ hourBlocks: [{ startHour: 10, endHour: 11 }] }) },
    adminCookie,
  )
  assert.equal(put.status, 200)
  assert.deepEqual(put.data.hourBlocks, [{ startHour: 10, endHour: 11 }])

  const get = await apiRequest(server.baseUrl, '/admin/slot-template', {}, adminCookie)
  assert.equal(get.status, 200)
  assert.deepEqual(get.data.hourBlocks, [{ startHour: 10, endHour: 11 }])
})

test('admin can release weekends and see the resulting slots', async () => {
  await apiRequest(
    server.baseUrl,
    '/admin/slot-template',
    { method: 'PUT', body: JSON.stringify({ hourBlocks: [{ startHour: 10, endHour: 11 }] }) },
    adminCookie,
  )

  const release = await apiRequest(
    server.baseUrl,
    '/admin/slots/release',
    { method: 'POST', body: JSON.stringify({ count: 1 }) },
    adminCookie,
  )
  assert.equal(release.status, 200)
  assert.equal(release.data.weekNumbers.length, 1)

  const list = await apiRequest(server.baseUrl, '/admin/slots', {}, adminCookie)
  assert.equal(list.status, 200)
  assert.equal(list.data.slots.length, 2, 'one slot per weekend day (Sat + Sun)')
  assert.ok(list.data.slots.every((s) => s.isOpenByAdmin))
})

test('admin can toggle a slot closed and back open', async () => {
  const slot = await Slot.create({
    date: '2025-09-13',
    startHour: 10,
    endHour: 11,
    weekNumber: 1,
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
  const slot = await Slot.create({
    date: '2025-09-13',
    startHour: 10,
    endHour: 11,
    weekNumber: 1,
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
  const slot = await Slot.create({
    date: '2025-09-13',
    startHour: 10,
    endHour: 11,
    weekNumber: 1,
    isOpenByAdmin: true,
    bookedCount: 0,
  })

  const list = await apiRequest(server.baseUrl, '/admin/slots', {}, adminCookie)
  assert.equal(list.status, 200)
  const listed = list.data.slots.find((s) => s.id === slot._id.toString())
  assert.ok(listed, 'the created slot should appear, addressable by "id"')
  assert.deepEqual(Object.keys(listed).sort(), ['bookedCount', 'date', 'endHour', 'id', 'isOpenByAdmin', 'startHour'])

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
    ['bookedCount', 'date', 'endHour', 'id', 'isOpenByAdmin', 'startHour'],
  )
})
