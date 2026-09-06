import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  vivaWindowFor,
  assignVivaWindows,
  MINUTES_PER_STUDENT,
  SLOT_CAPACITY,
} from '../../src/services/vivaSchedule.js'

test('an hour divided by the slot capacity gives each student twelve minutes', () => {
  assert.equal(SLOT_CAPACITY, 5)
  assert.equal(MINUTES_PER_STUDENT, 12)
})

test('positions map to sequential twelve-minute windows', () => {
  const labels = Array.from({ length: 5 }, (_, i) => vivaWindowFor(10, i).startLabel)

  assert.deepEqual(labels, ['10:00 AM', '10:12 AM', '10:24 AM', '10:36 AM', '10:48 AM'])
})

test('the last student in a slot finishes exactly when the slot ends', () => {
  const last = vivaWindowFor(10, SLOT_CAPACITY - 1)

  assert.equal(last.endLabel, '11:00 AM')
  assert.equal(last.endMinutes, 11 * 60)
})

test('formats midnight and noon as 12, not 0', () => {
  assert.equal(vivaWindowFor(0, 0).startLabel, '12:00 AM')
  assert.equal(vivaWindowFor(12, 0).startLabel, '12:00 PM')
})

test('orders students by when they booked, not by the order given', () => {
  const bookings = [
    { _id: 'third', bookedAt: '2027-01-01T10:00:03Z' },
    { _id: 'first', bookedAt: '2027-01-01T10:00:01Z' },
    { _id: 'second', bookedAt: '2027-01-01T10:00:02Z' },
  ]

  const assigned = assignVivaWindows(14, bookings)

  assert.deepEqual(
    assigned.map((a) => a.booking._id),
    ['first', 'second', 'third'],
  )
  assert.equal(assigned[0].viva.startLabel, '2:00 PM')
  assert.equal(assigned[2].viva.startLabel, '2:24 PM')
})

test('breaks a bookedAt tie deterministically so ordering is stable across calls', () => {
  const sameInstant = '2027-01-01T10:00:00Z'
  const bookings = [
    { _id: 'zz', bookedAt: sameInstant },
    { _id: 'aa', bookedAt: sameInstant },
  ]

  const first = assignVivaWindows(9, bookings).map((a) => a.booking._id)
  const second = assignVivaWindows(9, [...bookings].reverse()).map((a) => a.booking._id)

  assert.deepEqual(first, ['aa', 'zz'])
  assert.deepEqual(second, first, 'the same roster must always produce the same order')
})

test('does not mutate the array it is given', () => {
  const bookings = [
    { _id: 'b', bookedAt: '2027-01-01T10:00:02Z' },
    { _id: 'a', bookedAt: '2027-01-01T10:00:01Z' },
  ]

  assignVivaWindows(10, bookings)

  assert.deepEqual(
    bookings.map((b) => b._id),
    ['b', 'a'],
  )
})
