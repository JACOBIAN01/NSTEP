import { Router } from 'express'
import { AppError } from '../utils/AppError.js'
import { signToken } from '../auth/jwt.js'
import { setAuthCookie } from '../auth/cookies.js'

const router = Router()

router.post('/auth/login', (req, res) => {
  const { password } = req.body ?? {}

  if (typeof password !== 'string' || password.length === 0) {
    throw new AppError('Password is required.', 400, 'VALIDATION_ERROR')
  }

  if (password !== process.env.ADMIN_PASSWORD) {
    throw new AppError('Invalid credentials.', 401, 'INVALID_CREDENTIALS')
  }

  const token = signToken({ role: 'admin' })
  setAuthCookie(res, token)

  res.json({ success: true, role: 'admin' })
})

export default router
