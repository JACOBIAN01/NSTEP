import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { connectTestDb, disconnectTestDb } from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')

before(async () => {
  await connectTestDb()
})

beforeEach(async () => {
  await Slot.deleteMany({})
})

after(async () => {
  await Slot.deleteMany({})
  await disconnectTestDb()
})

function slot(overrides) {
  return {
    date: '2999-09-13',
    startHour: 10,
    endHour: 11,
    batchId: new mongoose.Types.ObjectId(),
    adminUsername: 'testadmin',
    adminName: 'Test Admin',
    isOpenByAdmin: true,
    ...overrides,
  }
}

test('a slot written without a start minute reads as on the hour', async () => {
  const created = await Slot.create(slot({}))

  assert.equal(created.startMinute, 0)
  assert.equal(created.endMinute, 0)
})

test('two slots on one date may differ only by start minute', async () => {
  await Slot.create(slot({ startMinute: 0, endMinute: 0 }))
  await Slot.create(slot({ startMinute: 15, endMinute: 15 }))
  await Slot.create(slot({ startMinute: 45, endMinute: 45 }))

  assert.equal(await Slot.countDocuments({ date: '2999-09-13', startHour: 10 }), 3)
})

test('the same start time twice on one date is still rejected', async () => {
  await Slot.create(slot({ startMinute: 30, endMinute: 30 }))

  await assert.rejects(() => Slot.create(slot({ startMinute: 30, endMinute: 30 })), /duplicate key/i)
})

test('a start minute off the quarter hour is rejected by the schema', async () => {
  await assert.rejects(
    () => Slot.create(slot({ startMinute: 20 })),
    (err) => err.name === 'ValidationError' && 'startMinute' in err.errors,
  )
})

test('the unique index is scoped by admin, not the superseded three-field one', async () => {
  await Slot.create(slot({}))
  const names = (await Slot.collection.indexes()).map((i) => i.name)

  assert.ok(names.includes('adminUsername_1_date_1_startHour_1_startMinute_1'))
  assert.ok(
    !names.includes('date_1_startHour_1_startMinute_1'),
    'the superseded index would reject a second admin releasing the same date and time',
  )
})
