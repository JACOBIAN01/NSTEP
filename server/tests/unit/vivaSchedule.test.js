import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  vivaWindowFor,
  assignVivaWindows,
  slotStartMinutes,
  slotEndMinutes,
  ticksForSlot,
  instantFor,
  IST_OFFSET_MINUTES,
  MINUTES_PER_STUDENT,
  SLOT_CAPACITY,
  SLOT_MINUTES,
  seatsFor,
} from '../../src/services/vivaSchedule.js'

test('an hour divided by the slot capacity gives each student fifteen minutes', () => {
  assert.equal(SLOT_CAPACITY, 4)
  assert.equal(MINUTES_PER_STUDENT, 15)
})

test('positions map to sequential fifteen-minute windows', () => {
  const labels = Array.from({ length: SLOT_CAPACITY }, (_, i) => vivaWindowFor(10 * 60, i).startLabel)

  assert.deepEqual(labels, ['10:00 AM', '10:15 AM', '10:30 AM', '10:45 AM'])
})

test('the last student in a slot finishes exactly when the slot ends', () => {
  const last = vivaWindowFor(10 * 60, SLOT_CAPACITY - 1)

  assert.equal(last.endLabel, '11:00 AM')
  assert.equal(last.endMinutes, 11 * 60)
})

test('formats midnight and noon as 12, not 0', () => {
  assert.equal(vivaWindowFor(0, 0).startLabel, '12:00 AM')
  assert.equal(vivaWindowFor(12 * 60, 0).startLabel, '12:00 PM')
})

test('orders students by when they booked, not by the order given', () => {
  const bookings = [
    { _id: 'third', bookedAt: '2027-01-01T10:00:03Z' },
    { _id: 'first', bookedAt: '2027-01-01T10:00:01Z' },
    { _id: 'second', bookedAt: '2027-01-01T10:00:02Z' },
  ]

  const assigned = assignVivaWindows(14 * 60, bookings)

  assert.deepEqual(
    assigned.map((a) => a.booking._id),
    ['first', 'second', 'third'],
  )
  assert.equal(assigned[0].viva.startLabel, '2:00 PM')
  assert.equal(assigned[2].viva.startLabel, '2:30 PM')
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

test('IST is a fixed UTC+5:30, expressed as minutes', () => {
  assert.equal(IST_OFFSET_MINUTES, 5 * 60 + 30)
})

test('a wall-clock minute becomes the matching UTC instant', () => {
  // 10:00 IST on 6 Sep 2026 is 04:30 UTC the same day.
  assert.equal(instantFor('2026-09-06', 10 * 60).toISOString(), '2026-09-06T04:30:00.000Z')
})

test('an early-morning window lands on the previous UTC day', () => {
  // Anything before 05:30 IST falls on the previous UTC date. Deriving the
  // instant from the slot's IST calendar string rather than from a UTC date is
  // what keeps this correct.
  assert.equal(instantFor('2026-09-06', 2 * 60).toISOString(), '2026-09-05T20:30:00.000Z')
  assert.equal(instantFor('2026-09-06', 0).toISOString(), '2026-09-05T18:30:00.000Z')
})

test('a window derived for a position converts to an instant fifteen minutes after its predecessor', () => {
  const first = instantFor('2026-09-06', vivaWindowFor(14 * 60, 0).startMinutes)
  const second = instantFor('2026-09-06', vivaWindowFor(14 * 60, 1).startMinutes)

  assert.equal(second - first, MINUTES_PER_STUDENT * 60_000)
  assert.equal(first.toISOString(), '2026-09-06T08:30:00.000Z')
})

test("a window's end is its start plus fifteen minutes", () => {
  const window = vivaWindowFor(9 * 60, 3)

  assert.equal(
    instantFor('2026-01-31', window.endMinutes) - instantFor('2026-01-31', window.startMinutes),
    MINUTES_PER_STUDENT * 60_000,
  )
})

test('an unparseable date yields null rather than an Invalid Date', () => {
  assert.equal(instantFor('not-a-date', 600), null)
  assert.equal(instantFor('', 600), null)
})

test('a slot start combines its hour and minute in one place', () => {
  assert.equal(slotStartMinutes({ startHour: 10, startMinute: 15 }), 10 * 60 + 15)
  assert.equal(slotStartMinutes({ startHour: 10, startMinute: 0 }), 10 * 60)
})

test('a slot written before start minutes existed starts on the hour', () => {
  assert.equal(slotStartMinutes({ startHour: 10 }), 10 * 60)
  assert.equal(slotStartMinutes({ startHour: 10, startMinute: undefined }), 10 * 60)
})

test('windows are offset from the slot\'s real start, not its hour', () => {
  const slot = { startHour: 10, startMinute: 15 }
  const labels = Array.from({ length: SLOT_CAPACITY }, (_, i) => vivaWindowFor(slotStartMinutes(slot), i).startLabel)

  assert.deepEqual(labels, ['10:15 AM', '10:30 AM', '10:45 AM', '11:00 AM'])
})

test('a quarter-past slot still ends exactly an hour after it starts', () => {
  const last = vivaWindowFor(slotStartMinutes({ startHour: 10, startMinute: 15 }), SLOT_CAPACITY - 1)

  assert.equal(last.endLabel, '11:15 AM')
})

test("a quarter-past slot's window converts to the right instant", () => {
  // 10:15 IST is 04:45 UTC.
  const start = instantFor('2026-09-06', slotStartMinutes({ startHour: 10, startMinute: 15 }))

  assert.equal(start.toISOString(), '2026-09-06T04:45:00.000Z')
})

test('a slot ends exactly one hour after it starts, whatever its start minute', () => {
  assert.equal(slotEndMinutes({ startHour: 10, startMinute: 0 }), 11 * 60)
  assert.equal(slotEndMinutes({ startHour: 10, startMinute: 15 }), 11 * 60 + 15)
  // Derived from the start, so a slot written before start minutes existed —
  // and one whose endHour disagreed — still ends an hour after it begins.
  assert.equal(slotEndMinutes({ startHour: 10 }), 11 * 60)
  assert.equal(slotEndMinutes({ startHour: 22, startMinute: 45, endHour: 9 }), 23 * 60 + 45)
})

test("a slot's end matches the last student's window end", () => {
  const slot = { startHour: 10, startMinute: 15 }
  const last = vivaWindowFor(slotStartMinutes(slot), SLOT_CAPACITY - 1)

  assert.equal(slotEndMinutes(slot), last.endMinutes)
})

test('a slot occupies its own four quarter-hour ticks, not the one it hands off to', () => {
  assert.deepEqual(ticksForSlot({ startHour: 10, startMinute: 0 }), [600, 615, 630, 645])
})

test('a slot starting when another ends does not share any ticks with it', () => {
  const earlier = ticksForSlot({ startHour: 10, startMinute: 0 })
  const backToBack = ticksForSlot({ startHour: 11, startMinute: 0 })

  assert.equal(earlier.some((t) => backToBack.includes(t)), false)
})

test('a fifteen-minute overlap shares exactly one tick', () => {
  const first = ticksForSlot({ startHour: 10, startMinute: 0 })
  const shifted = ticksForSlot({ startHour: 10, startMinute: 45 })

  assert.deepEqual(
    first.filter((t) => shifted.includes(t)),
    [645],
  )
})

test('hasSlotStarted is false before the start, true from the start instant onward', async () => {
  const { hasSlotStarted } = await import('../../src/services/vivaSchedule.js')
  const slot = { date: '2027-03-10', startHour: 10, startMinute: 15 }
  // 10:15 IST is 04:45 UTC.
  const start = Date.parse('2027-03-10T04:45:00Z')

  assert.equal(hasSlotStarted(slot, new Date(start - 1)), false)
  assert.equal(hasSlotStarted(slot, new Date(start)), true)
  assert.equal(hasSlotStarted(slot, new Date(start + 60_000)), true)
})

test('hasSlotStarted reads the date as an IST calendar day, not a UTC one', async () => {
  const { hasSlotStarted } = await import('../../src/services/vivaSchedule.js')
  // 00:30 IST on the 10th is still 19:00 UTC on the 9th.
  const slot = { date: '2027-03-10', startHour: 0, startMinute: 30 }

  assert.equal(hasSlotStarted(slot, new Date('2027-03-09T18:59:00Z')), false)
  assert.equal(hasSlotStarted(slot, new Date('2027-03-09T19:00:00Z')), true)
})

test('hasSlotStarted treats an unparseable date as not started rather than throwing', async () => {
  const { hasSlotStarted } = await import('../../src/services/vivaSchedule.js')

  assert.equal(hasSlotStarted({ date: 'nonsense', startHour: 10 }), false)
})

test('a slot has its capacity in seats, or more if it already holds more', () => {
  assert.equal(seatsFor(0), SLOT_CAPACITY)
  assert.equal(seatsFor(SLOT_CAPACITY), SLOT_CAPACITY)
  assert.equal(seatsFor(SLOT_CAPACITY + 1), SLOT_CAPACITY + 1)
})

test('a slot holding more than today\'s capacity still fits everyone inside its hour', () => {
  const start = 10 * 60
  const bookings = Array.from({ length: SLOT_CAPACITY + 1 }, (_, i) => ({
    _id: String(i),
    bookedAt: new Date(2026, 0, 1, 9, i),
  }))

  const windows = assignVivaWindows(start, bookings)

  assert.equal(windows.at(-1).viva.endMinutes, start + SLOT_MINUTES)
  assert.equal(windows[0].viva.endMinutes - windows[0].viva.startMinutes, SLOT_MINUTES / bookings.length)
})

test('a past slot of five keeps the twelve-minute windows it was run with', () => {
  const bookings = Array.from({ length: 5 }, (_, i) => ({ _id: String(i), bookedAt: new Date(2026, 0, 1, 9, i) }))
  const labels = assignVivaWindows(10 * 60, bookings).map(({ viva }) => viva.startLabel)

  assert.deepEqual(labels, ['10:00 AM', '10:12 AM', '10:24 AM', '10:36 AM', '10:48 AM'])
})
