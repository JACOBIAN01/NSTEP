import { AppError } from '../utils/AppError.js'
import { verifyToken } from '../auth/jwt.js'
import { AUTH_COOKIE_NAME } from '../auth/cookies.js'

export function authGuard(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE_NAME]

  if (!token) {
    return next(new AppError('Authentication required.', 401, 'UNAUTHENTICATED'))
  }

  try {
    req.user = verifyToken(token)
    next()
  } catch {
    next(new AppError('Session expired or invalid.', 401, 'UNAUTHENTICATED'))
  }
}
