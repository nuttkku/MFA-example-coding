---
name: secure-session-cookies
description: Build a cookie-based JWT session for an Express SPA - httpOnly access cookie, rotating refresh token stored hashed with reuse detection, separate secret per token type, algorithm pinning. Use when asked to "implement login sessions/JWT/refresh tokens", fix Snyk/Semgrep cookie or JWT findings (HttpOnly, Secure, jwt.decode, algorithm), or review session handling.
---

# Secure cookie sessions (JWT access + rotating refresh)

Code in `reference/token.service.js` (+ `auth.middleware.js`, `env.js`).

## Token types

| cookie | secret | TTL | purpose |
|---|---|---|---|
| `pre_auth_token` | `PRE_AUTH_TOKEN_SECRET` | 5 min | between password and 2FA; cannot call APIs |
| `access_token` | `ACCESS_TOKEN_SECRET` | 15 min | API calls |
| `refresh_token` | `REFRESH_TOKEN_SECRET` | 7 d | `/auth/refresh`, SHA-256 stored in DB |
| `sso_state` | `SSO_STATE_SECRET` | 10 min | CSRF/nonce/PKCE during SSO |

**A different secret per token type** so one leaking/forging cannot stand in for another; also check a `typ`
claim. Pin `algorithm: 'HS256'` on sign and `algorithms: ['HS256']` on verify (no library inference).

## Cookie attributes (what scanners want to see literally)

`httpOnly: true`, `sameSite: 'lax'`, `path: '/'`, `secure: env.COOKIE_SECURE` (true in production, false for
plain-http localhost). Set cookies through **one helper** (`setSecureCookie`) so the flags are written at the
call site - Snyk Code's `WebCookieHttpOnlyDisabledByDefault` / `WebCookieSecureDisabledByDefault` do not follow
object spreads. Use `jwt.verify`, not `jwt.decode`, even to read back `exp` of a token you just signed
(`JwtDecodeMethod`).

## Refresh rotation + reuse detection

- Every use runs in **one transaction**: lock the user row, lock the token row, insert the new token, set
  `revoked_at` + `replaced_by` on the old one. Concurrent use of one token wins only once, and a crash can never leave
  a token revoked but not marked as rotated. "Revoke everything" takes the same user lock, so a rotation running
  beside a password change cannot slip a new token past it.
- **Do not throw inside that transaction on reuse**: the rollback would undo the very revocation the theft signal
  asks for. Return an outcome, commit, then throw. Set the cookie only after commit.
- Presenting a token that was **rotated** (`replaced_by` set) => assume theft => revoke every session of that
  user. A token revoked for other reasons (logout, password change, admin) is just a 401 - otherwise a stale
  device would sign the user out everywhere, including the session created by their password change.
- `/refresh` re-checks the user exists and is not disabled before issuing.
- While `must_change_password` is set, `requireAuth` answers 403 `code: 'password_change_required'`; only `/me` and
  `/change-password` opt out (`requireAuthAllowingPasswordChange`). A redirect in the UI alone does not enforce it.
- Password change: revoke all refresh tokens, then issue a fresh session for the current device.
- Known limit: already-issued access JWTs stay valid until they expire (stateless).
- Prune the user's expired `refresh_tokens` rows when issuing a new one (they can never verify again); keep
  rotated-but-unexpired rows, reuse detection needs them.
- The SPA must actually call `/refresh`: refresh once and replay **only** on a 401 tagged `code: 'session'`
  (`SessionExpiredError`, thrown by the access-cookie check). Other 401s are real answers - a wrong current
  password replayed after a refresh is sent twice and double-counts against the login limiter. Share one in-flight refresh per tab and serialize across tabs with
  `navigator.locks` - two refreshes with the same token look exactly like theft and revoke every session.
  See `api.js` in skill `csrf-double-submit-spa`.

## Other hardening

`TRUST_PROXY=false` by default (a spoofable `X-Forwarded-For` poisons rate limits/audit); set a hop count only
behind a real proxy. Error text and bcrypt timing identical for unknown email vs wrong password (compare
against a dummy hash generated at startup - never hardcode a hash literal, scanners flag it).
