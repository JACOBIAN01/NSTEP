import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startTestServer, apiRequest, disconnectTestDb, TEST_ADMIN } from '../helpers.js'

let server

before(async () => {
  server = await startTestServer()
})

after(async () => {
  await server.close()
  await disconnectTestDb()
})

test('admin login succeeds with the correct password and issues a cookie', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })

  assert.equal(res.status, 200)
  assert.equal(res.data.role, 'admin')
  assert.ok(res.cookie)
})

test('admin login rejects the wrong password', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: TEST_ADMIN.username, password: 'definitely-wrong-password' }),
  })

  assert.equal(res.status, 401)
  assert.equal(res.data.error.code, 'INVALID_CREDENTIALS')
})

test('admin login rejects a username that is not in the Admin tab', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'not-an-admin', password: TEST_ADMIN.password }),
  })

  assert.equal(res.status, 401)
  assert.equal(res.data.error.code, 'INVALID_CREDENTIALS')
})

test('admin login requires a username, not just a password', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password: TEST_ADMIN.password }),
  })

  assert.equal(res.status, 400)
  assert.equal(res.data.error.code, 'VALIDATION_ERROR')
})

test('a successful admin login reports the signed-in username', async () => {
  const login = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })
  assert.equal(login.status, 200)
  assert.equal(login.data.username, TEST_ADMIN.username)

  const me = await apiRequest(server.baseUrl, '/admin/me', {}, login.cookie)
  assert.equal(me.status, 200)
  assert.equal(me.data.username, TEST_ADMIN.username, 'the JWT must carry the admin identity')
})

test('admin login and /me both carry a non-empty display name', async () => {
  const login = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })
  assert.equal(login.status, 200)
  assert.equal(typeof login.data.name, 'string')
  assert.ok(login.data.name.length > 0, 'a blank Name column must fall back to the username, never empty')

  const me = await apiRequest(server.baseUrl, '/admin/me', {}, login.cookie)
  assert.equal(me.status, 200)
  assert.equal(me.data.name, login.data.name, 'the name in the JWT must match what login returned')
})

test('student login succeeds against the real, live-verified Sheet credentials', async () => {
  const res = await apiRequest(server.baseUrl, '/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'teststudent', password: 'Test@1234' }),
  })

  assert.equal(res.status, 200)
  assert.equal(res.data.role, 'student')
  assert.ok(res.cookie)
})

test('student login rejects a wrong password', async () => {
  const res = await apiRequest(server.baseUrl, '/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'teststudent', password: 'wrong-password' }),
  })

  assert.equal(res.status, 401)
  assert.equal(res.data.error.code, 'INVALID_CREDENTIALS')
})

test('a protected route rejects a request with no cookie at all', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/me')
  assert.equal(res.status, 401)
})

test('an admin-only route rejects a valid student cookie', async () => {
  const login = await apiRequest(server.baseUrl, '/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'teststudent', password: 'Test@1234' }),
  })

  const res = await apiRequest(server.baseUrl, '/admin/me', {}, login.cookie)
  assert.equal(res.status, 403)
})

test('a student-only route rejects a valid admin cookie', async () => {
  const login = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })

  const res = await apiRequest(
    server.baseUrl,
    '/bookings',
    { method: 'POST', body: JSON.stringify({ slotId: '000000000000000000000000' }) },
    login.cookie,
  )
  assert.equal(res.status, 403)
  assert.equal(res.data.error.code, 'FORBIDDEN')
})

test('logout clears the cookie so a subsequent protected call is rejected', async () => {
  const login = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })

  const meBefore = await apiRequest(server.baseUrl, '/admin/me', {}, login.cookie)
  assert.equal(meBefore.status, 200)

  const logout = await apiRequest(server.baseUrl, '/admin/auth/logout', { method: 'POST' }, login.cookie)
  assert.equal(logout.status, 200)
  assert.ok(logout.cookie, 'logout must send a Set-Cookie clearing the session')

  const meAfter = await apiRequest(server.baseUrl, '/admin/me', {}, logout.cookie)
  assert.equal(meAfter.status, 401)
})
