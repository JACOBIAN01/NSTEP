import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { startTestServer, apiRequest, disconnectTestDb, TEST_ADMIN } from '../helpers.js'

// Only that the throttle is wired into both routes. The window and lock
// behaviour itself is covered in tests/unit/loginThrottle.test.js, against
// Mongo alone — driving it through real logins here would mean dozens of live
// credential-sheet reads a minute, which is the quota exhaustion this feature
// exists to prevent.
const { LoginAttempt } = await import('../../src/models/LoginAttempt.js')
const { recordFailure, MAX_FAILURES } = await import('../../src/services/loginThrottle.js')

let server

before(async () => {
  server = await startTestServer()
})

beforeEach(async () => {
  await LoginAttempt.deleteMany({})
})

after(async () => {
  await LoginAttempt.deleteMany({})
  await server.close()
  await disconnectTestDb()
})

const login = (path, body) =>
  apiRequest(server.baseUrl, path, { method: 'POST', body: JSON.stringify(body) })

async function lock(role, username) {
  for (let i = 0; i < MAX_FAILURES; i += 1) await recordFailure(role, username)
}

test('a locked student is refused even with the correct password', async () => {
  await lock('student', 'teststudent')

  const res = await login('/auth/login', { username: 'teststudent', password: 'Test@1234' })

  assert.equal(res.status, 429)
  assert.equal(res.data.error.code, 'TOO_MANY_ATTEMPTS')
  assert.equal(res.cookie, null, 'no session may be issued to a locked account')
})

test('a locked admin is refused even with the correct password', async () => {
  await lock('admin', TEST_ADMIN.username)

  const res = await login('/admin/auth/login', TEST_ADMIN)

  assert.equal(res.status, 429)
  assert.equal(res.cookie, null)
})

test('locking one role does not lock the other', async () => {
  await lock('admin', TEST_ADMIN.username)

  // The student store is a different sheet, so the same name is a different
  // account and must still be allowed to try.
  const res = await login('/auth/login', { username: TEST_ADMIN.username, password: 'wrong' })

  assert.equal(res.status, 401, 'an ordinary rejection, not a lock')
})

test('a failed login is counted, and a successful one clears the count', async () => {
  const failed = await login('/auth/login', { username: 'teststudent', password: 'wrong' })
  assert.equal(failed.status, 401)
  assert.equal(
    (await LoginAttempt.findOne({ role: 'student', username: 'teststudent' }))?.failures,
    1,
    'the route must record the failure, or nothing ever locks',
  )

  const ok = await login('/auth/login', { username: 'teststudent', password: 'Test@1234' })
  assert.equal(ok.status, 200)
  assert.equal(await LoginAttempt.countDocuments({ username: 'teststudent' }), 0)
})
