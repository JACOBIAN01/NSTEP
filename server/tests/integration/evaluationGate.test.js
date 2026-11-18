import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  startTestServer,
  apiRequest,
  disconnectTestDb,
  createSlot as createSlotWith,
  deleteBookingLogRowsByBookingId,
  clearStudentMarks,
  TEST_ADMIN,
} from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')
const { EvaluationAttendance } = await import('../../src/models/EvaluationAttendance.js')
const { MirrorRefresh } = await import('../../src/models/MirrorRefresh.js')

// The seeded fixtures: a Credentials row and a matching Students directory row,
// both written by scripts/setupSheets.js.
const TEST_STUDENT = { username: 'teststudent', password: 'Test@1234' }

let server
let adminCookie
let studentCookie

const createdBookingIds = []

before(async () => {
  server = await startTestServer()

  const adminLogin = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })
  adminCookie = adminLogin.cookie

  const studentLogin = await apiRequest(server.baseUrl, '/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_STUDENT),
  })
  studentCookie = studentLogin.cookie

  await clearStudentMarks(TEST_STUDENT.username)
})

beforeEach(async () => {
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await SyncFailure.deleteMany({})
  await EvaluationAttendance.deleteMany({})
  await MirrorRefresh.deleteMany({})
  // Every test starts from a genuinely unmarked sheet row — otherwise a
  // previous test's Present/Absent write would leak into the next test's
  // "unmarked" assumption, since nothing else in this file resets the sheet.
  await clearStudentMarks(TEST_STUDENT.username)
})

after(async () => {
  await new Promise((resolve) => setTimeout(resolve, 2000))
  try {
    await deleteBookingLogRowsByBookingId(createdBookingIds)
  } catch (err) {
    console.error('BookingLog cleanup failed (leftover test rows may remain):', err.message)
  }

  await clearStudentMarks(TEST_STUDENT.username)
  await Slot.deleteMany({})
  await Booking.deleteMany({})
  await ScheduleLock.deleteMany({})
  await SyncFailure.deleteMany({})
  await EvaluationAttendance.deleteMany({})
  await MirrorRefresh.deleteMany({})
  await server.close()
  await disconnectTestDb()
})

function createSlot(overrides = {}) {
  return createSlotWith(Slot, overrides)
}

async function bookAs(cookie, slotId) {
  const res = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId }) },
    cookie,
  )
  if (res.data?.booking?.id) {
    createdBookingIds.push(res.data.booking.id)
  }
  return res
}

// Marks the student for one evaluation via the real admin marks route, which
// is the only in-app way an attendance cell ever gets written. A separate,
// ungated slot carries the marking booking so it never collides with the
// gated slot under test.
// A safe score under every criterion's maximum in both evaluations (the
// smallest max across midPoint/final is 10), used only so a "Present" write
// has something valid to record — the value itself is irrelevant to these tests.
const SAFE_SCORES = {
  presentationContent: 5,
  communication: 5,
  workValidation: 5,
  learningProgress: 5,
  contribution: 5,
}

async function markAttendance(evaluationId, attendance, startHour) {
  const markingSlot = await createSlot({ startHour, endHour: startHour + 1 })
  const booked = await bookAs(studentCookie, markingSlot._id.toString())
  assert.equal(booked.status, 201, 'setup booking for marking must succeed')

  const entry = { userId: TEST_STUDENT.username, attendance }
  if (attendance === 'Present') {
    entry.scores = SAFE_SCORES
  }

  const marks = await apiRequest(
    server.baseUrl,
    `/admin/slots/${markingSlot._id}/marks`,
    { method: 'POST', body: JSON.stringify({ evaluationId, marks: [entry] }) },
    adminCookie,
  )
  assert.equal(marks.status, 200, JSON.stringify(marks.data))
}

test('a student marked Present for an evaluation cannot book a slot gated for it', async () => {
  await markAttendance('midPoint', 'Present', 10)
  const gated = await createSlot({ startHour: 12, endHour: 13, evaluationId: 'midPoint' })

  const res = await bookAs(studentCookie, gated._id.toString())

  assert.equal(res.status, 409)
  assert.equal(res.data.error.code, 'ALREADY_EVALUATED')
})

test('a student marked Absent for an evaluation cannot book a slot gated for it', async () => {
  await markAttendance('midPoint', 'Absent', 10)
  const gated = await createSlot({ startHour: 12, endHour: 13, evaluationId: 'midPoint' })

  const res = await bookAs(studentCookie, gated._id.toString())

  assert.equal(res.status, 409)
  assert.equal(res.data.error.code, 'ALREADY_EVALUATED')
})

test('an unmarked student can book a slot gated for that evaluation', async () => {
  const gated = await createSlot({ startHour: 12, endHour: 13, evaluationId: 'midPoint' })

  const res = await bookAs(studentCookie, gated._id.toString())

  assert.equal(res.status, 201, JSON.stringify(res.data))
})

test('clearing a student\'s attendance cell re-admits them into a makeup batch', async () => {
  await markAttendance('midPoint', 'Present', 10)
  const gated = await createSlot({ startHour: 12, endHour: 13, evaluationId: 'midPoint' })

  const blocked = await bookAs(studentCookie, gated._id.toString())
  assert.equal(blocked.status, 409)

  // The out-of-band admin action this whole feature relies on: manually
  // blanking the cell back to unrecorded.
  await clearStudentMarks(TEST_STUDENT.username)

  const admitted = await bookAs(studentCookie, gated._id.toString())
  assert.equal(admitted.status, 201, JSON.stringify(admitted.data))
})

test('a slot gated for one evaluation ignores attendance recorded for the other', async () => {
  await markAttendance('midPoint', 'Present', 10)
  const gatedForFinal = await createSlot({ startHour: 12, endHour: 13, evaluationId: 'final' })

  const res = await bookAs(studentCookie, gatedForFinal._id.toString())

  assert.equal(res.status, 201, JSON.stringify(res.data))
})

test('an ungated slot is unaffected by a recorded attendance status', async () => {
  await markAttendance('midPoint', 'Present', 10)
  const ungated = await createSlot({ startHour: 12, endHour: 13 })

  const res = await bookAs(studentCookie, ungated._id.toString())

  assert.equal(res.status, 201, JSON.stringify(res.data))
})

test('a gate check mirrors the live attendance value into Mongo without becoming the source of truth', async () => {
  await markAttendance('midPoint', 'Absent', 10)
  const gated = await createSlot({ startHour: 12, endHour: 13, evaluationId: 'midPoint' })

  await bookAs(studentCookie, gated._id.toString())

  const mirrored = await EvaluationAttendance.findOne({
    studentUsername: TEST_STUDENT.username,
    evaluationId: 'midPoint',
  })
  assert.equal(mirrored.attendance, 'Absent')

  // Clearing the sheet and checking again must overwrite the mirror, proving
  // it's read-through rather than consulted on its own.
  await clearStudentMarks(TEST_STUDENT.username)
  await bookAs(studentCookie, gated._id.toString())

  const refreshed = await EvaluationAttendance.findOne({
    studentUsername: TEST_STUDENT.username,
    evaluationId: 'midPoint',
  })
  assert.equal(refreshed.attendance, null)
})

test('GET /slots reports alreadyEvaluated for a slot the student cannot book', async () => {
  await markAttendance('midPoint', 'Present', 10)
  const gated = await createSlot({ startHour: 12, endHour: 13, evaluationId: 'midPoint', isOpenByAdmin: true })

  const res = await apiRequest(server.baseUrl, '/slots', {}, studentCookie)
  const day = res.data.slots.find((g) => g.date === gated.date)
  const slot = day.slots.find((s) => s.id === gated._id.toString())

  assert.equal(slot.status, 'alreadyEvaluated')
  assert.equal(slot.evaluationId, 'midPoint')
})

test('POST /admin/slots/release rejects an unrecognised evaluationId', async () => {
  const res = await apiRequest(
    server.baseUrl,
    '/admin/slots/release',
    {
      method: 'POST',
      body: JSON.stringify({
        days: [{ date: '2999-01-01', hourBlocks: [{ startHour: 10, endHour: 11 }] }],
        evaluationId: 'not-real',
      }),
    },
    adminCookie,
  )

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('POST /admin/slots/release propagates evaluationId onto the created slots', async () => {
  const release = await apiRequest(
    server.baseUrl,
    '/admin/slots/release',
    {
      method: 'POST',
      body: JSON.stringify({
        days: [{ date: '2999-01-02', hourBlocks: [{ startHour: 10, endHour: 11 }] }],
        evaluationId: 'final',
      }),
    },
    adminCookie,
  )
  assert.equal(release.status, 200)

  const list = await apiRequest(server.baseUrl, '/admin/slots', {}, adminCookie)
  const slot = list.data.slots.find((s) => s.date === '2999-01-02')

  assert.equal(slot.evaluationId, 'final')
})
