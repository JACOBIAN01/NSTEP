import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  connectTestDb,
  disconnectTestDb,
  createSlot as createSlotWith,
  deleteBookingLogRowsByBookingId,
} from '../helpers.js'

// Unlike its sibling bookingService.test.js/bookingService.concurrency.test.js,
// this file does NOT call disableSheetsWrites(): any evaluationId-tagged
// slot's booking flow always makes a live Sheets attendance check first
// (evaluationGateService.assertEligibleForEvaluation), which needs a real,
// reachable spreadsheet to succeed — even though none of the usernames below
// correspond to a real student row (a lookup miss just reads back as "no
// attendance recorded", which is exactly the eligible state these tests want).
// The real BookingLog tab is therefore reachable too, so every created
// booking id is tracked and its mirrored row removed afterward.

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')
const { bookSlot } = await import('../../src/services/bookingService.js')
const { AppError } = await import('../../src/utils/AppError.js')

before(connectTestDb)

const createdBookingIds = []

beforeEach(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await SyncFailure.deleteMany({})
})

after(async () => {
  await new Promise((resolve) => setTimeout(resolve, 2000))
  try {
    await deleteBookingLogRowsByBookingId(createdBookingIds)
  } catch (err) {
    console.error('BookingLog cleanup failed (leftover test rows may remain):', err.message)
  }

  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await SyncFailure.deleteMany({})
  await disconnectTestDb()
})

function createSlot(overrides = {}) {
  return createSlotWith(Slot, overrides)
}

async function book(slotId, studentUsername) {
  const booking = await bookSlot(slotId, studentUsername)
  createdBookingIds.push(booking._id.toString())
  return booking
}

function assertAppError(err, code, statusCode) {
  assert.ok(err instanceof AppError)
  assert.equal(err.code, code)
  assert.equal(err.statusCode, statusCode)
  return true
}

test('rejects a second pending booking for the same evaluation in a different batch', async () => {
  const first = await createSlot({ startHour: 10, endHour: 11, evaluationId: 'midPoint' })
  const second = await createSlot({ startHour: 14, endHour: 15, evaluationId: 'midPoint' })

  await book(first._id.toString(), 'evalconflict-jules')

  await assert.rejects(
    () => bookSlot(second._id.toString(), 'evalconflict-jules'),
    (err) => assertAppError(err, 'ALREADY_BOOKED_FOR_EVALUATION', 409),
  )

  const updatedSecond = await Slot.findById(second._id)
  assert.equal(updatedSecond.bookedCount, 0, 'the rejected booking must not leave a capacity increment behind')
})

test('allows booking slots for two different evaluations', async () => {
  const midPointSlot = await createSlot({ startHour: 10, endHour: 11, evaluationId: 'midPoint' })
  const finalSlot = await createSlot({ startHour: 14, endHour: 15, evaluationId: 'final' })

  const midPointBooking = await book(midPointSlot._id.toString(), 'evalconflict-kim')
  const finalBooking = await book(finalSlot._id.toString(), 'evalconflict-kim')

  assert.equal(midPointBooking.evaluationId, 'midPoint')
  assert.equal(finalBooking.evaluationId, 'final')
})

test('an ungated slot never conflicts with a gated one, or with another ungated one', async () => {
  const gated = await createSlot({ startHour: 10, endHour: 11, evaluationId: 'midPoint' })
  const ungatedOne = await createSlot({ startHour: 14, endHour: 15 })
  const ungatedTwo = await createSlot({ startHour: 16, endHour: 17 })

  await book(gated._id.toString(), 'evalconflict-liam')
  await book(ungatedOne._id.toString(), 'evalconflict-liam')
  await book(ungatedTwo._id.toString(), 'evalconflict-liam')

  assert.equal(await Booking.countDocuments({ studentUsername: 'evalconflict-liam' }), 3)
})

test('removing a booking frees its evaluation for a new one', async () => {
  const first = await createSlot({ startHour: 10, endHour: 11, evaluationId: 'midPoint' })
  const second = await createSlot({ startHour: 14, endHour: 15, evaluationId: 'midPoint' })

  const booking = await book(first._id.toString(), 'evalconflict-mona')
  await Booking.deleteOne({ _id: booking._id })

  const rebooked = await book(second._id.toString(), 'evalconflict-mona')
  assert.equal(rebooked.evaluationId, 'midPoint')
})

test('never lets one student hold two pending bookings for the same evaluation across different batches, concurrently', async () => {
  // Two different batches, two different times (no schedule overlap), same
  // evaluation — the gap a batch-scoped check alone would miss, since the
  // (batchId, studentUsername) index never sees these as the same booking.
  const first = await createSlot({ startHour: 10, endHour: 11, evaluationId: 'midPoint' })
  const second = await createSlot({ startHour: 14, endHour: 15, evaluationId: 'midPoint' })

  const results = await Promise.allSettled([
    bookSlot(first._id.toString(), 'evalconflict-race'),
    bookSlot(second._id.toString(), 'evalconflict-race'),
  ])

  for (const r of results) {
    if (r.status === 'fulfilled') {
      createdBookingIds.push(r.value._id.toString())
    }
  }

  const succeeded = results.filter((r) => r.status === 'fulfilled')
  const rejected = results.filter((r) => r.status === 'rejected')

  assert.equal(succeeded.length, 1, 'only the first booking to commit should ever succeed')
  assert.equal(rejected.length, 1)
  assert.ok(
    ['ALREADY_BOOKED_FOR_EVALUATION', 'BOOKING_CONTENTION_TIMEOUT'].includes(rejected[0].reason.code),
    `unexpected rejection code: ${rejected[0].reason.code}`,
  )

  const bookingCount = await Booking.countDocuments({ studentUsername: 'evalconflict-race' })
  assert.equal(bookingCount, 1, 'exactly one booking must have committed')
})

test('two students can each hold a booking for the same evaluation, since only one student cares', async () => {
  const first = await createSlot({ startHour: 10, endHour: 11, evaluationId: 'midPoint' })
  const second = await createSlot({ startHour: 14, endHour: 15, evaluationId: 'midPoint' })

  const [a, b] = await Promise.all([
    book(first._id.toString(), 'evalconflict-student-a'),
    book(second._id.toString(), 'evalconflict-student-b'),
  ])

  assert.ok(a && b, 'different students never conflict with each other over the same evaluation')
})
