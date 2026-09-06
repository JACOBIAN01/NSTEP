import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  countdownStateFor,
  formatRemaining,
  tickIntervalFor,
  LIVE_WINDOW_MS,
  PRECISE_WINDOW_MS,
} from '../src/lib/vivaCountdown.js'

const START = Date.parse('2026-09-06T04:30:00.000Z') // 10:00 IST
const END = Date.parse('2026-09-06T04:42:00.000Z') // 10:12 IST
const viva = { startsAt: '2026-09-06T04:30:00.000Z', endsAt: '2026-09-06T04:42:00.000Z' }

test('a window more than two hours away does not tick', () => {
  const state = countdownStateFor(viva, START - LIVE_WINDOW_MS - 1)

  assert.equal(state.phase, 'scheduled')
})

test('the two-hour boundary belongs to the counting state', () => {
  assert.equal(countdownStateFor(viva, START - LIVE_WINDOW_MS).phase, 'soon')
})

test('the moment the window opens is open, not soon', () => {
  assert.equal(countdownStateFor(viva, START - 1).phase, 'soon')
  assert.equal(countdownStateFor(viva, START).phase, 'open')
})

test('the moment the window ends is elapsed, not open', () => {
  assert.equal(countdownStateFor(viva, END - 1).phase, 'open')
  assert.equal(countdownStateFor(viva, END).phase, 'elapsed')
})

test('remaining time counts down to the start while pending', () => {
  assert.equal(countdownStateFor(viva, START - 90_000).remainingMs, 90_000)
})

test('a missing or unparseable window yields no countdown at all', () => {
  assert.equal(countdownStateFor(undefined, START).phase, 'unknown')
  assert.equal(countdownStateFor({}, START).phase, 'unknown')
  assert.equal(countdownStateFor({ startsAt: 'nonsense', endsAt: null }, START).phase, 'unknown')
})

test('under a minute, remaining time is seconds alone', () => {
  assert.equal(formatRemaining(43_000), '43s')
  assert.equal(formatRemaining(59_000), '59s')
  // Rounded up to a full minute, so it reads as 1m 00s rather than a stray 60s.
  assert.equal(formatRemaining(59_999), '1m 00s')
  assert.equal(formatRemaining(0), '0s')
  assert.equal(formatRemaining(-5_000), '0s')
})

test('inside the last quarter hour, seconds are shown beside minutes', () => {
  assert.equal(formatRemaining(60_000), '1m 00s')
  assert.equal(formatRemaining(92_000), '1m 32s')
  assert.equal(formatRemaining(14 * 60_000 + 32_000), '14m 32s')
  assert.equal(formatRemaining(PRECISE_WINDOW_MS), '15m 00s')
})

test('beyond the last quarter hour, seconds are dropped', () => {
  // Minutes floor throughout, so a second past the boundary still reads 15m —
  // it gains its seconds a moment later rather than rounding up to 16m.
  assert.equal(formatRemaining(PRECISE_WINDOW_MS + 1_000), '15m')
  assert.equal(formatRemaining(42 * 60_000), '42m')
  assert.equal(formatRemaining(74 * 60_000), '1h 14m')
})

test('a finished or underivable window holds no timer open', () => {
  assert.equal(tickIntervalFor({ phase: 'elapsed', remainingMs: 0 }), null)
  assert.equal(tickIntervalFor({ phase: 'unknown', remainingMs: 0 }), null)
})

test('ticking goes per-second exactly when seconds are on screen', () => {
  assert.equal(tickIntervalFor({ phase: 'soon', remainingMs: 60_000 }), 1_000)
  assert.equal(tickIntervalFor({ phase: 'soon', remainingMs: PRECISE_WINDOW_MS }), 1_000)
  assert.equal(tickIntervalFor({ phase: 'soon', remainingMs: PRECISE_WINDOW_MS + 1 }), 15_000)
  assert.equal(tickIntervalFor({ phase: 'scheduled', remainingMs: LIVE_WINDOW_MS * 2 }), 60_000)
  assert.equal(tickIntervalFor({ phase: 'open', remainingMs: 30_000 }), 15_000)
})
