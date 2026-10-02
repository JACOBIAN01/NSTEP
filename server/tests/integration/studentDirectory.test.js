import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import {
  startTestServer,
  apiRequest,
  disconnectTestDb,
  createSlot as createSlotWith,
  deleteBookingLogRowsByBookingId,
  clearStudentMarks,
  TEST_ADMIN,
  signAdminCookie,
} from '../helpers.js'

const { Slot } = await import('../../src/models/Slot.js')
const { Booking } = await import('../../src/models/Booking.js')
const { ScheduleLock } = await import('../../src/models/ScheduleLock.js')
const { SyncFailure } = await import('../../src/models/SyncFailure.js')
const { MarksRelease } = await import('../../src/models/MarksRelease.js')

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
  await MarksRelease.deleteMany({})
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
  await MarksRelease.deleteMany({})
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

test('a student reads their own profile', async () => {
  const res = await apiRequest(server.baseUrl, '/students/me', {}, studentCookie)

  assert.equal(res.status, 200)
  assert.equal(res.data.profile.userId, TEST_STUDENT.username)
  assert.ok(res.data.profile.name.length > 0)
})

test('a student cannot read another student through the admin route', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/students/1777481', {}, studentCookie)

  assert.equal(res.status, 403)
  assert.equal(res.data.error.code, 'FORBIDDEN')
})

test('an admin reads the profile of a student booked under them', async () => {
  const slot = await createSlot({ startHour: 21, endHour: 22 })
  await bookAs(studentCookie, slot._id.toString())

  const res = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}`,
    {},
    adminCookie,
  )

  assert.equal(res.status, 200)
  assert.equal(res.data.profile.userId, TEST_STUDENT.username)
})

test('an admin gets 404 for a user id that is not in the directory', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/students/0000000', {}, adminCookie)

  assert.equal(res.status, 404)
  assert.equal(res.data.error.code, 'NOT_FOUND')
})

test('an admin gets 404 for a real student who has never booked under them', async () => {
  const res = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}`,
    {},
    adminCookie,
  )

  assert.equal(res.status, 404, 'no booking exists yet in this test, so this must read as not found')
  assert.equal(res.data.error.code, 'NOT_FOUND')
})

test('a different admin cannot read a student booked under another admin', async () => {
  const slot = await createSlot({ startHour: 22, endHour: 23 })
  await bookAs(studentCookie, slot._id.toString())
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const res = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}`,
    {},
    otherAdminCookie,
  )

  assert.equal(res.status, 404, 'a student booked under a different admin reads the same as no such student')
})

test('an unauthenticated caller cannot read a profile', async () => {
  const own = await apiRequest(server.baseUrl, '/students/me', {})
  assert.equal(own.status, 401)

  const any = await apiRequest(server.baseUrl, '/admin/students/1777481', {})
  assert.equal(any.status, 401)
})

test('an admin cookie has no student profile of its own', async () => {
  const res = await apiRequest(server.baseUrl, '/students/me', {}, adminCookie)

  assert.equal(res.status, 403)
  assert.equal(res.data.error.code, 'FORBIDDEN')
})

test('the rubrics endpoint serves both evaluations and is admin-only', async () => {
  const asAdmin = await apiRequest(server.baseUrl, '/admin/rubrics', {}, adminCookie)
  assert.equal(asAdmin.status, 200)
  assert.deepEqual(
    asAdmin.data.evaluations.map((e) => e.id),
    ['midPoint', 'final'],
  )

  const asStudent = await apiRequest(server.baseUrl, '/admin/rubrics', {}, studentCookie)
  assert.equal(asStudent.status, 403)
})

test('a booked student appears on the slot roster with a viva window', async () => {
  const slot = await createSlot({ startHour: 10, endHour: 11 })
  const booking = await bookAs(studentCookie, slot._id.toString())
  assert.equal(booking.status, 201)

  const res = await apiRequest(server.baseUrl, `/admin/slots/${slot._id}/roster`, {}, adminCookie)

  assert.equal(res.status, 200)
  assert.equal(res.data.students.length, 1)
  assert.equal(res.data.students[0].userId, TEST_STUDENT.username)
  assert.equal(res.data.students[0].viva.startLabel, '10:00 AM')
  assert.equal(res.data.students[0].inDirectory, true)
  assert.deepEqual(res.data.students[0].released, { midPoint: false, final: false })

  // The admin roster colours each student by their window, so it needs the same
  // instants and server clock the student countdown relies on.
  assert.equal(res.data.students[0].viva.startsAt, '2999-09-13T04:30:00.000Z', '10:00 IST is 04:30 UTC')
  assert.equal(res.data.students[0].viva.endsAt, '2999-09-13T04:42:00.000Z')
  assert.ok(
    Math.abs(Date.now() - Date.parse(res.data.now)) < 60_000,
    'the roster must carry the server clock so the client can correct its own',
  )
})

test('the roster rejects a malformed id and an unknown slot', async () => {
  const malformed = await apiRequest(server.baseUrl, '/admin/slots/not-an-id/roster', {}, adminCookie)
  assert.equal(malformed.status, 400)
  assert.equal(malformed.data.error.code, 'VALIDATION_ERROR')

  const unknown = await apiRequest(
    server.baseUrl,
    `/admin/slots/${new mongoose.Types.ObjectId()}/roster`,
    {},
    adminCookie,
  )
  assert.equal(unknown.status, 404)
})

test('a student cannot read a slot roster', async () => {
  const slot = await createSlot()
  const res = await apiRequest(server.baseUrl, `/admin/slots/${slot._id}/roster`, {}, studentCookie)

  assert.equal(res.status, 403)
})

test('a different admin cannot read the roster or submit marks for another admin\'s slot', async () => {
  const slot = await createSlot({ startHour: 20, endHour: 21 })
  await bookAs(studentCookie, slot._id.toString())
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const roster = await apiRequest(server.baseUrl, `/admin/slots/${slot._id}/roster`, {}, otherAdminCookie)
  assert.equal(roster.status, 403)
  assert.equal(roster.data.error.code, 'FORBIDDEN')

  const marks = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks`,
    {
      method: 'POST',
      body: JSON.stringify({
        evaluationId: 'midPoint',
        marks: [{ userId: TEST_STUDENT.username, scores: [10, 10, 10, 10, 10] }],
      }),
    },
    otherAdminCookie,
  )
  assert.equal(marks.status, 403)
  assert.equal(marks.data.error.code, 'FORBIDDEN')
})

test('submitting marks writes them to the directory, but they are held from the student until released', async () => {
  const slot = await createSlot({ startHour: 15, endHour: 16 })
  await bookAs(studentCookie, slot._id.toString())

  const submit = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks`,
    {
      method: 'POST',
      body: JSON.stringify({
        evaluationId: 'midPoint',
        marks: [
          {
            userId: TEST_STUDENT.username,
            scores: {
              presentationContent: 9,
              communication: 8,
              workValidation: 7,
              learningProgress: 6,
              contribution: 10,
            },
          },
        ],
      }),
    },
    adminCookie,
  )

  assert.equal(submit.status, 200)
  assert.equal(submit.data.updated, 1)

  // On hold by default: the student sees nothing yet, identical to unmarked.
  const held = await apiRequest(server.baseUrl, '/students/me', {}, studentCookie)
  assert.equal(held.data.profile.evaluations.midPoint, null, 'marks are on hold until an admin releases them')

  // The admin sees the true marks regardless of hold state, plus the release flags.
  const adminView = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}`,
    {},
    adminCookie,
  )
  assert.equal(adminView.data.profile.evaluations.midPoint.total, 40)
  assert.deepEqual(adminView.data.profile.released, { midPoint: false, final: false })

  const release = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: true }) },
    adminCookie,
  )
  assert.equal(release.status, 200)
  assert.deepEqual(release.data, {
    success: true,
    userId: TEST_STUDENT.username,
    evaluationId: 'midPoint',
    released: true,
  })

  const profile = await apiRequest(server.baseUrl, '/students/me', {}, studentCookie)
  assert.equal(profile.data.profile.evaluations.midPoint.total, 40)
  assert.equal(profile.data.profile.evaluations.midPoint.maxTotal, 50)
  assert.equal(profile.data.profile.evaluations.final, null, 'the other review stays unmarked')

  // Attendance defaults to present, so a submission that says nothing about it
  // still records that the student was there.
  assert.equal(profile.data.profile.evaluations.midPoint.attendance, 'Present')
  assert.equal(profile.data.profile.evaluations.midPoint.absent, false)
})

test('holding a released evaluation again hides it from the student without touching the marks', async () => {
  const slot = await createSlot({ startHour: 19, endHour: 20 })
  await bookAs(studentCookie, slot._id.toString())

  await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks`,
    {
      method: 'POST',
      body: JSON.stringify({
        evaluationId: 'midPoint',
        marks: [{ userId: TEST_STUDENT.username, scores: [9, 8, 7, 6, 10] }],
      }),
    },
    adminCookie,
  )
  await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: true }) },
    adminCookie,
  )

  const released = await apiRequest(server.baseUrl, '/students/me', {}, studentCookie)
  assert.equal(released.data.profile.evaluations.midPoint.total, 40)

  await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: false }) },
    adminCookie,
  )

  const held = await apiRequest(server.baseUrl, '/students/me', {}, studentCookie)
  assert.equal(held.data.profile.evaluations.midPoint, null)

  const adminView = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}`,
    {},
    adminCookie,
  )
  assert.equal(adminView.data.profile.evaluations.midPoint.total, 40, 'the marks themselves are untouched')
})

test('marks-release is scoped the same way as GET /admin/students/:userId', async () => {
  const slot = await createSlot({ startHour: 13, endHour: 14 })
  await bookAs(studentCookie, slot._id.toString())
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const wrongAdmin = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: true }) },
    otherAdminCookie,
  )
  assert.equal(wrongAdmin.status, 404, 'a student booked under a different admin reads the same as no such student')

  const badEvaluation = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'not-real', released: true }) },
    adminCookie,
  )
  assert.equal(badEvaluation.status, 400)
  assert.equal(badEvaluation.data.error.code, 'VALIDATION_ERROR')

  const nonBoolean = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: 'yes' }) },
    adminCookie,
  )
  assert.equal(nonBoolean.status, 400)

  const asStudent = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: true }) },
    studentCookie,
  )
  assert.equal(asStudent.status, 403)
})

test('releasing all for a slot releases every booked student, and holding all reverses it', async () => {
  const slot = await createSlot({ startHour: 11, endHour: 12 })
  await bookAs(studentCookie, slot._id.toString())

  await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks`,
    {
      method: 'POST',
      body: JSON.stringify({
        evaluationId: 'midPoint',
        marks: [{ userId: TEST_STUDENT.username, scores: [9, 8, 7, 6, 10] }],
      }),
    },
    adminCookie,
  )

  const releaseAll = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: true }) },
    adminCookie,
  )
  assert.equal(releaseAll.status, 200)
  assert.deepEqual(releaseAll.data, {
    success: true,
    slotId: slot._id.toString(),
    evaluationId: 'midPoint',
    released: true,
    count: 1,
  })

  const released = await apiRequest(server.baseUrl, '/students/me', {}, studentCookie)
  assert.equal(released.data.profile.evaluations.midPoint.total, 40)

  const holdAll = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: false }) },
    adminCookie,
  )
  assert.equal(holdAll.status, 200)
  assert.equal(holdAll.data.count, 1)

  const held = await apiRequest(server.baseUrl, '/students/me', {}, studentCookie)
  assert.equal(held.data.profile.evaluations.midPoint, null)

  const adminView = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}`,
    {},
    adminCookie,
  )
  assert.equal(adminView.data.profile.evaluations.midPoint.total, 40, 'the marks themselves are untouched')
})

test('releasing all for a slot is validated and scoped like the rest of the roster', async () => {
  const slot = await createSlot({ startHour: 9, endHour: 10 })
  await bookAs(studentCookie, slot._id.toString())
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const wrongAdmin = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: true }) },
    otherAdminCookie,
  )
  assert.equal(wrongAdmin.status, 403, 'scoped by slot ownership, the same as the roster and marks routes')

  const badEvaluation = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'not-real', released: true }) },
    adminCookie,
  )
  assert.equal(badEvaluation.status, 400)
  assert.equal(badEvaluation.data.error.code, 'VALIDATION_ERROR')

  const nonBoolean = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: 'yes' }) },
    adminCookie,
  )
  assert.equal(nonBoolean.status, 400)

  const asStudent = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks-release`,
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', released: true }) },
    studentCookie,
  )
  assert.equal(asStudent.status, 403)
})

test('an absent student is recorded with zeros and reads back as absent', async () => {
  const slot = await createSlot({ startHour: 17, endHour: 18 })
  await bookAs(studentCookie, slot._id.toString())

  const submit = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks`,
    {
      method: 'POST',
      body: JSON.stringify({
        evaluationId: 'midPoint',
        // No scores at all: an absent student has none to give.
        marks: [{ userId: TEST_STUDENT.username, attendance: 'Absent' }],
      }),
    },
    adminCookie,
  )

  assert.equal(submit.status, 200, JSON.stringify(submit.data))
  assert.equal(submit.data.updated, 1)

  // The admin route, not /students/me, since marks are held from the student by
  // default (Phase 137) and this test is about what got written, not release state.
  const profile = await apiRequest(server.baseUrl, `/admin/students/${TEST_STUDENT.username}`, {}, adminCookie)
  const midPoint = profile.data.profile.evaluations.midPoint

  assert.equal(midPoint.absent, true)
  assert.equal(midPoint.attendance, 'Absent')
  assert.equal(midPoint.total, 0)
  assert.deepEqual(
    midPoint.criteria.map((c) => c.score),
    [0, 0, 0, 0, 0],
    "the zeros are the server's, not the caller's",
  )

  // The point of the whole feature: an absent student is a completed record, so
  // the session stops reading as having marks outstanding.
  const sessions = await apiRequest(server.baseUrl, '/admin/sessions', {}, adminCookie)
  const session = sessions.data.sessions.find((x) => x.slot.id === slot._id.toString())
  const student = session.students.find((x) => x.userId === TEST_STUDENT.username)

  assert.equal(student.marked.midPoint, true, 'absent must count as marked, or the row stays red')
})

test('an unrecognised attendance value is rejected', async () => {
  const slot = await createSlot({ startHour: 18, endHour: 19 })
  await bookAs(studentCookie, slot._id.toString())

  const res = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks`,
    {
      method: 'POST',
      body: JSON.stringify({
        evaluationId: 'midPoint',
        marks: [{ userId: TEST_STUDENT.username, attendance: 'Maybe' }],
      }),
    },
    adminCookie,
  )

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('marks cannot be submitted for a student who is not booked into the slot', async () => {
  const slot = await createSlot({ startHour: 16, endHour: 17 })
  await bookAs(studentCookie, slot._id.toString())

  const res = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks`,
    {
      method: 'POST',
      body: JSON.stringify({
        evaluationId: 'midPoint',
        marks: [
          {
            userId: '1777481',
            scores: {
              presentationContent: 5,
              communication: 5,
              workValidation: 5,
              learningProgress: 5,
              contribution: 5,
            },
          },
        ],
      }),
    },
    adminCookie,
  )

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('a student cannot submit marks', async () => {
  const slot = await createSlot({ startHour: 17, endHour: 18 })
  await bookAs(studentCookie, slot._id.toString())

  const res = await apiRequest(
    server.baseUrl,
    `/admin/slots/${slot._id}/marks`,
    {
      method: 'POST',
      body: JSON.stringify({
        evaluationId: 'midPoint',
        marks: [
          {
            userId: TEST_STUDENT.username,
            scores: {
              presentationContent: 1,
              communication: 1,
              workValidation: 1,
              learningProgress: 1,
              contribution: 1,
            },
          },
        ],
      }),
    },
    studentCookie,
  )

  assert.equal(res.status, 403)
})

test('a student sets their own submission link and reads it back', async () => {
  const res = await apiRequest(
    server.baseUrl,
    '/students/me/submission',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', url: 'https://drive.example/mid.pdf' }) },
    studentCookie,
  )

  assert.equal(res.status, 200)
  assert.deepEqual(res.data, { evaluationId: 'midPoint', link: 'https://drive.example/mid.pdf' })

  const profile = await apiRequest(server.baseUrl, '/students/me', {}, studentCookie)
  assert.equal(profile.data.profile.submissionLinks.midPoint, 'https://drive.example/mid.pdf')
  assert.equal(profile.data.profile.submissionLinks.final, null)
})

test('a submission link is visible before any marks are entered', async () => {
  await apiRequest(
    server.baseUrl,
    '/students/me/submission',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'final', url: 'https://drive.example/final.pdf' }) },
    studentCookie,
  )

  const profile = await apiRequest(server.baseUrl, '/students/me', {}, studentCookie)
  assert.equal(profile.data.profile.evaluations.final, null, 'no marks yet')
  assert.equal(profile.data.profile.submissionLinks.final, 'https://drive.example/final.pdf')
})

test('an empty submission link clears a previously set one', async () => {
  await apiRequest(
    server.baseUrl,
    '/students/me/submission',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', url: 'https://drive.example/mid.pdf' }) },
    studentCookie,
  )
  const cleared = await apiRequest(
    server.baseUrl,
    '/students/me/submission',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', url: '' }) },
    studentCookie,
  )

  assert.equal(cleared.status, 200)
  assert.equal(cleared.data.link, null)

  const profile = await apiRequest(server.baseUrl, '/students/me', {}, studentCookie)
  assert.equal(profile.data.profile.submissionLinks.midPoint, null)
})

test('a non-https submission link is rejected', async () => {
  const res = await apiRequest(
    server.baseUrl,
    '/students/me/submission',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', url: 'http://drive.example/mid.pdf' }) },
    studentCookie,
  )

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('a malformed submission link is rejected', async () => {
  const res = await apiRequest(
    server.baseUrl,
    '/students/me/submission',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', url: 'not a link' }) },
    studentCookie,
  )

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('an unrecognised evaluationId is rejected', async () => {
  const res = await apiRequest(
    server.baseUrl,
    '/students/me/submission',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'not-real', url: 'https://drive.example/mid.pdf' }) },
    studentCookie,
  )

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('an admin cannot submit a link (student-only self-service)', async () => {
  const res = await apiRequest(
    server.baseUrl,
    '/students/me/submission',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', url: 'https://drive.example/mid.pdf' }) },
    adminCookie,
  )

  assert.equal(res.status, 403)
})

test('an unauthenticated caller cannot submit a link', async () => {
  const res = await apiRequest(
    server.baseUrl,
    '/students/me/submission',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', url: 'https://drive.example/mid.pdf' }) },
  )

  assert.equal(res.status, 401)
})

test('the admin view of a booked student shows the same submission link', async () => {
  const slot = await createSlot({ startHour: 8, endHour: 9 })
  await bookAs(studentCookie, slot._id.toString())
  await apiRequest(
    server.baseUrl,
    '/students/me/submission',
    { method: 'PATCH', body: JSON.stringify({ evaluationId: 'midPoint', url: 'https://drive.example/mid.pdf' }) },
    studentCookie,
  )

  const adminView = await apiRequest(
    server.baseUrl,
    `/admin/students/${TEST_STUDENT.username}`,
    {},
    adminCookie,
  )
  assert.equal(adminView.data.profile.submissionLinks.midPoint, 'https://drive.example/mid.pdf')

  const roster = await apiRequest(server.baseUrl, `/admin/slots/${slot._id}/roster`, {}, adminCookie)
  const student = roster.data.students.find((s) => s.userId === TEST_STUDENT.username)
  assert.equal(student.submissionLinks.midPoint, 'https://drive.example/mid.pdf')
})

test('a student sees their viva window on their own bookings', async () => {
  const slot = await createSlot({ startHour: 9, endHour: 10 })
  await bookAs(studentCookie, slot._id.toString())

  const res = await apiRequest(server.baseUrl, '/bookings/me', {}, studentCookie)

  assert.equal(res.status, 200)
  assert.equal(res.data.bookings[0].viva.position, 0)
  assert.equal(res.data.bookings[0].viva.startLabel, '9:00 AM')
  assert.equal(res.data.bookings[0].viva.endLabel, '9:12 AM')
})

test('the session list collapses a shared slot into one entry with every student', async () => {
  const slot = await createSlot({ startHour: 11, endHour: 12 })
  await bookAs(studentCookie, slot._id.toString())

  // A second booking on the same slot, created directly so it needs no second
  // real credential.
  await Booking.create({
    slotId: slot._id,
    studentUsername: '1777481',
    batchId: slot.batchId,
    bookedAt: new Date(Date.now() + 1000),
  })

  const res = await apiRequest(server.baseUrl, '/admin/sessions', {}, adminCookie)

  assert.equal(res.status, 200)
  assert.equal(res.data.sessions.length, 1, 'two bookings on one slot are one session')
  assert.equal(res.data.sessions[0].studentCount, 2)
  assert.equal(res.data.sessions[0].slot.id, slot._id.toString())

  // Names come from the directory, joined in one read for the whole list.
  const named = res.data.sessions[0].students.find((s) => s.userId === '1777481')
  assert.ok(named.name.length > 0, 'a directory student must carry their name')

  // The list colours each row by whether its session is running and whether its
  // marks are in, so it needs instants, a clock, and per-student marks state.
  const { slot: dto } = res.data.sessions[0]
  assert.equal(Date.parse(dto.endsAt) - Date.parse(dto.startsAt), 60 * 60_000, 'a session is an hour')
  assert.ok(Math.abs(Date.now() - Date.parse(res.data.now)) < 60_000)
  assert.equal(named.inDirectory, true)
  assert.deepEqual(
    Object.keys(named.marked).sort(),
    ['final', 'midPoint'],
    'marks state is keyed from the rubric config, not a hardcoded pair',
  )

  // Cross-checked against the authoritative profile rather than a fixed
  // expectation: an earlier test in this file really does write marks to the
  // sheet, so any hardcoded true/false here would depend on test order.
  for (const student of res.data.sessions[0].students) {
    const profile = await apiRequest(
      server.baseUrl,
      `/admin/students/${student.userId}`,
      {},
      adminCookie,
    )
    const evaluations = profile.status === 200 ? profile.data.profile.evaluations : null

    assert.equal(student.inDirectory, profile.status === 200)
    assert.equal(student.marked.midPoint, evaluations?.midPoint != null)
    assert.equal(student.marked.final, evaluations?.final != null)
  }
})

test('a session lists its students in viva order', async () => {
  const slot = await createSlot({ startHour: 12, endHour: 13 })
  await bookAs(studentCookie, slot._id.toString())
  await Booking.create({
    slotId: slot._id,
    studentUsername: '1777481',
    batchId: slot.batchId,
    bookedAt: new Date(Date.now() + 5000),
  })

  const res = await apiRequest(server.baseUrl, '/admin/sessions', {}, adminCookie)

  assert.deepEqual(
    res.data.sessions[0].students.map((s) => s.userId),
    ['teststudent', '1777481'],
    'the earlier booking comes first, matching the roster page',
  )
})

test('a student cannot read the session list', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/sessions', {}, studentCookie)
  assert.equal(res.status, 403)
})

test('a different admin never sees another admin\'s sessions', async () => {
  const slot = await createSlot({ startHour: 13, endHour: 14 })
  await bookAs(studentCookie, slot._id.toString())
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  const res = await apiRequest(server.baseUrl, '/admin/sessions', {}, otherAdminCookie)
  assert.equal(res.status, 200)
  assert.ok(
    res.data.sessions.every((s) => s.slot.id !== slot._id.toString()),
    'admin B must never see a session booked under admin A\'s slot',
  )
})
