import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb, createSlot as createSlotWith } from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { EvaluationSetting } = await import('../../src/models/EvaluationSetting.js')
const { getSeatTotals, setSeatTotal, seatsLeft, seatsLeftFor } =
  await import('../../src/services/seatTotalService.js')

async function clean() {
  await Slot.deleteMany({})
  await EvaluationSetting.deleteMany({})
}

before(async () => {
  await connectTestDb()
  await EvaluationSetting.syncIndexes()
})
beforeEach(clean)
after(async () => {
  await clean()
  await disconnectTestDb()
})

test('no total set means nothing to show students', async () => {
  assert.equal(await seatsLeftFor('final'), null)
})

test('seats left counts every booked seat for that evaluation only', async () => {
  await setSeatTotal('final', 295, 'admin_a')
  await createSlotWith(Slot, { evaluationId: 'final', bookedCount: 3 })
  await createSlotWith(Slot, {
    evaluationId: 'final',
    bookedCount: 4,
    startHour: 12,
    endHour: 13,
    adminUsername: 'other',
  })
  await createSlotWith(Slot, {
    evaluationId: 'midPoint',
    bookedCount: 4,
    startHour: 14,
    endHour: 15,
  })

  assert.deepEqual(await seatsLeftFor('final'), {
    evaluationId: 'final',
    label: 'Final Review Presentation',
    total: 295,
    booked: 7,
    left: 288,
  })
})

test('seats left never goes below zero', () => {
  assert.equal(seatsLeft(10, 12), 0)
  assert.equal(seatsLeft(10, 3), 7)
})

test('saving a total again overwrites it and records who set it', async () => {
  await setSeatTotal('final', 295, 'admin_a')
  await setSeatTotal('final', 300, 'admin_b')

  assert.deepEqual(await getSeatTotals(), { final: 300 })
  const [setting] = await EvaluationSetting.find().lean()
  assert.equal(setting.updatedBy, 'admin_b')
})

test('a total must be a whole number in range for a known evaluation', async () => {
  for (const [evaluationId, totalSeats] of [
    ['final', 0],
    ['final', 1.5],
    ['final', '295'],
    ['final', 10001],
    ['unknown', 295],
    [undefined, 295],
  ]) {
    await assert.rejects(() => setSeatTotal(evaluationId, totalSeats, 'admin_a'), {
      code: 'VALIDATION_ERROR',
    })
  }
  assert.deepEqual(await getSeatTotals(), {})
})
