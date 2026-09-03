import { Router } from 'express'
import { AppError } from '../utils/AppError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { verifyCredentials } from '../services/sheetsSyncService.js'
import { signToken } from '../auth/jwt.js'
import { setAuthCookie, clearAuthCookie } from '../auth/cookies.js'
import { authGuard } from '../middleware/authGuard.js'

const router = Router()

router.get('/me', authGuard, (req, res) => {
  res.json({ role: req.user.role, username: req.user.username })
})

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { username, password } = req.body ?? {}

    if (
      typeof username !== 'string' ||
      username.length === 0 ||
      typeof password !== 'string' ||
      password.length === 0
    ) {
      throw new AppError('Username and password are required.', 400, 'VALIDATION_ERROR')
    }

    const student = await verifyCredentials(username, password)

    if (!student) {
      throw new AppError('Invalid credentials.', 401, 'INVALID_CREDENTIALS')
    }

    const token = signToken({ role: 'student', username: student.username })
    setAuthCookie(res, token)

    res.json({ success: true, role: 'student', studentName: student.studentName })
  }),
)

router.post('/logout', (req, res) => {
  clearAuthCookie(res)
  res.json({ success: true })
})

export default router
