import express from 'express'
import adminRoutes from './routes/admin.routes.js'
import studentRoutes from './routes/student.routes.js'
import { errorHandler } from './middleware/errorHandler.js'

const app = express()

app.use(express.json())

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' })
})

app.use('/api/admin', adminRoutes)
app.use('/api/auth', studentRoutes)

app.use(errorHandler)

export default app
