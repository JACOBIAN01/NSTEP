import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb, createSlot as createSlotWith } from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { getGlobalCoverage, getGlobalDailyCoverage } = await import('../../src/services/coverageService.js')
const { SLOT_CAPACITY } = await import('../../src/services/vivaSchedule.js')

const DATE = '2999-10-01'

before(connectTestDb)

beforeEach(async () => {
  await Slot.deleteMany({})
})

after(async () => {
  await Slot.deleteMany({})
  await disconnectTestDb()
})

// Written with an update because the schema refuses to create such a slot now;
// only a slot filled under an earlier, higher cap can be in this state.
async function createOverCapacitySlot() {
  const slot = await createSlotWith(Slot, { date: DATE, startHour: 10, endHour: 11 })
  await Slot.updateOne({ _id: slot._id }, { $set: { bookedCount: SLOT_CAPACITY + 1 } })
}

test('daily coverage never reports negative free seats for an over-capacity slot', async () => {
  await createOverCapacitySlot()
  await createSlotWith(Slot, { date: DATE, startHour: 12, endHour: 13 })

  const [day] = await getGlobalDailyCoverage()

  assert.equal(day.seatCount, SLOT_CAPACITY + 1 + SLOT_CAPACITY)
  assert.equal(day.bookedCount, SLOT_CAPACITY + 1)
  assert.equal(day.seatsFree, SLOT_CAPACITY, 'only the ordinary slot has free seats')
})

test('overall and per-admin coverage count an over-capacity slot\'s real seats', async () => {
  await createOverCapacitySlot()

  const coverage = await getGlobalCoverage()

  assert.equal(coverage.seatCount, SLOT_CAPACITY + 1)
  assert.equal(coverage.byAdmin[0].seatCount, SLOT_CAPACITY + 1)
  assert.equal(coverage.byAdmin[0].seatsFree, 0)
})
