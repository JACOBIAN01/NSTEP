import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb, disableSheetsWrites, createSlot as createSlotWith } from '../helpers.js'

disableSheetsWrites()

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')
const { bookSlot } = await import('../../src/services/bookingService.js')
const { SLOT_CAPACITY } = await import('../../src/services/vivaSchedule.js')

before(connectTestDb)

beforeEach(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await SyncFailure.deleteMany({})
})

after(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await SyncFailure.deleteMany({})
  await disconnectTestDb()
})

function createSlot(overrides = {}) {
  return createSlotWith(Slot, overrides)
}

test('never books more students than the slot capacity onto one slot under concurrent requests', async () => {
  const slot = await createSlot()
  const studentCount = 20

  const results = await Promise.allSettled(
    Array.from({ length: studentCount }, (_, i) => bookSlot(slot._id.toString(), `student-${i}`)),
  )

  const succeeded = results.filter((r) => r.status === 'fulfilled')
  const rejected = results.filter((r) => r.status === 'rejected')

  assert.equal(succeeded.length, SLOT_CAPACITY, 'exactly a full slot of the concurrent requests should succeed')
  assert.equal(rejected.length, studentCount - SLOT_CAPACITY)
  for (const r of rejected) {
    // Under heavy write conflict on the same slot document, a losing request can
    // hit the transaction's own contention timeout (bookingService.js) instead of
    // cleanly seeing the slot already full — both are correct rejections; what
    // matters is that no more than a full slot ever commits (asserted below).
    assert.ok(['FULL', 'BOOKING_CONTENTION_TIMEOUT'].includes(r.reason.code), `unexpected rejection code: ${r.reason.code}`)
  }

  const updated = await Slot.findById(slot._id)
  assert.equal(updated.bookedCount, SLOT_CAPACITY)

  const bookingCount = await Booking.countDocuments({ slotId: slot._id })
  assert.equal(bookingCount, SLOT_CAPACITY, 'bookedCount must stay consistent with actual Booking documents')

  const distinctStudents = await Booking.distinct('studentUsername', { slotId: slot._id })
  assert.equal(distinctStudents.length, SLOT_CAPACITY, 'no duplicate booking rows for the same student')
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

test('never lets one student hold two overlapping bookings under different admins, concurrently', async () => {
  // 10:00-11:00 with admin A and 10:30-11:30 with admin B share the 10:30 and
  // 10:45 ticks — a real conflict a batch-scoped check alone would miss,
  // since these are two different admins' batches.
  const slotA = await createSlot({ adminUsername: 'admin-a', startHour: 10, startMinute: 0 })
  const slotB = await createSlot({ adminUsername: 'admin-b', startHour: 10, startMinute: 30 })

  // Exactly one attempt per slot, concurrently — repeating attempts on the
  // *same* slot would also legitimately race ALREADY_BOOKED, which is a
  // different mechanism already covered by the test above this one.
  const results = await Promise.allSettled([
    bookSlot(slotA._id.toString(), 'overlap-student'),
    bookSlot(slotB._id.toString(), 'overlap-student'),
  ])

  const succeeded = results.filter((r) => r.status === 'fulfilled')
  const rejected = results.filter((r) => r.status === 'rejected')

  assert.equal(succeeded.length, 1, 'only the first booking to commit should ever succeed')
  assert.equal(rejected.length, 1)
  assert.ok(
    ['SCHEDULE_CONFLICT', 'BOOKING_CONTENTION_TIMEOUT'].includes(rejected[0].reason.code),
    `unexpected rejection code: ${rejected[0].reason.code}`,
  )

  const bookingCount = await Booking.countDocuments({ studentUsername: 'overlap-student' })
  assert.equal(bookingCount, 1, 'exactly one booking must have committed')

  const lockCount = await ScheduleLock.countDocuments({ studentUsername: 'overlap-student' })
  assert.equal(lockCount, 4, 'ScheduleLock must stay consistent with the one committed booking')
})

// The equivalent concurrency test for the evaluation-scoped cross-batch
// constraint lives in bookingService.evaluationConflict.test.js, not here —
// see the note at the top of that file for why it needs Sheets reachable.

test('two students can hold overlapping bookings under different admins, since only one student cares', async () => {
  const slotA = await createSlot({ adminUsername: 'admin-a', startHour: 10, startMinute: 0 })
  const slotB = await createSlot({ adminUsername: 'admin-b', startHour: 10, startMinute: 30 })

  const [a, b] = await Promise.all([
    bookSlot(slotA._id.toString(), 'student-a'),
    bookSlot(slotB._id.toString(), 'student-b'),
  ])

  assert.ok(a && b, 'different students never conflict with each other, however their times overlap')
})
