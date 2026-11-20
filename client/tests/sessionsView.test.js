import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ALL,
  defaultEvaluationId,
  defaultDate,
  summarize,
  studentMarkState,
  istDate,
} from '../src/lib/sessionsView.js'

const session = (date, evaluationId) => ({
  slot: { id: `${date}-${evaluationId}`, date, evaluationId },
})
const evaluations = [{ id: 'midPoint' }, { id: 'final' }]

test('the default evaluation is the one with the latest session', () => {
  const sessions = [
    session('2026-09-12', 'midPoint'),
    session('2026-11-21', 'final'),
    session('2026-10-01', 'midPoint'),
  ]

  assert.equal(defaultEvaluationId(sessions, evaluations), 'final')
})

test('with no sessions the default evaluation is the first one', () => {
  assert.equal(defaultEvaluationId([], evaluations), 'midPoint')
})

test('the list opens on today only when something is on today', () => {
  const sessions = [session('2026-11-21', 'final')]

  assert.equal(defaultDate(sessions, '2026-11-21'), '2026-11-21')
  assert.equal(defaultDate(sessions, '2026-11-20'), ALL)
})

test('statuses are counted for the given sessions only', () => {
  const statusById = new Map([
    ['a', 'ongoing'],
    ['b', 'unmarked'],
    ['c', 'unmarked'],
    ['d', 'done'],
  ])

  assert.deepEqual(summarize(statusById, ['a', 'b', 'c']), {
    ongoing: 1,
    next: 0,
    scheduled: 0,
    done: 0,
    unmarked: 2,
  })
})

test("a student's state appears only once the session has ended", () => {
  const present = { inDirectory: true, attendance: { final: 'Present' } }
  const absent = { inDirectory: true, attendance: { final: 'Absent' } }
  const missing = { inDirectory: true, attendance: { final: null, midPoint: 'Present' } }

  assert.equal(studentMarkState(present, 'final', 'ongoing'), null)
  assert.equal(studentMarkState(present, 'final', 'done'), 'present')
  assert.equal(studentMarkState(absent, 'final', 'done'), 'absent')
  assert.equal(
    studentMarkState(missing, 'final', 'unmarked'),
    'pending',
    'Mid-Point marks do not count',
  )
})

test('a student with no directory row has no state to show', () => {
  assert.equal(studentMarkState({ inDirectory: false }, 'final', 'done'), null)
})

test('instants convert to IST calendar dates', () => {
  assert.equal(istDate(Date.parse('2026-11-20T18:29:00Z')), '2026-11-20')
  assert.equal(istDate(Date.parse('2026-11-20T18:30:00Z')), '2026-11-21')
})
