import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseProfileRow, validateScores, marksUpdateFor } from '../../src/services/studentDirectoryService.js'
import { getEvaluation } from '../../src/config/rubrics.js'
import { AppError } from '../../src/utils/AppError.js'

// No network here on purpose. These assert the parsing, validation and range
// arithmetic — the parts that would silently corrupt the directory. The live
// round trip is covered once, over HTTP, in tests/integration/studentDirectory.test.js.

const midPoint = getEvaluation('midPoint')
const final = getEvaluation('final')

// A:D identity, E:I mid-point criteria, J:K total + timestamp, L:P final
// criteria, Q:R total + timestamp.
function row({ identity = ['1777481', '2024-B-1', 'Aaditya', 'a@x.test'], mid = [], fin = [] } = {}) {
  const cells = [...identity]
  cells.length = 4
  for (let i = 0; i < 7; i += 1) cells[4 + i] = mid[i] ?? ''
  for (let i = 0; i < 7; i += 1) cells[11 + i] = fin[i] ?? ''
  return cells
}

function fullScores(value) {
  return {
    presentationContent: value,
    communication: value,
    workValidation: value,
    learningProgress: value,
    contribution: value,
  }
}

function assertAppError(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof AppError, `expected AppError, got ${err?.name}`)
    assert.equal(err.code, code)
    return true
  })
}

test('parses the identity columns', () => {
  const profile = parseProfileRow(row())

  assert.equal(profile.userId, '1777481')
  assert.equal(profile.enrollmentNo, '2024-B-1')
  assert.equal(profile.name, 'Aaditya')
  assert.equal(profile.email, 'a@x.test')
})

test('trims whitespace out of sheet cells', () => {
  const profile = parseProfileRow(row({ identity: ['  1777481 ', ' 2024-B-1', 'Aaditya  ', ' a@x.test '] }))

  assert.equal(profile.userId, '1777481')
  assert.equal(profile.name, 'Aaditya')
})

test('an evaluation with no marks reads as null, not as zeroes', () => {
  const profile = parseProfileRow(row())

  assert.equal(profile.evaluations.midPoint, null)
  assert.equal(profile.evaluations.final, null)
})

test('a genuine zero is not mistaken for unmarked', () => {
  const profile = parseProfileRow(row({ mid: ['0', '0', '0', '0', '0', '0', '2026-01-01T00:00:00.000Z'] }))

  assert.notEqual(profile.evaluations.midPoint, null, 'all-zero marks are still marks')
  assert.equal(profile.evaluations.midPoint.total, 0)
})

test('reads each evaluation from its own columns', () => {
  const profile = parseProfileRow(
    row({
      mid: ['9', '8', '7', '6', '5', '35', '2026-01-01T00:00:00.000Z'],
      fin: ['15', '10', '15', '14', '13', '67', '2026-02-01T00:00:00.000Z'],
    }),
  )

  assert.equal(profile.evaluations.midPoint.total, 35)
  assert.equal(profile.evaluations.midPoint.maxTotal, 50)
  assert.equal(profile.evaluations.final.total, 67)
  assert.equal(profile.evaluations.final.maxTotal, 70)
})

test('a marked mid-point does not imply a marked final', () => {
  const profile = parseProfileRow(row({ mid: ['5', '5', '5', '5', '5', '25', 'x'] }))

  assert.equal(profile.evaluations.midPoint.total, 25)
  assert.equal(profile.evaluations.final, null)
})

test('each criterion carries its own label and max so a profile renders alone', () => {
  const profile = parseProfileRow(row({ fin: ['15', '10', '15', '15', '15', '70', 'x'] }))
  const [first] = profile.evaluations.final.criteria

  assert.equal(first.key, 'presentationContent')
  assert.equal(first.label, 'Presentation content')
  assert.equal(first.max, 15, 'the final review scores this criterion out of 15, not 10')
  assert.equal(first.score, 15)
})

test('recomputes the total when the stored one is missing or unparseable', () => {
  const blank = parseProfileRow(row({ mid: ['9', '8', '7', '6', '5', '', 'x'] }))
  assert.equal(blank.evaluations.midPoint.total, 35)

  const garbage = parseProfileRow(row({ mid: ['9', '8', '7', '6', '5', 'n/a', 'x'] }))
  assert.equal(garbage.evaluations.midPoint.total, 35)
})

test('tolerates a short row, since Sheets omits trailing empty cells', () => {
  const profile = parseProfileRow(['1777481', '2024-B-1', 'Aaditya', 'a@x.test'])

  assert.equal(profile.userId, '1777481')
  assert.equal(profile.evaluations.midPoint, null)
})

test('validateScores returns the scores in criterion order, not object order', () => {
  const scrambled = {
    contribution: 5,
    presentationContent: 1,
    learningProgress: 4,
    communication: 2,
    workValidation: 3,
  }

  assert.deepEqual(validateScores(midPoint, scrambled), [1, 2, 3, 4, 5])
})

test('validateScores enforces each evaluation own maximum', () => {
  // 15 is valid for the final review's first criterion and invalid for the
  // mid-point's — the whole reason the maxima live in the rubric config.
  assert.deepEqual(validateScores(final, { ...fullScores(10), presentationContent: 15 }).at(0), 15)
  assertAppError(() => validateScores(midPoint, { ...fullScores(5), presentationContent: 15 }), 'VALIDATION_ERROR')
})

test('validateScores rejects non-integers, negatives, blanks and missing criteria', () => {
  assertAppError(() => validateScores(midPoint, { ...fullScores(5), communication: 7.5 }), 'VALIDATION_ERROR')
  assertAppError(() => validateScores(midPoint, { ...fullScores(5), communication: -1 }), 'VALIDATION_ERROR')
  assertAppError(() => validateScores(midPoint, { ...fullScores(5), communication: '' }), 'VALIDATION_ERROR')
  assertAppError(() => validateScores(midPoint, { ...fullScores(5), communication: '8' }), 'VALIDATION_ERROR')
  assertAppError(() => validateScores(midPoint, { presentationContent: 5 }), 'VALIDATION_ERROR')
  assertAppError(() => validateScores(midPoint, undefined), 'VALIDATION_ERROR')
})

test('a boundary score of exactly the maximum is accepted', () => {
  assert.deepEqual(validateScores(midPoint, fullScores(10)), [10, 10, 10, 10, 10])
  assert.deepEqual(validateScores(midPoint, fullScores(0)), [0, 0, 0, 0, 0])
})

test('the update range covers this evaluation own seven columns and no others', () => {
  const mid = marksUpdateFor(midPoint, 42, fullScores(10), 'STAMP')
  const fin = marksUpdateFor(final, 42, fullScores(10), 'STAMP')

  assert.equal(mid.range, 'Students!E42:K42')
  assert.equal(fin.range, 'Students!L42:R42')
})

test('the update range never reaches the identity columns', () => {
  for (const evaluation of [midPoint, final]) {
    const { range } = marksUpdateFor(evaluation, 2, fullScores(1), 'STAMP')
    const startColumn = range.split('!')[1][0]

    assert.ok(startColumn >= 'E', `${range} must start at or after column E, never A:D`)
  }
})

test('the update writes five scores, then the total, then the timestamp', () => {
  const { values } = marksUpdateFor(
    midPoint,
    7,
    { presentationContent: 9, communication: 8, workValidation: 7, learningProgress: 6, contribution: 5 },
    'STAMP',
  )

  assert.deepEqual(values, [[9, 8, 7, 6, 5, 35, 'STAMP']])
})

test('the total is computed, never taken from the caller', () => {
  const { values } = marksUpdateFor(final, 7, { ...fullScores(10), presentationContent: 15 }, 'STAMP')
  const row = values[0]

  assert.equal(row.at(-2), 55, '15 + 10 + 10 + 10 + 10')
  assert.equal(
    row.length,
    7,
    'a caller-supplied extra field must not widen the row and shift the timestamp',
  )
})

test('an invalid score builds no update at all', () => {
  assertAppError(() => marksUpdateFor(midPoint, 7, { ...fullScores(5), contribution: 99 }), 'VALIDATION_ERROR')
})

const oneCriterion = [{ key: 'k', label: 'K', max: 5 }]

test('a column outside A-Z is refused rather than silently misread', () => {
  // "AA" would otherwise parse as "A" and target the identity block instead.
  const bogus = {
    id: 'bogus',
    criteria: oneCriterion,
    columns: { firstCriterion: 'AA', total: 'AB', markedAt: 'AC' },
  }

  assert.throws(() => marksUpdateFor(bogus, 2, { k: 1 }), /need widening/)
})

test('an inverted column span is refused before it becomes a write range', () => {
  const inverted = {
    id: 'inverted',
    criteria: oneCriterion,
    columns: { firstCriterion: 'R', total: 'S', markedAt: 'E' },
  }

  assert.throws(() => marksUpdateFor(inverted, 2, { k: 1 }), /inverted column span/)
})
