import { fileURLToPath } from 'node:url'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const { default: app } = await import('./app.js')
const { default: connectDB } = await import('./config/db.js')

const port = process.env.PORT || 3001

try {
  await connectDB()
  console.log('MongoDB connected')
} catch (err) {
  console.error('MongoDB connection failed:', err.message)
  process.exit(1)
}

app.listen(port, () => {
  console.log(`Server listening on port ${port}`)
})
