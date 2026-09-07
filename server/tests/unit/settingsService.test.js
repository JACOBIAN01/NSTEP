import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { connectTestDb, disconnectTestDb } from '../helpers.js'

const { AdminSettings } = await import('../../src/models/AdminSettings.js')
const { getMeetLinkFor, setMeetLinkFor } = await import('../../src/services/settingsService.js')

before(connectTestDb)

beforeEach(async () => {
  await AdminSettings.deleteMany({})
})

after(async () => {
  await AdminSettings.deleteMany({})
  await disconnectTestDb()
})

test('an admin with no settings document yet has an empty link, not an error', async () => {
  assert.equal(await getMeetLinkFor('never-set-admin'), '')
})

test('a valid https link is stored and read back', async () => {
  await setMeetLinkFor('admin-a', 'https://meet.google.com/abc-defg-hij')

  assert.equal(await getMeetLinkFor('admin-a'), 'https://meet.google.com/abc-defg-hij')
})

test('an http (not https) link is rejected', async () => {
  await assert.rejects(
    () => setMeetLinkFor('admin-a', 'http://meet.google.com/abc-defg-hij'),
    (err) => err.statusCode === 400 && err.code === 'VALIDATION_ERROR',
  )
})

test('a non-URL value is rejected', async () => {
  await assert.rejects(
    () => setMeetLinkFor('admin-a', 'not a link'),
    (err) => err.statusCode === 400 && err.code === 'VALIDATION_ERROR',
  )
})

test('an empty string clears a previously set link', async () => {
  await setMeetLinkFor('admin-a', 'https://meet.google.com/abc-defg-hij')
  await setMeetLinkFor('admin-a', '')

  assert.equal(await getMeetLinkFor('admin-a'), '')
})

test('whitespace-only input clears the link rather than being rejected as invalid', async () => {
  await setMeetLinkFor('admin-a', '   ')

  assert.equal(await getMeetLinkFor('admin-a'), '')
})

test('each admin has their own link, never mixed up with another\'s', async () => {
  await setMeetLinkFor('admin-a', 'https://meet.google.com/aaa-aaaa-aaa')
  await setMeetLinkFor('admin-b', 'https://meet.google.com/bbb-bbbb-bbb')

  assert.equal(await getMeetLinkFor('admin-a'), 'https://meet.google.com/aaa-aaaa-aaa')
  assert.equal(await getMeetLinkFor('admin-b'), 'https://meet.google.com/bbb-bbbb-bbb')
})

test('setting a link twice updates in place rather than creating a second document', async () => {
  await setMeetLinkFor('admin-a', 'https://meet.google.com/aaa-aaaa-aaa')
  await setMeetLinkFor('admin-a', 'https://meet.google.com/ccc-cccc-ccc')

  assert.equal(await AdminSettings.countDocuments({ adminUsername: 'admin-a' }), 1)
  assert.equal(await getMeetLinkFor('admin-a'), 'https://meet.google.com/ccc-cccc-ccc')
})
