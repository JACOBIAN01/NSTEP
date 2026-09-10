import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb } from '../helpers.js'

const { MarksRelease } = await import('../../src/models/MarksRelease.js')
const { getReleaseMap, setReleaseState, setReleaseStateForUsernames, filterReleasedEvaluations } =
  await import('../../src/services/marksReleaseService.js')

before(connectTestDb)

beforeEach(async () => {
  await MarksRelease.deleteMany({})
})

after(async () => {
  await MarksRelease.deleteMany({})
  await disconnectTestDb()
})

test('a student with nothing toggled reads as fully on hold, not an error', async () => {
  const map = await getReleaseMap(['never-toggled'])
  assert.deepEqual(map.get('never-toggled'), { midPoint: false, final: false })
})

test('an empty list of usernames returns an empty map without querying', async () => {
  const map = await getReleaseMap([])
  assert.equal(map.size, 0)
})

test('releasing one evaluation leaves the other on hold', async () => {
  await setReleaseState('alice', 'midPoint', true, 'admin-a')

  const map = await getReleaseMap(['alice'])
  assert.deepEqual(map.get('alice'), { midPoint: true, final: false })
})

test('toggling twice updates in place rather than creating a second document', async () => {
  await setReleaseState('alice', 'midPoint', true, 'admin-a')
  await setReleaseState('alice', 'midPoint', false, 'admin-a')

  assert.equal(await MarksRelease.countDocuments({ studentUsername: 'alice', evaluationId: 'midPoint' }), 1)
  assert.equal((await getReleaseMap(['alice'])).get('alice').midPoint, false)
})

test('an unrecognised evaluationId is rejected', async () => {
  await assert.rejects(
    () => setReleaseState('alice', 'not-a-real-evaluation', true, 'admin-a'),
    (err) => err.statusCode === 400 && err.code === 'VALIDATION_ERROR',
  )
})

test('each student\'s release state is independent of another\'s', async () => {
  await setReleaseState('alice', 'midPoint', true, 'admin-a')
  await setReleaseState('bob', 'final', true, 'admin-a')

  const map = await getReleaseMap(['alice', 'bob'])
  assert.deepEqual(map.get('alice'), { midPoint: true, final: false })
  assert.deepEqual(map.get('bob'), { midPoint: false, final: true })
})

test('setReleaseStateForUsernames releases several students in one call', async () => {
  await setReleaseStateForUsernames(['alice', 'bob', 'carol'], 'midPoint', true, 'admin-a')

  const map = await getReleaseMap(['alice', 'bob', 'carol'])
  assert.equal(map.get('alice').midPoint, true)
  assert.equal(map.get('bob').midPoint, true)
  assert.equal(map.get('carol').midPoint, true)
})

test('setReleaseStateForUsernames only touches the evaluation it was given', async () => {
  await setReleaseStateForUsernames(['alice'], 'midPoint', true, 'admin-a')

  assert.deepEqual(await getReleaseMap(['alice']).then((m) => m.get('alice')), {
    midPoint: true,
    final: false,
  })
})

test('setReleaseStateForUsernames updates in place rather than duplicating documents', async () => {
  await setReleaseStateForUsernames(['alice', 'bob'], 'midPoint', true, 'admin-a')
  await setReleaseStateForUsernames(['alice', 'bob'], 'midPoint', false, 'admin-a')

  assert.equal(await MarksRelease.countDocuments({ evaluationId: 'midPoint' }), 2)
  const map = await getReleaseMap(['alice', 'bob'])
  assert.equal(map.get('alice').midPoint, false)
  assert.equal(map.get('bob').midPoint, false)
})

test('setReleaseStateForUsernames rejects an unrecognised evaluationId', async () => {
  await assert.rejects(
    () => setReleaseStateForUsernames(['alice'], 'not-a-real-evaluation', true, 'admin-a'),
    (err) => err.statusCode === 400 && err.code === 'VALIDATION_ERROR',
  )
})

test('setReleaseStateForUsernames no-ops on an empty list', async () => {
  await setReleaseStateForUsernames([], 'midPoint', true, 'admin-a')
  assert.equal(await MarksRelease.countDocuments({}), 0)
})

test('filterReleasedEvaluations nulls out anything not released', () => {
  const evaluations = { midPoint: { total: 45 }, final: { total: 40 } }

  const filtered = filterReleasedEvaluations(evaluations, { midPoint: true, final: false })

  assert.deepEqual(filtered.midPoint, { total: 45 })
  assert.equal(filtered.final, null)
})

test('filterReleasedEvaluations nulls out everything when release state is missing entirely', () => {
  const evaluations = { midPoint: { total: 45 }, final: { total: 40 } }

  const filtered = filterReleasedEvaluations(evaluations, undefined)

  assert.equal(filtered.midPoint, null)
  assert.equal(filtered.final, null)
})
