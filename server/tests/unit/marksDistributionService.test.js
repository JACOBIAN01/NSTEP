import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ALL,
  binTotals,
  outcomeFor,
  buildMentorDistribution,
  buildCombinedDistribution,
  mentorsFor,
  datesFor,
  getMarksDistribution,
} from '../../src/services/marksDistributionService.js'
import { EVALUATIONS, getEvaluation } from '../../src/config/rubrics.js'

const final = getEvaluation('final')
const midPoint = getEvaluation('midPoint')

const counts = (bins) => bins.map((b) => b.count)

function profile(evaluations) {
  return { evaluations }
}
const present = (total) => ({ attendance: 'Present', absent: false, total })
const absent = () => ({ attendance: 'Absent', absent: true, total: 0 })

test('ranges are 10 wide and the last one closes at the maximum', () => {
  const { bins } = binTotals([9, 10, 69, 70, 0], 70)
  assert.deepEqual(
    bins.map((b) => [b.from, b.to]),
    [
      [0, 9],
      [10, 19],
      [20, 29],
      [30, 39],
      [40, 49],
      [50, 59],
      [60, 70],
    ],
  )
  assert.deepEqual(counts(bins), [2, 1, 0, 0, 0, 0, 2])
})

test('Mid-Point and the combined total get their own last range', () => {
  assert.deepEqual(binTotals([50], 50).bins.at(-1), { from: 40, to: 50, count: 1 })
  assert.deepEqual(binTotals([120], 120).bins.at(-1), { from: 110, to: 120, count: 1 })
})

test('mean and median, and nulls when nothing is marked', () => {
  assert.deepEqual(
    (({ count, mean, median }) => ({ count, mean, median }))(binTotals([50, 60, 61, 53], 70)),
    { count: 4, mean: 56, median: 56.5 },
  )
  assert.deepEqual((({ count, mean, median }) => ({ count, mean, median }))(binTotals([], 70)), {
    count: 0,
    mean: null,
    median: null,
  })
})

test('only a recorded Present with a total is a charted outcome', () => {
  assert.deepEqual(outcomeFor(profile({ final: present(55) }), 'final'), {
    state: 'present',
    total: 55,
  })
  assert.equal(outcomeFor(profile({ final: absent() }), 'final').state, 'absent')
  assert.equal(outcomeFor(profile({ final: null }), 'final').state, 'unmarked')
  assert.equal(
    outcomeFor(profile({ final: { attendance: null, total: 12 } }), 'final').state,
    'unmarked',
  )
  assert.equal(outcomeFor(undefined, 'final').state, 'unmarked')
})

const slots = [
  { _id: 'a1', adminUsername: 'admin_a', adminName: 'Mentor 1', date: '2026-11-21' },
  { _id: 'a2', adminUsername: 'admin_a', adminName: 'Mentor 1', date: '2026-11-22' },
  { _id: 'b1', adminUsername: 'admin_b', adminName: 'Mentor 2', date: '2026-11-21' },
]
const at = (minutes) => new Date(Date.UTC(2026, 10, 20, 0, minutes))
const bookings = [
  { slotId: 'a1', studentUsername: 's1', bookedAt: at(1) },
  { slotId: 'a1', studentUsername: 's2', bookedAt: at(2) },
  { slotId: 'a2', studentUsername: 's3', bookedAt: at(3) },
  { slotId: 'b1', studentUsername: 's4', bookedAt: at(4) },
  // s5 was freed from admin_a's slot and rebooked with admin_b.
  { slotId: 'a1', studentUsername: 's5', bookedAt: at(5) },
  { slotId: 'b1', studentUsername: 's5', bookedAt: at(6) },
]
const profiles = new Map([
  ['s1', profile({ final: present(55) })],
  ['s2', profile({ final: absent() })],
  ['s3', profile({ final: null })],
  ['s4', profile({ final: present(63) })],
  ['s5', profile({ final: present(48) })],
])
const mentorView = (mentor, date) =>
  buildMentorDistribution({ evaluation: final, slots, bookings, profiles, mentor, date })

test("a mentor's view counts only their students and splits absent from unmarked", () => {
  const view = mentorView('admin_a', ALL)
  assert.deepEqual((({ present: p, absent: a, unmarked: u }) => [p, a, u])(view), [1, 1, 1])
  assert.deepEqual(counts(view.bins), [0, 0, 0, 0, 0, 1, 0])
})

test('a rebooked student counts once, under their latest booking', () => {
  assert.equal(mentorView('admin_a', ALL).present, 1)
  assert.equal(mentorView('admin_b', ALL).present, 2)
  assert.equal(mentorView(ALL, ALL).present, 3)
})

test('the day filter narrows to that date', () => {
  const day = mentorView('admin_a', '2026-11-22')
  assert.deepEqual([day.present, day.absent, day.unmarked], [0, 0, 1])
  assert.equal(mentorView(ALL, '2026-11-21').present, 3)
})

test('the combined chart needs Present in both evaluations', () => {
  const directory = new Map([
    ['both', profile({ midPoint: present(40), final: present(60) })],
    ['onlyMid', profile({ midPoint: present(45), final: null })],
    ['absentFinal', profile({ midPoint: present(30), final: absent() })],
    ['nothing', profile({ midPoint: null, final: null })],
    ['both2', profile({ midPoint: present(50), final: present(70) })],
  ])
  const combined = buildCombinedDistribution({ evaluations: EVALUATIONS, profiles: directory })

  assert.equal(combined.maxTotal, 120)
  assert.deepEqual([combined.count, combined.missingOne, combined.absentInOne], [2, 1, 1])
  assert.equal(combined.bins.at(-1).count, 1)
  assert.equal(combined.bins[10].count, 1)
  assert.equal(combined.mean, 110)
})

test('the requester is listed first among mentors, and dates follow the mentor', () => {
  assert.deepEqual(
    mentorsFor(slots, 'admin_b').map((m) => m.username),
    ['admin_b', 'admin_a'],
  )
  assert.deepEqual(datesFor(slots, 'admin_b'), ['2026-11-21'])
  assert.deepEqual(datesFor(slots, ALL), ['2026-11-21', '2026-11-22'])
})

test('a bad evaluation or date is rejected before anything is read', async () => {
  await assert.rejects(getMarksDistribution('admin_a', { evaluationId: 'nope' }), {
    code: 'VALIDATION_ERROR',
  })
  await assert.rejects(getMarksDistribution('admin_a', { date: '21-11-2026' }), {
    code: 'VALIDATION_ERROR',
  })
})

test('Mid-Point totals use the 50-mark scale', () => {
  const view = buildMentorDistribution({
    evaluation: midPoint,
    slots,
    bookings: [{ slotId: 'a1', studentUsername: 's1', bookedAt: at(1) }],
    profiles: new Map([['s1', profile({ midPoint: present(50) })]]),
    mentor: ALL,
    date: ALL,
  })
  assert.equal(view.maxTotal, 50)
  assert.equal(view.bins.length, 5)
  assert.equal(view.bins.at(-1).count, 1)
})
