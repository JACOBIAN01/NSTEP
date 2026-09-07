import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { startTestServer, apiRequest, disconnectTestDb, TEST_ADMIN, signAdminCookie } from '../helpers.js'

const { AdminSettings } = await import('../../src/models/AdminSettings.js')

let server
let adminCookie
let studentCookie

before(async () => {
  server = await startTestServer()

  const admin = await apiRequest(server.baseUrl, '/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(TEST_ADMIN),
  })
  adminCookie = admin.cookie

  const student = await apiRequest(server.baseUrl, '/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'teststudent', password: 'Test@1234' }),
  })
  studentCookie = student.cookie
})

beforeEach(async () => {
  await AdminSettings.deleteMany({})
})

after(async () => {
  await AdminSettings.deleteMany({})
  await server.close()
  await disconnectTestDb()
})

function getLink(cookie) {
  return apiRequest(server.baseUrl, '/admin/settings/meet-link', {}, cookie)
}

function putLink(url, cookie) {
  return apiRequest(
    server.baseUrl,
    '/admin/settings/meet-link',
    { method: 'PUT', body: JSON.stringify({ url }) },
    cookie,
  )
}

test('an admin starts with no link, sets one, and reads it back', async () => {
  const before = await getLink(adminCookie)
  assert.equal(before.status, 200)
  assert.equal(before.data.meetLink, '')

  const put = await putLink('https://meet.google.com/abc-defg-hij', adminCookie)
  assert.equal(put.status, 200)
  assert.equal(put.data.meetLink, 'https://meet.google.com/abc-defg-hij')

  const after = await getLink(adminCookie)
  assert.equal(after.data.meetLink, 'https://meet.google.com/abc-defg-hij')
})

test('an invalid url is rejected and does not overwrite the existing link', async () => {
  await putLink('https://meet.google.com/abc-defg-hij', adminCookie)

  const invalid = await putLink('not a link', adminCookie)
  assert.equal(invalid.status, 400)
  assert.equal(invalid.data.error.code, 'VALIDATION_ERROR')

  const unchanged = await getLink(adminCookie)
  assert.equal(unchanged.data.meetLink, 'https://meet.google.com/abc-defg-hij')
})

test('an empty url clears the link', async () => {
  await putLink('https://meet.google.com/abc-defg-hij', adminCookie)
  const cleared = await putLink('', adminCookie)

  assert.equal(cleared.status, 200)
  assert.equal(cleared.data.meetLink, '')
})

test('each admin has their own link', async () => {
  const otherAdminCookie = await signAdminCookie('otheradmin', 'Other Admin')

  await putLink('https://meet.google.com/aaa-aaaa-aaa', adminCookie)
  await putLink('https://meet.google.com/bbb-bbbb-bbb', otherAdminCookie)

  assert.equal((await getLink(adminCookie)).data.meetLink, 'https://meet.google.com/aaa-aaaa-aaa')
  assert.equal((await getLink(otherAdminCookie)).data.meetLink, 'https://meet.google.com/bbb-bbbb-bbb')
})

test('a student cannot read or write the meet link setting', async () => {
  const get = await getLink(studentCookie)
  assert.equal(get.status, 403)

  const put = await putLink('https://meet.google.com/abc-defg-hij', studentCookie)
  assert.equal(put.status, 403)
})

test('an unauthenticated caller cannot read or write the meet link setting', async () => {
  const get = await getLink()
  assert.equal(get.status, 401)

  const put = await putLink('https://meet.google.com/abc-defg-hij')
  assert.equal(put.status, 401)
})
