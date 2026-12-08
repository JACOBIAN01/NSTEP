import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EVALUATIONS,
  ATTENDANCE,
  getEvaluation,
  totalMarksFor,
  columnSpanFor,
  CRITERIA_COUNT,
} from '../../src/config/rubrics.js'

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

const index = (column) => column.charCodeAt(0) - 'A'.charCodeAt(0)

test('every column an evaluation needs is named, none computed', () => {
  for (const evaluation of EVALUATIONS) {
    assert.deepEqual(
      Object.keys(evaluation.columns).sort(),
      ['attendance', 'firstCriterion', 'link', 'markedAt', 'total'],
      `${evaluation.id} must name each of its column positions`,
    )
  }
})

test("an evaluation's columns are contiguous, so one write covers the block", () => {
  for (const evaluation of EVALUATIONS) {
    const { attendance, firstCriterion, total, markedAt } = evaluation.columns

    assert.equal(
      index(firstCriterion),
      index(attendance) + 1,
      'attendance sits immediately before the criteria it qualifies',
    )
    assert.equal(
      index(total),
      index(firstCriterion) + evaluation.criteria.length,
      'the total follows the last criterion',
    )
    assert.equal(index(markedAt), index(total) + 1, 'the timestamp follows the total')
  }
})

test('the two evaluations never overlap, and neither reaches the identity columns', () => {
  const [midPoint, final] = EVALUATIONS.map(columnSpanFor)

  // A:D is the admin-owned identity block. A marks write that reached it would
  // corrupt the directory rather than a mark (database.md rule 8).
  assert.ok(index(midPoint.first) > index('D'), 'the first block must start past the identity columns')
  assert.ok(
    index(final.first) > index(midPoint.last),
    'the final block must begin after the mid-point block ends, or one review overwrites the other',
  )
})

test('a block is attendance, five criteria, the total, then the timestamp', () => {
  for (const evaluation of EVALUATIONS) {
    const { first, last } = columnSpanFor(evaluation)
    assert.equal(index(last) - index(first) + 1, evaluation.criteria.length + 3)
  }
})

test("a link column never falls inside either evaluation's marks span", () => {
  // The whole reason linkColumnFor() is kept separate from columnSpanFor(): a
  // marks write must never be able to reach U/V, and a submission-link write
  // must never be able to reach E:L or M:T.
  const spans = EVALUATIONS.map(columnSpanFor)

  for (const evaluation of EVALUATIONS) {
    const linkIndex = index(evaluation.columns.link)

    for (const span of spans) {
      assert.ok(
        linkIndex < index(span.first) || linkIndex > index(span.last),
        `${evaluation.id}'s link column must not fall inside a marks span`,
      )
    }
  }
})

test('attendance has exactly two recordable values', () => {
  // Empty is a third state — not yet recorded — and is deliberately not one of
  // these, so a blank cell can never read as "present".
  assert.deepEqual(Object.values(ATTENDANCE).sort(), ['Absent', 'Present'])
})

test('an unknown evaluation id resolves to null rather than throwing', () => {
  assert.equal(getEvaluation('nope'), null)
  assert.equal(getEvaluation(undefined), null)
})

test('a Final re-viva is out of 50; Mid-Point has no deduction', async () => {
  const { revivaMaxTotal } = await import('../../src/services/revivaService.js')

  assert.equal(revivaMaxTotal(getEvaluation('final')), 50)
  assert.equal(revivaMaxTotal(getEvaluation('midPoint')), 50)
})
