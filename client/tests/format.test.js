import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatOccupancy, MINUTES_PER_STUDENT, SLOT_CAPACITY } from '../src/lib/format.js'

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
