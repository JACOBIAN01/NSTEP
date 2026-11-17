import { test, after } from 'node:test'
import assert from 'node:assert/strict'

const { connectDB } = await import('../../src/config/db.js')

const originalUri = process.env.MONGODB_URI

after(() => {
  process.env.MONGODB_URI = originalUri
})

test('a failed connection is not cached, so the next call tries again', async () => {
  // Rejected by the driver's URI parser before any network I/O.
  process.env.MONGODB_URI = 'not-a-mongodb-uri'

  const first = connectDB()
  await assert.rejects(first)

  const second = connectDB()
  assert.notEqual(second, first, 'a rejected attempt must not be handed back to later callers')
  await assert.rejects(second)
})
