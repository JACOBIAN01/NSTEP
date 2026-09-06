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
