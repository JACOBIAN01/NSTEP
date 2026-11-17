import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb } from '../helpers.js'

// The throttle only touches Mongo, never the credentials sheet, so its window
// and lock behaviour is asserted here rather than by driving real logins.
// Eight failed logins per case would mean dozens of live sheet reads a minute —
// the exact quota exhaustion this feature exists to prevent.
const { LoginAttempt } = await import('../../src/models/LoginAttempt.js')
const { assertNotLocked, recordFailure, clearFailures, MAX_FAILURES, WINDOW_MS, LOCK_MS } =
  await import('../../src/services/loginThrottle.js')

before(async () => {
  await connectTestDb()
  await LoginAttempt.syncIndexes()
})

beforeEach(async () => {
  await LoginAttempt.deleteMany({})
})

after(async () => {
  await LoginAttempt.deleteMany({})
  await disconnectTestDb()
})

const failMany = async (role, username, times) => {
  for (let i = 0; i < times; i += 1) await recordFailure(role, username)
}

async function locks(role, username) {
  try {
    await assertNotLocked(role, username)
    return null
  } catch (err) {
    return err
  }
}

test('an account is usable until the allowance is spent', async () => {
  await failMany('student', 'a', MAX_FAILURES - 1)

  assert.equal(await locks('student', 'a'), null, 'one failure short of the limit is not a lock')

  await recordFailure('student', 'a')
  const err = await locks('student', 'a')

  assert.equal(err?.statusCode, 429)
  assert.equal(err?.code, 'TOO_MANY_ATTEMPTS')
})

test('parallel failures are all counted, so a concurrent burst still trips the lock', async () => {
  // A read-then-write counter lets every parallel request read the same count
  // and write back the same +1 — the burst then never reaches the limit.
  await Promise.all(Array.from({ length: MAX_FAILURES }, () => recordFailure('student', 'burst')))

  const record = await LoginAttempt.findOne({ username: 'burst' })
  assert.equal(record.failures, MAX_FAILURES)
  assert.ok(await locks('student', 'burst'))
})

test('the lock message says how long to wait and nothing about the account', async () => {
  await failMany('student', 'a', MAX_FAILURES)
  const err = await locks('student', 'a')

  assert.match(err.message, /Too many failed attempts/)
  assert.match(err.message, /\d+ minute/, 'it must say how long to wait')
  assert.doesNotMatch(
    err.message,
    /exist|unknown|no such|invalid user|not found/i,
    'the message must not hint at whether the account is real',
  )
})

test('the lock is per account and per role', async () => {
  await failMany('student', 'shared', MAX_FAILURES)

  assert.ok(await locks('student', 'shared'))
  assert.equal(await locks('student', 'someone-else'), null, 'another account is unaffected')
  assert.equal(
    await locks('admin', 'shared'),
    null,
    'student and admin credentials are different sheets, so the keys are separate',
  )
})

test('case cannot sidestep a lock', async () => {
  await failMany('student', 'teststudent', MAX_FAILURES)

  assert.ok(await locks('student', 'TESTSTUDENT'))
  assert.ok(await locks('student', '  TestStudent  '), 'nor can surrounding whitespace')
})

test('a success clears the count, restoring the full allowance', async () => {
  await failMany('student', 'a', MAX_FAILURES - 1)
  await clearFailures('student', 'a')

  assert.equal(await LoginAttempt.countDocuments({ username: 'a' }), 0)

  await recordFailure('student', 'a')
  assert.equal(await locks('student', 'a'), null, 'the next failure must not trip an old count')
})

test('a lock releases once its cooldown passes', async () => {
  await failMany('student', 'a', MAX_FAILURES)
  assert.ok(await locks('student', 'a'))

  await LoginAttempt.updateOne({ username: 'a' }, { $set: { lockedUntil: new Date(Date.now() - 1000) } })

  assert.equal(await locks('student', 'a'), null)
})

test('failures outside the window restart the count rather than accumulating', async () => {
  await failMany('student', 'a', MAX_FAILURES - 1)

  // Two typos months apart must never add up to a lock.
  await LoginAttempt.updateOne(
    { username: 'a' },
    { $set: { firstFailedAt: new Date(Date.now() - WINDOW_MS - 1000) } },
  )

  await recordFailure('student', 'a')

  const record = await LoginAttempt.findOne({ username: 'a' })
  assert.equal(record.failures, 1)
  assert.equal(record.lockedUntil, null)
  assert.equal(await locks('student', 'a'), null)
})

test('a record outlives the window and any lock it could hold', async () => {
  await recordFailure('student', 'a')
  const record = await LoginAttempt.findOne({ username: 'a' })

  assert.ok(
    record.expiresAt.getTime() - Date.now() > LOCK_MS,
    'expiry must outlast a lock, or a TTL sweep would release an account early',
  )
})

test('the collection expires its own records, so no cleanup job is needed', async () => {
  const ttl = (await LoginAttempt.collection.indexes()).find((i) => i.expireAfterSeconds !== undefined)

  assert.ok(ttl)
  assert.deepEqual(ttl.key, { expiresAt: 1 })
})

test('a first failure on an unknown account is recorded like any other', async () => {
  // The key is the submitted username whether or not it exists, so the
  // endpoint cannot be used to tell real usernames from invented ones.
  await failMany('student', 'no-such-account', MAX_FAILURES)

  assert.ok(await locks('student', 'no-such-account'))
})
