import express from 'express'
import cookieParser from 'cookie-parser'
import adminRoutes from './routes/admin.routes.js'
import studentRoutes from './routes/student.routes.js'
import cronRoutes from './routes/cron.routes.js'
import { errorHandler } from './middleware/errorHandler.js'

const app = express()

app.use(express.json())
app.use(cookieParser())

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' })
})

app.use('/api/admin', adminRoutes)
app.use('/api', studentRoutes)
app.use('/api/cron', cronRoutes)

app.use(errorHandler)

export default app
