import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  statusesFor,
  statusTickIntervalFor,
  markedStateOfSession,
  isTerminal,
  STATUS_LABELS,
  NEAR_BOUNDARY_MS,
  FINE_TICK_MS,
  COARSE_TICK_MS,
} from '../src/lib/sessionStatus.js'

const T0 = Date.parse('2026-09-06T04:30:00.000Z') // 10:00 IST
const HOUR = 60 * 60 * 1000

// An item starting `offsetMs` from T0 and running an hour.
function item(id, offsetMs, marked = null) {
  return {
    id,
    startsAt: new Date(T0 + offsetMs).toISOString(),
    endsAt: new Date(T0 + offsetMs + HOUR).toISOString(),
    marked,
  }
}

const statuses = (items, now) => statusesFor(items, now).byId

test('an item whose window contains now is ongoing', () => {
  assert.equal(statuses([item('a', 0)], T0 + 20 * 60_000).get('a'), 'ongoing')
})

test('two overlapping items are both ongoing', () => {
  // Quarter-hour starts mean 10:00 and 10:15 can both be released and both run.
  const byId = statuses([item('ten', 0), item('quarterPast', 15 * 60_000)], T0 + 20 * 60_000)

  assert.equal(byId.get('ten'), 'ongoing')
  assert.equal(byId.get('quarterPast'), 'ongoing')
})

test('exactly one upcoming item is next, and it is the earliest', () => {
  const byId = statuses([item('third', 3 * HOUR), item('first', HOUR), item('second', 2 * HOUR)], T0 - 1)

  assert.equal(byId.get('first'), 'next')
  assert.equal(byId.get('second'), 'scheduled')
  assert.equal(byId.get('third'), 'scheduled')
})

test('a tie on start time is broken by id, whatever order the items arrive in', () => {
  const forwards = statuses([item('bbb', HOUR), item('aaa', HOUR)], T0)
  const backwards = statuses([item('aaa', HOUR), item('bbb', HOUR)], T0)

  assert.equal(forwards.get('aaa'), 'next')
  assert.equal(backwards.get('aaa'), 'next')
  assert.equal(forwards.get('bbb'), 'scheduled')
})

test('an ongoing item does not suppress next', () => {
  const byId = statuses([item('live', 0), item('later', 2 * HOUR)], T0 + 10 * 60_000)

  assert.equal(byId.get('live'), 'ongoing')
  assert.equal(byId.get('later'), 'next')
})

test('an elapsed item is done, or unmarked when its marks are missing', () => {
  const now = T0 + 2 * HOUR

  assert.equal(statuses([item('a', 0, true)], now).get('a'), 'done')
  assert.equal(statuses([item('a', 0, false)], now).get('a'), 'unmarked')
  assert.equal(statuses([item('a', 0, null)], now).get('a'), 'done', 'nothing markable is not a debt')
})

test('the boundaries survive the mapping', () => {
  // Start is inclusive, end exclusive — inherited from countdownStateFor.
  assert.equal(statuses([item('a', 0)], T0 - 1).get('a'), 'next')
  assert.equal(statuses([item('a', 0)], T0).get('a'), 'ongoing')
  assert.equal(statuses([item('a', 0)], T0 + HOUR - 1).get('a'), 'ongoing')
  assert.equal(statuses([item('a', 0)], T0 + HOUR).get('a'), 'done')
})

test('an unparseable window is unknown and is never chosen as next', () => {
  const broken = { id: 'broken', startsAt: null, endsAt: null, marked: null }
  const byId = statuses([broken, item('real', HOUR)], T0)

  assert.equal(byId.get('broken'), 'unknown')
  assert.equal(byId.get('real'), 'next')

  assert.equal(statuses([broken], T0).get('broken'), 'unknown', 'even as the only item')
})

test('an empty list yields nothing to render and nothing to watch', () => {
  const result = statusesFor([], T0)

  assert.equal(result.byId.size, 0)
  assert.equal(result.nextBoundaryMs, null)
  assert.equal(statusTickIntervalFor(result), null)
})

test('the next boundary is the soonest future edge, start or end', () => {
  // The live item's end (40 min away) beats the later item's start (2h away).
  const result = statusesFor([item('live', 0), item('later', 2 * HOUR)], T0 + 20 * 60_000)

  assert.equal(result.nextBoundaryMs, 40 * 60_000)
})

test('a day that is over holds no timer open', () => {
  const result = statusesFor([item('a', 0, true), item('b', HOUR, false)], T0 + 5 * HOUR)

  assert.equal(result.nextBoundaryMs, null)
  assert.equal(statusTickIntervalFor(result), null)
})

test('ticking is fine only near a boundary', () => {
  assert.equal(statusTickIntervalFor({ nextBoundaryMs: NEAR_BOUNDARY_MS }), FINE_TICK_MS)
  assert.equal(statusTickIntervalFor({ nextBoundaryMs: NEAR_BOUNDARY_MS + 1 }), COARSE_TICK_MS)
  assert.equal(statusTickIntervalFor({ nextBoundaryMs: 1_000 }), FINE_TICK_MS)
})

test('every renderable status has a label, and terminal ones cannot change', () => {
  for (const status of ['ongoing', 'next', 'scheduled', 'done', 'unmarked']) {
    assert.ok(STATUS_LABELS[status], `${status} needs a word, since colour alone is not allowed`)
  }

  assert.ok(isTerminal('done') && isTerminal('unmarked') && isTerminal('unknown'))
  assert.ok(!isTerminal('ongoing') && !isTerminal('next') && !isTerminal('scheduled'))
})

const sessionOf = (...students) => ({ students })
const student = (inDirectory, midPoint) => ({ inDirectory, marked: { midPoint, final: false } })

test('a session is marked only when every markable student has marks', () => {
  assert.equal(markedStateOfSession(sessionOf(student(true, true), student(true, true)), 'midPoint'), true)
  assert.equal(markedStateOfSession(sessionOf(student(true, true), student(true, false)), 'midPoint'), false)
})

test('a student with no directory row cannot hold a session in debt', () => {
  // Marks have nowhere to be written for them, so they are excluded entirely.
  assert.equal(markedStateOfSession(sessionOf(student(true, true), student(false, false)), 'midPoint'), true)
})

test('a session with nothing markable at all is not a debt either', () => {
  assert.equal(markedStateOfSession(sessionOf(student(false, false)), 'midPoint'), null)
  assert.equal(markedStateOfSession(sessionOf(), 'midPoint'), null)
})

test('marked state follows the selected evaluation', () => {
  const session = sessionOf(student(true, true))

  assert.equal(markedStateOfSession(session, 'midPoint'), true)
  assert.equal(markedStateOfSession(session, 'final'), false, 'the other review is still outstanding')
})

test('before an evaluation is chosen nothing is judged unmarked', () => {
  assert.equal(markedStateOfSession(sessionOf(student(true, false)), ''), null)
})
