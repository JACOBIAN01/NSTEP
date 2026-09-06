# 0002 - Stateless JWT-in-httpOnly-Cookie Auth

Status: Accepted

## Context
The API needs to authenticate two roles (student, admin) and runs as a Vercel serverless function — each invocation can be a cold start with no guaranteed shared memory between requests. A conventional server-side session store (e.g. Redis-backed sessions) would work but adds an operational dependency purely to hold auth state, for a system with no other need for one.

## Decision
Sign a JWT server-side (`jsonwebtoken`, `{ role, username }` payload, 7-day expiry) and store it in an httpOnly cookie. An Express `authGuard` middleware verifies the JWT on every protected request — no session lookup, no shared server-side state. `adminGuard` checks `role === 'admin'` on top of that.
- Admin: username/password checked live against the `Admin` sheet tab. (Originally a single password from an `ADMIN_PASSWORD` env var; superseded once administrators needed to be added without a redeploy. The env var no longer gates login.)
- Student: username/password checked live against the Google Sheet on every login (see [0001](0001-mongodb-and-google-sheets-hybrid-datastore.md)), then a student-role JWT is issued the same way.
- Cookie flags: `httpOnly` (unreadable by client JS), `secure` in production, `sameSite: 'lax'`.

## Consequences
- No server-side revocation before natural expiry — logout only clears the cookie client-side. A JWT issued before logout, if somehow copied elsewhere, stays valid until its 7-day expiry. Accepted for this system's threat model (no sensitive data beyond a booking record, single-semester course tool).
- Fits serverless cleanly: any function instance can verify any request with only the JWT secret, no cross-invocation state needed.
- Changing a student's password in the Sheet does not invalidate their existing session — only affects future logins.
