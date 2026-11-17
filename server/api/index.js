import { fileURLToPath } from 'node:url'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const { default: app } = await import('../src/app.js')
const { default: connectDB } = await import('../src/config/db.js')

export default async function handler(req, res) {
  // connectDB memoises a successful connection itself and retries after a
  // failed one, so no second cache is kept here — one would pin the failure.
  await connectDB()

  return app(req, res)
}
