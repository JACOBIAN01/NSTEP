import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bookingHintFor } from '../src/lib/bookingHint.js'

const groupsOf = (...statuses) => [{ date: '2999-01-01', slots: statuses.map((status) => ({ status })) }]

test('a student with no clashing booking gets the general guidance', () => {
  assert.match(bookingHintFor(groupsOf('open', 'full')), /Choose any open one-hour slot/)
  assert.match(bookingHintFor([]), /Choose any open one-hour slot/)
})

test('holding a booking says nothing about other releases when nothing clashes', () => {
  assert.match(bookingHintFor(groupsOf('bookedByMe', 'open')), /Choose any open one-hour slot/)
})

test('a clash alongside an open slot says that slot can still be booked', () => {
  const hint = bookingHintFor(groupsOf('bookedByMe', 'blockedByOtherBooking', 'open'))

  assert.match(hint, /marked Unavailable clash/)
  assert.match(hint, /still book any slot marked Open/)
})

test('a clash with nothing open does not offer a slot', () => {
  const hint = bookingHintFor(groupsOf('blockedByOtherBooking', 'full'))

  assert.match(hint, /marked Unavailable clash/)
  assert.doesNotMatch(hint, /still book/)
})

test('slots on every date count', () => {
  const groups = [...groupsOf('blockedByOtherBooking'), { date: '2999-01-02', slots: [{ status: 'open' }] }]

  assert.match(bookingHintFor(groups), /still book/)
})
