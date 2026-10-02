import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb, disableSheetsWrites, createSlot as createSlotWith } from '../helpers.js'

disableSheetsWrites()

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { listOpenSlots } = await import('../../src/services/slotService.js')

before(connectTestDb)

async function clean() {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
}

beforeEach(clean)

after(async () => {
  await clean()
  await disconnectTestDb()
})

function statusesFor(days) {
  return days.flatMap((day) => day.slots.map((slot) => [slot.id.toString(), slot.status]))
}

test('a slot whose start has passed lists as closed, even when open and not full', async () => {
  const past = await createSlotWith(Slot, { date: '2020-01-01' })
  const future = await createSlotWith(Slot, { date: '2999-01-01' })

  const statuses = new Map(statusesFor(await listOpenSlots('alice')))

  assert.equal(statuses.get(past._id.toString()), 'closed')
  assert.equal(statuses.get(future._id.toString()), 'open')
})

test("a student's own booking on a past slot still lists as bookedByMe", async () => {
  const past = await createSlotWith(Slot, { date: '2020-01-01', bookedCount: 1 })
  await Booking.create({ slotId: past._id, studentUsername: 'alice', batchId: past.batchId, bookedAt: new Date() })

  const statuses = new Map(statusesFor(await listOpenSlots('alice')))

  assert.equal(statuses.get(past._id.toString()), 'bookedByMe')
})
