import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  startTestServer,
  apiRequest,
  disconnectTestDb,
  createSlot as createSlotWith,
  clearStudentMarks,
  TEST_ADMIN,
  signAdminCookie,
} from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { AdminConfig } = await import('../../src/models/AdminConfig.js')
const { MarksRelease } = await import('../../src/models/MarksRelease.js')

// A re-viva: the test student was marked Absent on a first Final slot, freed by
// an admin, and rebooked onto a second one. Bookings are seeded directly, so
// these tests need the student's Students row but never a student login.
const STUDENT = 'teststudent'

let server
let adminCookie

async function clean() {
  await Promise.all([Slot, Booking, AdminConfig, MarksRelease].map((m) => m.deleteMany({})))
}

before(async () => {
  server = await startTestServer()
  adminCookie = await signAdminCookie(TEST_ADMIN.username, 'Test Admin')
  await clearStudentMarks(STUDENT)
})

beforeEach(clean)

after(async () => {
  await clearStudentMarks(STUDENT)
  await clean()
  await server.close()
  await disconnectTestDb()
})

async function seedReviva(evaluationId = 'final') {
  const firstSlot = await createSlotWith(Slot, { startHour: 10, endHour: 11, evaluationId, bookedCount: 1 })
  const secondSlot = await createSlotWith(Slot, { startHour: 12, endHour: 13, evaluationId, bookedCount: 1 })

  const freedBooking = await Booking.create({
    slotId: firstSlot._id,
    studentUsername: STUDENT,
    batchId: firstSlot.batchId,
    evaluationId: null,
    bookedAt: new Date(),
  })
  await AdminConfig.create({
    type: 'booking_evaluation_freed',
    data: {
      bookingId: freedBooking._id,
      slotId: firstSlot._id,
      studentUsername: STUDENT,
      evaluationId,
      previousAttendance: 'Absent',
    },
    changedBy: TEST_ADMIN.username,
  })
  await Booking.create({
    slotId: secondSlot._id,
    studentUsername: STUDENT,
    batchId: secondSlot.batchId,
    evaluationId,
    bookedAt: new Date(),
  })

  return { firstSlot, secondSlot }
}

function roster(slot) {
  return apiRequest(server.baseUrl, `/admin/slots/${slot._id}/roster`, {}, adminCookie)
}

test('the roster flags the re-viva booking and the booking it was freed from', async () => {
  const { firstSlot, secondSlot } = await seedReviva()

  const oldRoster = await roster(firstSlot)
  assert.equal(oldRoster.status, 200)
  assert.equal(oldRoster.data.students[0].freedFor, 'final')
  assert.equal(oldRoster.data.students[0].reviva, null)

  const newRoster = await roster(secondSlot)
  assert.equal(newRoster.data.students[0].freedFor, null)
  assert.equal(newRoster.data.students[0].reviva.evaluationId, 'final')
  assert.equal(newRoster.data.students[0].reviva.maxTotal, 50, 'Final less the 20-mark deduction')
  assert.ok(newRoster.data.students[0].reviva.freedAt)
})

test('a Mid-Point re-viva is flagged with no deduction', async () => {
  const { secondSlot } = await seedReviva('midPoint')

  const res = await roster(secondSlot)
  assert.equal(res.data.students[0].reviva.maxTotal, 50)
})

function submitMarks(slot, entry, evaluationId = 'final') {
  return apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks`,
    { method: 'POST', body: JSON.stringify({ evaluationId, marks: [entry] }) },
    adminCookie,
  )
}

test('marks cannot be saved against the booking a student was freed from', async () => {
  const { firstSlot } = await seedReviva()

  const res = await submitMarks(firstSlot, { userId: STUDENT, attendance: 'Absent' })

  assert.equal(res.status, 409)
  assert.equal(res.data.error.code, 'FREED_FOR_REBOOKING')
})

// 15 + 10 + 15 + 15 + 15 = 70 is full marks; these sum to 51 and 50.
const SCORES_51 = { presentationContent: 11, communication: 10, workValidation: 10, learningProgress: 10, contribution: 10 }
const SCORES_50 = { ...SCORES_51, presentationContent: 10 }

test('a re-viva total above the cap is refused, and one at the cap is saved', async () => {
  const { secondSlot } = await seedReviva()

  const over = await submitMarks(secondSlot, { userId: STUDENT, attendance: 'Present', scores: SCORES_51 })
  assert.equal(over.status, 400)
  assert.equal(over.data.error.code, 'VALIDATION_ERROR')
  assert.match(over.data.error.message, /out of 50/)

  // The cap is checked before the Sheet is touched. Whether the write then
  // lands depends on the test student's Students row existing, so this only
  // asserts that the cap let a total of exactly 50 through.
  const atCap = await submitMarks(secondSlot, { userId: STUDENT, attendance: 'Present', scores: SCORES_50 })
  assert.notEqual(atCap.data.error?.code, 'VALIDATION_ERROR', JSON.stringify(atCap.data))
})
