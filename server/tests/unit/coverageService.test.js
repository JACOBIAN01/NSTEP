import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCoverage, buildMentorHistory } from '../../src/services/coverageService.js'
import { SLOT_CAPACITY } from '../../src/services/vivaSchedule.js'

// 12:00 IST on 10 June 2027.
const NOW = new Date('2027-06-10T06:30:00.000Z')
const PAST = '2027-06-01'
const FUTURE = '2027-06-20'

let nextId = 1
const slot = (overrides = {}) => ({
  _id: `slot${nextId++}`,
  date: FUTURE,
  startHour: 10,
  startMinute: 0,
  endHour: 11,
  endMinute: 0,
  adminUsername: 'a',
  adminName: 'Admin A',
  isOpenByAdmin: true,
  bookedCount: 0,
  ...overrides,
})
const booking = (held, studentUsername, _id = `${held._id}-${studentUsername}`) => ({
  _id,
  slotId: held._id,
  studentUsername,
})
const profilesOf = (...ids) =>
  new Map(ids.map((id) => [id, { name: `Name ${id}`, email: `${id}@example.test` }]))

function build({ slots = [], bookings = [], students = [], attendance = {}, freed = [] }) {
  return buildCoverage({
    evaluationId: 'final',
    slots,
    bookings,
    profiles: profilesOf(...students),
    attendance: new Map(Object.entries(attendance)),
    freedBookingIds: new Set(freed),
    now: NOW,
  })
}

const statusOf = (coverage, id) => coverage.students.find((student) => student.userId === id).status

test('an evaluation with no slots yet reports the full shortage', () => {
  const coverage = build({ students: Array.from({ length: 9 }, (_, i) => `s${i}`) })

  assert.equal(coverage.finished, false)
  assert.equal(coverage.needsSlotCount, 9)
  assert.equal(coverage.seatsBookable, 0)
  assert.equal(coverage.shortfall, 9)
  assert.equal(coverage.slotsToRelease, Math.ceil(9 / SLOT_CAPACITY))
})

test('only open, unstarted seats count as bookable', () => {
  const coverage = build({
    slots: [
      slot({ bookedCount: 1 }),
      slot({ startHour: 12, endHour: 13, isOpenByAdmin: false }),
      slot({ date: PAST }),
    ],
    students: ['a'],
  })

  assert.equal(coverage.seatsBookable, SLOT_CAPACITY - 1)
  assert.equal(coverage.closedUpcomingSlotCount, 1)
  assert.equal(coverage.shortfall, 0)
})

test('an unfinished evaluation lists only today onward', () => {
  const coverage = build({ slots: [slot({ date: PAST }), slot()] })

  assert.deepEqual(
    coverage.days.map((day) => day.date),
    [FUTURE],
  )
  assert.equal(coverage.byAdmin[0].slotCount, 1)
  assert.equal(coverage.slotCount, 2, 'the headline still counts every released slot')
})

test('a finished evaluation stays as a complete record with no shortage warning', () => {
  const first = slot({ date: PAST, bookedCount: 2 })
  const second = slot({
    date: '2027-06-02',
    bookedCount: 1,
    adminUsername: 'b',
    adminName: 'Admin B',
  })
  const coverage = build({
    slots: [first, second],
    bookings: [booking(first, 'one'), booking(first, 'two'), booking(second, 'three')],
    students: ['one', 'two', 'three', 'never-booked'],
  })

  assert.equal(coverage.finished, true)
  assert.equal(coverage.shortfall, 0)
  assert.equal(coverage.needsSlotCount, 1)
  assert.equal(coverage.seatCount, SLOT_CAPACITY * 2)
  assert.equal(coverage.seatsTaken, 3)
  assert.deepEqual(
    coverage.days.map((day) => day.date),
    [PAST, '2027-06-02'],
  )
  assert.equal(coverage.days[0].seatsFree, SLOT_CAPACITY - 2, 'free means unused here')
  assert.deepEqual(
    coverage.byAdmin.map((admin) => admin.adminUsername),
    ['a', 'b'],
  )
})

test('a slot filled under the old cap counts all its seats', () => {
  const coverage = build({ slots: [slot({ date: PAST, bookedCount: SLOT_CAPACITY + 1 })] })

  assert.equal(coverage.seatCount, SLOT_CAPACITY + 1)
  assert.equal(coverage.days[0].seatsFree, 0)
})

test('each student gets one status, with attendance taking priority', () => {
  const upcoming = slot()
  const ended = slot({ date: PAST })
  const coverage = build({
    slots: [upcoming, ended],
    bookings: [
      booking(upcoming, 'booked'),
      booking(ended, 'pending'),
      booking(ended, 'present'),
      booking(ended, 'absent'),
    ],
    students: ['none', 'booked', 'pending', 'present', 'absent'],
    attendance: { present: 'Present', absent: 'Absent' },
  })

  assert.equal(statusOf(coverage, 'none'), 'needsSlot')
  assert.equal(statusOf(coverage, 'booked'), 'booked')
  assert.equal(statusOf(coverage, 'pending'), 'marksPending')
  assert.equal(statusOf(coverage, 'present'), 'present')
  assert.equal(statusOf(coverage, 'absent'), 'absent')
  assert.deepEqual(
    [
      coverage.needsSlotCount,
      coverage.marksPendingCount,
      coverage.presentCount,
      coverage.absentCount,
    ],
    [1, 1, 1, 1],
  )
})

test('absent students are not counted as needing a slot', () => {
  const coverage = build({ students: ['gone'], attendance: { gone: 'Absent' } })

  assert.equal(coverage.needsSlotCount, 0)
  assert.equal(coverage.shortfall, 0)
})

test('a freed booking leaves its student needing a slot, but stays in the record', () => {
  const ended = slot({ date: PAST, bookedCount: 1 })
  const coverage = build({
    slots: [ended, slot()],
    bookings: [booking(ended, 'freed', 'b1')],
    students: ['freed'],
    freed: ['b1'],
  })

  assert.equal(statusOf(coverage, 'freed'), 'needsSlot')
  assert.equal(coverage.seatsTaken, 1)
  assert.equal(coverage.bookedCount, 1)
})

test("bookings on another evaluation's slots are ignored", () => {
  const coverage = build({
    slots: [slot()],
    bookings: [{ _id: 'x', slotId: 'other-evaluation-slot', studentUsername: 'a' }],
    students: ['a'],
  })

  assert.equal(statusOf(coverage, 'a'), 'needsSlot')
  assert.equal(coverage.seatsTaken, 0)
})

test('a student shows their most recent slot', () => {
  const earlier = slot({ date: PAST })
  const later = slot({ date: FUTURE, adminName: 'Later Admin' })
  const coverage = build({
    slots: [later, earlier],
    bookings: [booking(earlier, 'a'), booking(later, 'a')],
    students: ['a'],
  })

  assert.equal(coverage.students[0].slot.adminName, 'Later Admin')
})

test('a booked account missing from the directory is reported', () => {
  const held = slot()
  const coverage = build({ slots: [held], bookings: [booking(held, 'ghost')], students: [] })

  assert.deepEqual(coverage.unknownBooked, ['ghost'])
})

function history({ slots = [], bookings = [], attendance = {}, freed = [] }) {
  return buildMentorHistory({
    slots,
    bookings,
    attendance: new Map(Object.entries(attendance)),
    freedBookingIds: new Set(freed),
    now: NOW,
  })
}

test("mentor history counts every slot and each mentor's present and absent students", () => {
  const pastA = slot({ date: PAST })
  const upcomingA = slot()
  const pastB = slot({ date: PAST, adminUsername: 'b', adminName: 'Admin B' })

  const result = history({
    slots: [pastA, upcomingA, pastB],
    bookings: [
      booking(pastA, 's1'),
      booking(pastA, 's2'),
      booking(pastB, 's3'),
      booking(upcomingA, 's4'),
    ],
    attendance: { s1: 'Present', s2: 'Absent', s3: 'Present' },
  })

  assert.deepEqual(result.mentors, [
    {
      adminUsername: 'a',
      adminName: 'Admin A',
      slotsGiven: 1,
      slotsUpcoming: 1,
      totalSlots: 2,
      presentCount: 1,
      absentCount: 1,
    },
    {
      adminUsername: 'b',
      adminName: 'Admin B',
      slotsGiven: 1,
      slotsUpcoming: 0,
      totalSlots: 1,
      presentCount: 1,
      absentCount: 0,
    },
  ])
  assert.deepEqual(result.totals, {
    slotsGiven: 2,
    slotsUpcoming: 1,
    totalSlots: 3,
    presentCount: 2,
    absentCount: 1,
  })
})

test('mentor history credits a student to the mentor of their latest active slot', () => {
  const early = slot({ date: PAST })
  const later = slot({ date: '2027-06-05', adminUsername: 'b', adminName: 'Admin B' })
  const freedLater = booking(later, 's1')

  const credited = history({
    slots: [early, later],
    bookings: [booking(early, 's1'), freedLater],
    attendance: { s1: 'Present' },
  })
  assert.equal(credited.mentors.find((m) => m.adminUsername === 'b').presentCount, 1)
  assert.equal(credited.mentors.find((m) => m.adminUsername === 'a').presentCount, 0)

  const afterFreeing = history({
    slots: [early, later],
    bookings: [booking(early, 's1'), freedLater],
    attendance: { s1: 'Present' },
    freed: [freedLater._id],
  })
  assert.equal(afterFreeing.mentors.find((m) => m.adminUsername === 'a').presentCount, 1)
})

test('mentor history is empty when no slots were released', () => {
  assert.deepEqual(history({}), {
    mentors: [],
    totals: { slotsGiven: 0, slotsUpcoming: 0, totalSlots: 0, presentCount: 0, absentCount: 0 },
  })
})

test('a slot running right now is upcoming until it finishes', () => {
  // NOW is 12:00 IST on 10 June 2027.
  const running = slot({
    date: '2027-06-10',
    startHour: 11,
    endHour: 12,
    startMinute: 30,
    endMinute: 30,
  })
  const finished = slot({ date: '2027-06-10', startHour: 10, endHour: 11 })

  const [mentor] = history({ slots: [running, finished] }).mentors
  assert.equal(mentor.slotsGiven, 1)
  assert.equal(mentor.slotsUpcoming, 1)
})
