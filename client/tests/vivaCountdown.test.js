import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  countdownStateFor,
  formatRemaining,
  tickIntervalFor,
  LIVE_WINDOW_MS,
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

test('remaining time reads coarsely above a minute and precisely below it', () => {
  assert.equal(formatRemaining(43_000), '43s')
  assert.equal(formatRemaining(59_000), '59s')
  // Rounded up to a full minute, so it reads as 1m rather than a stray 60s.
  assert.equal(formatRemaining(59_999), '1m')
  assert.equal(formatRemaining(60_000), '1m')
  assert.equal(formatRemaining(14 * 60_000), '14m')
  assert.equal(formatRemaining(74 * 60_000), '1h 14m')
  assert.equal(formatRemaining(0), '0s')
  assert.equal(formatRemaining(-5_000), '0s')
})

test('a finished or underivable window holds no timer open', () => {
  assert.equal(tickIntervalFor({ phase: 'elapsed', remainingMs: 0 }), null)
  assert.equal(tickIntervalFor({ phase: 'unknown', remainingMs: 0 }), null)
})

test('ticking is per-second only in the final minute', () => {
  assert.equal(tickIntervalFor({ phase: 'soon', remainingMs: 60_000 }), 1_000)
  assert.equal(tickIntervalFor({ phase: 'soon', remainingMs: 60_001 }), 15_000)
  assert.equal(tickIntervalFor({ phase: 'scheduled', remainingMs: LIVE_WINDOW_MS * 2 }), 60_000)
  assert.equal(tickIntervalFor({ phase: 'open', remainingMs: 30_000 }), 15_000)
})
