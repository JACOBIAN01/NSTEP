import { fileURLToPath } from 'node:url'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const { default: app } = await import('../src/app.js')
const { default: connectDB } = await import('../src/config/db.js')

let dbReady = null

export default async function handler(req, res) {
  if (!dbReady) {
    dbReady = connectDB()
  }
  await dbReady

  return app(req, res)
}
