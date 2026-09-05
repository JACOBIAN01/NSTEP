import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb, disableSheetsWrites, createSlot as createSlotWith } from '../helpers.js'

disableSheetsWrites()

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')
const { bookSlot } = await import('../../src/services/bookingService.js')

before(connectTestDb)

beforeEach(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await SyncFailure.deleteMany({})
})

after(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await SyncFailure.deleteMany({})
  await disconnectTestDb()
})

function createSlot(overrides = {}) {
  return createSlotWith(Slot, overrides)
}

test('never books more than 5 students onto one slot under concurrent requests', async () => {
  const slot = await createSlot()
  const studentCount = 20

  const results = await Promise.allSettled(
    Array.from({ length: studentCount }, (_, i) => bookSlot(slot._id.toString(), `student-${i}`)),
  )

  const succeeded = results.filter((r) => r.status === 'fulfilled')
  const rejected = results.filter((r) => r.status === 'rejected')

  assert.equal(succeeded.length, 5, 'exactly 5 of the concurrent requests should succeed')
  assert.equal(rejected.length, studentCount - 5)
  for (const r of rejected) {
    // Under heavy write conflict on the same slot document, a losing request can
    // hit the transaction's own contention timeout (bookingService.js) instead of
    // cleanly seeing bookedCount already at 5 — both are correct rejections; what
    // matters is that no more than 5 ever commit (asserted below).
    assert.ok(['FULL', 'BOOKING_CONTENTION_TIMEOUT'].includes(r.reason.code), `unexpected rejection code: ${r.reason.code}`)
  }

  const updated = await Slot.findById(slot._id)
  assert.equal(updated.bookedCount, 5)

  const bookingCount = await Booking.countDocuments({ slotId: slot._id })
  assert.equal(bookingCount, 5, 'bookedCount must stay consistent with actual Booking documents')

  const distinctStudents = await Booking.distinct('studentUsername', { slotId: slot._id })
  assert.equal(distinctStudents.length, 5, 'no duplicate booking rows for the same student')
})

test('never creates two bookings for the same student booking the same slot concurrently', async () => {
  const slot = await createSlot()
  const attempts = 10

  const results = await Promise.allSettled(
    Array.from({ length: attempts }, () => bookSlot(slot._id.toString(), 'concurrent-student')),
  )

  const succeeded = results.filter((r) => r.status === 'fulfilled')
  const rejected = results.filter((r) => r.status === 'rejected')

  assert.equal(succeeded.length, 1, 'exactly one of the concurrent duplicate requests should succeed')
  assert.equal(rejected.length, attempts - 1)
  for (const r of rejected) {
    // See the note in the previous test — a losing request can hit the contention
    // timeout instead of the unique-index rejection; both are correct outcomes.
    assert.ok(
      ['ALREADY_BOOKED', 'BOOKING_CONTENTION_TIMEOUT'].includes(r.reason.code),
      `unexpected rejection code: ${r.reason.code}`,
    )
  }

  const updated = await Slot.findById(slot._id)
  assert.equal(updated.bookedCount, 1, 'capacity must only reflect the one committed booking')

  const bookingCount = await Booking.countDocuments({ slotId: slot._id, studentUsername: 'concurrent-student' })
  assert.equal(bookingCount, 1)
})
