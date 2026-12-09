import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatOccupancy,
  MINUTES_PER_STUDENT,
  SLOT_CAPACITY,
  seatsLeftLabel,
  START_TIME_OPTIONS,
} from '../src/lib/format.js'

test('occupancy reads against the slot capacity', () => {
  assert.equal(formatOccupancy(0), `0/${SLOT_CAPACITY}`)
  assert.equal(formatOccupancy(SLOT_CAPACITY), `${SLOT_CAPACITY}/${SLOT_CAPACITY}`)
})

test('a slot filled under a higher cap reads as full, not over capacity', () => {
  const count = SLOT_CAPACITY + 1

  assert.equal(formatOccupancy(count), `${count}/${count}`)
})

test('the seats of a slot divide its hour exactly', () => {
  assert.equal(MINUTES_PER_STUDENT * SLOT_CAPACITY, 60)
})

test('seats left reads against the promised total', () => {
  assert.equal(seatsLeftLabel({ left: 212, total: 295 }), '212 of 295 seats left')
  assert.equal(seatsLeftLabel({ left: 0, total: 295 }), 'No seats left of 295')
})

test('no promised total means no seats label', () => {
  assert.equal(seatsLeftLabel(null), null)
})

test('admins can release slots starting from 8 AM to 7 PM, on the quarter hour', () => {
  assert.equal(START_TIME_OPTIONS[0].label, '8:00 AM')
  assert.equal(START_TIME_OPTIONS.at(-1).label, '7:00 PM')
  assert.equal(START_TIME_OPTIONS[1].label, '8:15 AM')
})
