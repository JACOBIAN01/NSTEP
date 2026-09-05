import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startTestServer, apiRequest, disconnectTestDb } from '../helpers.js'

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
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
  })

  assert.equal(res.status, 200)
  assert.equal(res.data.role, 'admin')
  assert.ok(res.cookie)
})

test('admin login rejects the wrong password', async () => {
  const res = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password: 'definitely-wrong-password' }),
  })

  assert.equal(res.status, 401)
  assert.equal(res.data.error.code, 'INVALID_CREDENTIALS')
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
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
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
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
  })

  const meBefore = await apiRequest(server.baseUrl, '/admin/me', {}, login.cookie)
  assert.equal(meBefore.status, 200)

  const logout = await apiRequest(server.baseUrl, '/admin/auth/logout', { method: 'POST' }, login.cookie)
  assert.equal(logout.status, 200)
  assert.ok(logout.cookie, 'logout must send a Set-Cookie clearing the session')

  const meAfter = await apiRequest(server.baseUrl, '/admin/me', {}, logout.cookie)
  assert.equal(meAfter.status, 401)
})
