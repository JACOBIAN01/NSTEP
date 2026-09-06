import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EVALUATIONS, getEvaluation, totalMarksFor, CRITERIA_COUNT } from '../../src/config/rubrics.js'

test('both evaluations score the same five criteria', () => {
  assert.equal(CRITERIA_COUNT, 5)

  const [midPoint, final] = EVALUATIONS
  assert.deepEqual(
    midPoint.criteria.map((c) => c.key),
    final.criteria.map((c) => c.key),
    'the criteria are the same set; only the maxima differ',
  )
})

test('the maxima add up to the marks each review is worth', () => {
  assert.equal(totalMarksFor(getEvaluation('midPoint')), 50)
  assert.equal(totalMarksFor(getEvaluation('final')), 70)
})

test('the two evaluations really do use different maxima', () => {
  assert.deepEqual(
    getEvaluation('midPoint').criteria.map((c) => c.max),
    [10, 10, 10, 10, 10],
  )
  assert.deepEqual(
    getEvaluation('final').criteria.map((c) => c.max),
    [15, 10, 15, 15, 15],
  )
})

test('each evaluation occupies its own seven columns on the Students tab', () => {
  // Five criteria, then the total, then the marked-at timestamp. The ranges
  // must not overlap, or one review would overwrite the other.
  assert.equal(getEvaluation('midPoint').firstColumn, 'E')
  assert.equal(getEvaluation('final').firstColumn, 'L')

  const gap = 'L'.charCodeAt(0) - 'E'.charCodeAt(0)
  assert.equal(gap, 7, 'the mid-point block must end before the final block begins')
})

test('an unknown evaluation id resolves to null rather than throwing', () => {
  assert.equal(getEvaluation('nope'), null)
  assert.equal(getEvaluation(undefined), null)
})
