import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { connectTestDb, disconnectTestDb } from '../helpers.js'

const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')

before(connectTestDb)

beforeEach(async () => {
  await ScheduleLock.deleteMany({})
})

after(async () => {
  await ScheduleLock.deleteMany({})
  await disconnectTestDb()
})

function lock(overrides) {
  return {
    studentUsername: 'alice',
    date: '2999-09-13',
    tick: 600,
    bookingId: new mongoose.Types.ObjectId(),
    ...overrides,
  }
}

test('the same student, date and tick can only be claimed once', async () => {
  await ScheduleLock.create(lock({}))

  await assert.rejects(() => ScheduleLock.create(lock({})), /duplicate key/i)
})

test('a different student, date, or tick is not a conflict', async () => {
  await ScheduleLock.create(lock({}))
  await ScheduleLock.create(lock({ studentUsername: 'bob' }))
  await ScheduleLock.create(lock({ date: '2025-09-14' }))
  await ScheduleLock.create(lock({ tick: 615 }))

  assert.equal(await ScheduleLock.countDocuments({}), 4)
})

test('every tick a booking claimed is removed in one deleteMany by bookingId', async () => {
  const bookingId = new mongoose.Types.ObjectId()
  await ScheduleLock.create([
    lock({ tick: 600, bookingId }),
    lock({ tick: 615, bookingId }),
    lock({ tick: 630, bookingId }),
    lock({ tick: 645, bookingId }),
  ])
  await ScheduleLock.create(lock({ studentUsername: 'bob', tick: 600 }))

  await ScheduleLock.deleteMany({ bookingId })

  assert.equal(await ScheduleLock.countDocuments({}), 1, 'only the other booking\'s row should remain')
})
