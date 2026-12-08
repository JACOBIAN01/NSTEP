import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb } from '../helpers.js'

const { AdminConfig } = await import('../../src/models/AdminConfig.js')
const { findRevivas, revivaKey, withRevivaLimits } = await import('../../src/services/revivaService.js')

before(connectTestDb)
beforeEach(() => AdminConfig.deleteMany({}))

after(async () => {
  await AdminConfig.deleteMany({})
  await disconnectTestDb()
})

const freed = (studentUsername, evaluationId, previousAttendance, changedAt = new Date()) =>
  AdminConfig.create({
    type: 'booking_evaluation_freed',
    data: { studentUsername, evaluationId, previousAttendance },
    changedBy: 'some-admin',
    changedAt,
  })

const evaluation = (total) => ({ label: 'x', attendance: 'Present', absent: false, criteria: [], total, maxTotal: 70 })

test('only a student freed while absent is a re-viva, and the latest freeing time wins', async () => {
  await freed('alice', 'final', 'Absent', new Date('2026-12-01T00:00:00Z'))
  await freed('alice', 'final', 'Absent', new Date('2026-12-05T00:00:00Z'))
  await freed('bob', 'final', 'Present')
  await freed('carol', 'final', null)

  const revivas = await findRevivas(['alice', 'bob', 'carol'])

  assert.deepEqual([...revivas.keys()], [revivaKey('alice', 'final')])
  assert.equal(revivas.get(revivaKey('alice', 'final')).toISOString(), '2026-12-05T00:00:00.000Z')
  assert.equal((await findRevivas(['alice'], 'midPoint')).size, 0, 'narrowed to one evaluation')
})

test('a Final re-viva profile is out of 50 and flagged; other evaluations are untouched', async () => {
  await freed('alice', 'final', 'Absent')

  const profile = await withRevivaLimits({
    userId: 'alice',
    evaluations: { midPoint: evaluation(40), final: evaluation(45) },
  })

  assert.deepEqual(profile.revivas, { final: { maxTotal: 50 } })
  assert.equal(profile.evaluations.final.maxTotal, 50)
  assert.equal(profile.evaluations.final.reviva, true)
  assert.equal(profile.evaluations.midPoint.maxTotal, 70, 'not a re-viva, so left as it was')
  assert.equal(profile.evaluations.midPoint.reviva, undefined)
})

test('a held or unmarked re-viva evaluation stays null but is still named', async () => {
  await freed('alice', 'final', 'Absent')

  const profile = await withRevivaLimits({ userId: 'alice', evaluations: { midPoint: null, final: null } })

  assert.equal(profile.evaluations.final, null)
  assert.deepEqual(profile.revivas, { final: { maxTotal: 50 } })
})
