import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMarksDraft, saveMarksDraft, marksDraftKey } from '../src/lib/marksDraft.js'

function memoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  }
}

const draft = { edits: { 's1:communication': '7' }, attendanceEdits: { s2: 'Absent' } }

test('a saved draft loads back for the same slot and evaluation', () => {
  const storage = memoryStorage()
  saveMarksDraft(storage, 'slot1', 'final', draft)
  assert.deepEqual(loadMarksDraft(storage, 'slot1', 'final'), draft)
})

test('drafts are kept apart per slot and per evaluation', () => {
  const storage = memoryStorage()
  saveMarksDraft(storage, 'slot1', 'final', draft)
  assert.deepEqual(loadMarksDraft(storage, 'slot1', 'midPoint'), { edits: {}, attendanceEdits: {} })
  assert.deepEqual(loadMarksDraft(storage, 'slot2', 'final'), { edits: {}, attendanceEdits: {} })
})

test('an empty draft removes the stored key', () => {
  const storage = memoryStorage()
  saveMarksDraft(storage, 'slot1', 'final', draft)
  saveMarksDraft(storage, 'slot1', 'final', { edits: {}, attendanceEdits: {} })
  assert.equal(storage.map.has(marksDraftKey('slot1', 'final')), false)
})

test('corrupt, missing or throwing storage reads as no draft', () => {
  const empty = { edits: {}, attendanceEdits: {} }
  const storage = memoryStorage()
  storage.setItem(marksDraftKey('slot1', 'final'), '{not json')
  assert.deepEqual(loadMarksDraft(storage, 'slot1', 'final'), empty)
  storage.setItem(marksDraftKey('slot1', 'final'), '[1,2]')
  assert.deepEqual(loadMarksDraft(storage, 'slot1', 'final'), empty)
  assert.deepEqual(loadMarksDraft(null, 'slot1', 'final'), empty)

  const throwing = {
    getItem: () => {
      throw new Error('blocked')
    },
    setItem: () => {
      throw new Error('blocked')
    },
    removeItem: () => {
      throw new Error('blocked')
    },
  }
  assert.deepEqual(loadMarksDraft(throwing, 'slot1', 'final'), empty)
  assert.doesNotThrow(() => saveMarksDraft(throwing, 'slot1', 'final', draft))
})
