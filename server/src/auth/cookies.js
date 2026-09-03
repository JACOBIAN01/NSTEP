export const AUTH_COOKIE_NAME = 'token'

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000 // 7 days, matches the JWT expiry in jwt.js

export function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: MAX_AGE_MS,
    path: '/',
  })
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE_NAME, { path: '/' })
}
