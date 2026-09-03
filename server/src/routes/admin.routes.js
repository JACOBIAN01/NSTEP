import { Router } from 'express'
import { AppError } from '../utils/AppError.js'
import { signToken } from '../auth/jwt.js'
import { setAuthCookie, clearAuthCookie } from '../auth/cookies.js'
import { authGuard } from '../middleware/authGuard.js'
import { adminGuard } from '../middleware/adminGuard.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { getSlotHourTemplate, setSlotHourTemplate } from '../services/slotService.js'

const router = Router()

router.get('/me', authGuard, adminGuard, (req, res) => {
  res.json({ role: req.user.role })
})

router.get(
  '/slot-template',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const hourBlocks = await getSlotHourTemplate()
    res.json({ hourBlocks })
  }),
)

router.put(
  '/slot-template',
  authGuard,
  adminGuard,
  asyncHandler(async (req, res) => {
    const { hourBlocks } = req.body ?? {}
    const saved = await setSlotHourTemplate(hourBlocks, req.user.role)
    res.json({ hourBlocks: saved })
  }),
)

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

router.post('/auth/logout', (req, res) => {
  clearAuthCookie(res)
  res.json({ success: true })
})

export default router
