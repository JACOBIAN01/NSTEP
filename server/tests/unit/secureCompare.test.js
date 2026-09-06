import { test } from 'node:test'
import assert from 'node:assert/strict'
import { secureCompare } from '../../src/utils/secureCompare.js'

test('returns true for equal strings', () => {
  assert.equal(secureCompare('correct-horse', 'correct-horse'), true)
})

test('returns false for different strings', () => {
  assert.equal(secureCompare('correct-horse', 'wrong-horse'), false)
})

test('returns false when the strings have different lengths', () => {
  assert.equal(secureCompare('short', 'a-much-longer-value'), false)
})

test('returns false when either value is not a string', () => {
  assert.equal(secureCompare(undefined, 'anything'), false)
  assert.equal(secureCompare('anything', undefined), false)
  assert.equal(secureCompare(null, null), false)
})

test('is case-sensitive', () => {
  assert.equal(secureCompare('Secret', 'secret'), false)
})
