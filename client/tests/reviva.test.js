import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluationToMark } from '../src/lib/reviva.js'

const reviva = { evaluationId: 'final', maxTotal: 50, freedAt: '2026-12-10T05:00:00.000Z' }
const firstAttempt = { absent: true, markedAt: '2026-12-06T05:00:00.000Z' }
const revivaResult = { absent: false, markedAt: '2026-12-12T05:00:00.000Z' }

test('a re-viva card ignores the first attempt recorded before it was freed', () => {
  assert.equal(evaluationToMark(firstAttempt, reviva), null)
})

test('a re-viva card shows marks entered after it was freed', () => {
  assert.equal(evaluationToMark(revivaResult, reviva), revivaResult)
})

test('a normal card always shows what is recorded', () => {
  assert.equal(evaluationToMark(firstAttempt, null), firstAttempt)
  assert.equal(evaluationToMark(null, reviva), null)
})
