import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collectSlotIds, countNewSlots } from '../src/lib/slotNotifications.js'

function group(date, slotIds) {
  return { date, slots: slotIds.map((id) => ({ id })) }
}

test('collectSlotIds returns an empty set for no groups', () => {
  assert.deepEqual(collectSlotIds([]), new Set())
})

test('collectSlotIds gathers ids across multiple dates', () => {
  const ids = collectSlotIds([group('2026-09-12', ['a', 'b']), group('2026-09-13', ['c'])])
  assert.deepEqual(ids, new Set(['a', 'b', 'c']))
})

test('countNewSlots is zero when every id is already known', () => {
  const known = new Set(['a', 'b'])
  assert.equal(countNewSlots([group('2026-09-12', ['a', 'b'])], known), 0)
})

test('countNewSlots counts only ids missing from knownIds', () => {
  const known = new Set(['a'])
  const latest = [group('2026-09-12', ['a', 'b']), group('2026-09-13', ['c'])]
  assert.equal(countNewSlots(latest, known), 2)
})

test('countNewSlots does not double-count a repeated id across dates', () => {
  const known = new Set()
  const latest = [group('2026-09-12', ['a']), group('2026-09-13', ['a'])]
  assert.equal(countNewSlots(latest, known), 1)
})
