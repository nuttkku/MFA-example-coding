# Standards and references / มาตรฐานและเอกสารอ้างอิง

**English** — Which standard or guideline each security step follows, where it is implemented, and where this
project knowingly falls short. "Follows" means the code was compared with the cited section. It is not a
certification: nobody has audited this project against NIST, OWASP ASVS or FIDO conformance programmes.

**ไทย** — ตารางนี้บอกว่าแต่ละขั้นตอนอ้างอิงมาตรฐาน/แนวปฏิบัติข้อไหน อยู่ในโค้ดไฟล์ใด และ**จุดไหนที่ยังไม่ตรงมาตรฐาน**
(หัวข้อ [Known gaps](#known-gaps--จุดที่ยังไม่ตรง)) คำว่า "ตรง" หมายถึงเทียบโค้ดกับข้อที่อ้างแล้ว ไม่ใช่การรับรองจากหน่วยงานใด

Sections checked against the published texts on 2026-12-30.

## Password login / รหัสผ่าน

| Step | Reference | Code |
|---|---|---|
| Passwords stored as salted bcrypt hashes, cost 10 | [OWASP Password Storage][owasp-pw] (bcrypt: work factor 10 or more), [Provos & Mazières 1999][bcrypt] | [password.js](../backend/src/utils/password.js) |
| Minimum length 10 (at least 8 when the password is only used with MFA) | [NIST SP 800-63B-4][nist-63b] §3.1.1.2 | [schemas.js](../backend/src/validators/schemas.js) |
| New passwords limited to 72 UTF-8 bytes, bcrypt's input limit | [OWASP Password Storage][owasp-pw], "Input Limits of bcrypt" | [schemas.js](../backend/src/validators/schemas.js) |
| Same message and same bcrypt cost for an unknown email and a wrong password | [OWASP Authentication][owasp-auth], "Authentication Responses" | [auth.controller.js](../backend/src/controllers/auth.controller.js) `login` |
| Per-account lockout and per-IP rate limit | [NIST SP 800-63B-4][nist-63b] §3.2.2, [OWASP Authentication][owasp-auth] "Account Lockout" | [user.service.js](../backend/src/services/user.service.js), [rateLimit.middleware.js](../backend/src/middleware/rateLimit.middleware.js) |
| Rate-limited requests answered with `429` | [RFC 6585][rfc6585] §4 | [rateLimit.middleware.js](../backend/src/middleware/rateLimit.middleware.js) |

## TOTP and backup codes / TOTP และ backup code

| Step | Reference | Code |
|---|---|---|
| One-time codes: HMAC-SHA-1, 30 s step, 6 digits | [RFC 6238][rfc6238], [RFC 4226][rfc4226] §5, [RFC 2104][rfc2104] | [twofa.service.js](../backend/src/services/twofa.service.js) |
| 160-bit shared secret (128 required, 160 recommended) | [RFC 4226][rfc4226] §4, R6 | `TOTP_SECRET_BYTES` in the same file |
| Accept at most one step of clock drift | [RFC 6238][rfc6238] §5.2 | `window: 1` |
| A code is accepted only once | [RFC 6238][rfc6238] §5.2 (MUST NOT accept a second attempt) | `verifyTotpCode`, `claimTotpStep` |
| Failed codes are throttled per account | [RFC 4226][rfc4226] §7.3, [NIST SP 800-63B-4][nist-63b] §3.2.2 | `recordFailedTwoFactor` |
| QR code content (`otpauth://`) | [Key URI Format][keyuri] (de facto, not a formal standard) | `buildQrCode` |
| Secret encrypted at rest with AES-256-GCM, 96-bit IV, 128-bit tag | [NIST SP 800-38D][sp800-38d], [RFC 5116][rfc5116] §5.2 | [crypto.js](../backend/src/utils/crypto.js) |
| Backup codes: random, hashed, single use, rate limited | [NIST SP 800-63B-4][nist-63b] §3.1.2 (look-up secrets) | [backupCodes.js](../backend/src/utils/backupCodes.js), `consumeBackupCode` |

## Passkeys / Passkey

| Step | Reference | Code |
|---|---|---|
| Registration and authentication ceremonies | [WebAuthn Level 3][webauthn] §7.1, §7.2 (W3C Recommendation, 25 August 2026) | [passkey.service.js](../backend/src/services/passkey.service.js) via SimpleWebAuthn |
| Random challenge, kept on the server, deleted on first use | [WebAuthn Level 3][webauthn] §13.4.3 | `createChallenge`, `consumeChallenge` |
| User handle is a UUID, never an email address | [WebAuthn Level 3][webauthn] §14.6.1, [RFC 9562][rfc9562] | `userHandleFor` |
| Signature counter checked | [WebAuthn Level 3][webauthn] §6.1.1 | SimpleWebAuthn |
| Passwordless login counts as multi-factor because user verification is enforced | [NIST SP 800-63B-4][nist-63b] §3.1.7 | [passkey.controller.js](../backend/src/controllers/passkey.controller.js) |
| Phishing resistance through origin/RP ID binding | [NIST SP 800-63B-4][nist-63b] §3.2.5 | `expectedOrigin`, `expectedRPID` |
| Synced passkeys are accepted (so not AAL3) | [NIST SP 800-63B-4][nist-63b] Appendix B | - |
| Key format, algorithms, encodings | [RFC 9052][rfc9052], [RFC 9053][rfc9053], [RFC 8812][rfc8812], [RFC 8949][rfc8949], [RFC 4648][rfc4648] §5, [RFC 8809][rfc8809] | [004_passkeys.sql](../backend/src/db/migrations/004_passkeys.sql), SimpleWebAuthn |
| Browser to authenticator protocol | [FIDO CTAP 2][ctap] | Browser |

## SSO / OAuth 2.0 and OpenID Connect

| Step | Reference | Code |
|---|---|---|
| Authorization code flow | [RFC 6749][rfc6749] §4.1, [OpenID Connect Core][oidc-core] §3.1 | [oidcClient.service.js](../backend/src/services/oidcClient.service.js), [facebook.service.js](../backend/src/services/facebook.service.js) |
| `state` protects the redirect URI from CSRF | [RFC 6749][rfc6749] §10.12 | [sso.controller.js](../backend/src/controllers/sso.controller.js) |
| PKCE (S256) with every OIDC provider | [RFC 7636][rfc7636] §4, [RFC 9700][rfc9700] §2.1.1 | `beginLogin` |
| Provider metadata discovery | [OpenID Connect Discovery][oidc-disc], [RFC 8414][rfc8414] | `getConfig` |
| ID token validation, `nonce` | [OpenID Connect Core][oidc-core] §3.1.3.7 | openid-client |
| `iss` in the callback is checked | [RFC 9207][rfc9207] §2.4 | openid-client |
| Accounts keyed by provider + `sub`, not by email | [OpenID Connect Core][oidc-core] §5.7 | [sso.service.js](../backend/src/services/sso.service.js) |
| Link by email only when the provider says it is verified | [OpenID Connect Core][oidc-core] §5.1 (`email_verified`) | `findOrCreateUserFromIdentity` |
| Provider specifics | [LINE Login][line], [Facebook Login][facebook] (OAuth 2.0 only, no ID token here) | [identityProviders.js](../backend/src/config/identityProviders.js) |

## Sessions, CSRF, RBAC, logging

| Step | Reference | Code |
|---|---|---|
| Signed tokens (JWT, HS256) | [RFC 7519][rfc7519], [RFC 7518][rfc7518] §3.2 | [token.service.js](../backend/src/services/token.service.js) |
| Algorithm pinned; separate key and `typ` claim per token kind | [RFC 8725][rfc8725] §3.1, §3.12 | same file |
| Refresh token rotation with reuse detection | [RFC 9700][rfc9700] §4.14.2 (written for OAuth public clients; applied here by analogy) | `rotateRefreshCookie` |
| Refresh tokens stored as SHA-256 hashes | [FIPS 180-4][fips180] | same file |
| `HttpOnly`, `Secure`, `SameSite` cookies | [RFC 6265][rfc6265] (`SameSite` is defined in its successor draft, 6265bis), [OWASP Session Management][owasp-session] | `setSecureCookie` |
| Signed double-submit CSRF token plus `Origin` check | [OWASP CSRF Prevention][owasp-csrf] | [csrf.middleware.js](../backend/src/middleware/csrf.middleware.js) |
| Role to permission mapping | [NIST RBAC model, INCITS 359-2012][rbac] (core RBAC only: no role hierarchy or separation of duties) | [permissions.js](../backend/src/config/permissions.js) |
| CR/LF removed from log input | [OWASP Logging][owasp-log] | [logger.js](../backend/src/utils/logger.js) |

## Known gaps / จุดที่ยังไม่ตรง

These are differences between the code and the documents cited above.

| Gap | What the reference says | What the code does |
|---|---|---|
| Password composition rule<br/>บังคับมีตัวอักษรและตัวเลข | NIST SP 800-63B-4 §3.1.1.2: verifiers SHALL NOT impose composition rules | Requires a letter and a digit |
| No password blocklist<br/>ไม่ตรวจรหัสผ่านที่หลุด/ใช้บ่อย | NIST SP 800-63B-4 §3.1.1.2: SHALL compare new passwords with a blocklist | Not implemented |
| Failed-attempt ceiling<br/>ไม่มีเพดานรวมของการเดาผิด | NIST SP 800-63B-4 §3.2.2: no more than 100 consecutive failures, then disable the authenticator | Temporary lock only |
| Session lifetime<br/>อายุ session ยาวกว่าที่แนะนำ | NIST SP 800-63B-4, AAL2 reauthentication: SHOULD be at most 24 h overall and 1 h inactive | Refresh token lasts 7 days, renewed on each use |
| Locked accounts are distinguishable<br/>ข้อความบอกว่าบัญชีถูกล็อก | OWASP Authentication: same generic error even when locked or disabled | A locked account gets a specific message, which reveals that the email exists. A disabled one is reported only after the correct password |
| CSRF token not tied to the session<br/>CSRF token ไม่ผูกกับ session | OWASP CSRF Prevention: always bind the token to session data | One token space for all sessions; the `Origin` check is the compensating control |
| JWT key length not enforced<br/>ไม่บังคับความยาว key ขั้นต่ำ | RFC 7518 §3.2: HS256 keys MUST be at least 256 bits | `generate-secrets.sh` creates 512-bit keys, but `env.js` accepts any 16 characters |
| `401` without `WWW-Authenticate` | RFC 9110 §15.5.2: MUST send the header | Not sent (login uses cookies, not an HTTP authentication scheme) |

## References

- [NIST SP 800-63B-4][nist-63b], *Digital Identity Guidelines: Authentication and Authenticator Management*
- [NIST SP 800-38D][sp800-38d], *Galois/Counter Mode (GCM) and GMAC*, 2007 (NIST has announced a revision)
- [FIPS 180-4][fips180], *Secure Hash Standard*, 2015 (NIST has announced a revision)
- [NIST RBAC project][rbac], INCITS 359-2012
- [W3C Web Authentication Level 3][webauthn], Recommendation, 25 August 2026
- [FIDO Alliance specifications (CTAP 2)][ctap]
- [OpenID Connect Core 1.0][oidc-core], [OpenID Connect Discovery 1.0][oidc-disc]
- [RFC 2104][rfc2104] HMAC · [RFC 4226][rfc4226] HOTP · [RFC 6238][rfc6238] TOTP · [RFC 4648][rfc4648] Base16/32/64 ·
  [RFC 5116][rfc5116] AEAD
- [RFC 6749][rfc6749] OAuth 2.0 · [RFC 7636][rfc7636] PKCE · [RFC 8414][rfc8414] Authorization server metadata ·
  [RFC 9207][rfc9207] Issuer identification · [RFC 9700][rfc9700] OAuth 2.0 security best current practice
- [RFC 7518][rfc7518] JWA · [RFC 7519][rfc7519] JWT · [RFC 8725][rfc8725] JWT best current practices
- [RFC 6265][rfc6265] Cookies · [RFC 6585][rfc6585] Additional HTTP status codes · [RFC 9110][rfc9110] HTTP semantics
- [RFC 8809][rfc8809] WebAuthn registries · [RFC 8812][rfc8812] COSE algorithms for WebAuthn · [RFC 8949][rfc8949] CBOR ·
  [RFC 9052][rfc9052] / [RFC 9053][rfc9053] COSE · [RFC 9562][rfc9562] UUID
- OWASP Cheat Sheets: [Authentication][owasp-auth], [Password Storage][owasp-pw], [Session Management][owasp-session],
  [CSRF Prevention][owasp-csrf], [Logging][owasp-log]
- N. Provos and D. Mazières, [*A Future-Adaptable Password Scheme*][bcrypt], USENIX 1999
- Software credits: [CREDIT.md](../CREDIT.md)

[nist-63b]: https://pages.nist.gov/800-63-4/sp800-63b.html
[sp800-38d]: https://csrc.nist.gov/pubs/sp/800/38/d/final
[fips180]: https://csrc.nist.gov/pubs/fips/180-4/upd1/final
[rbac]: https://csrc.nist.gov/projects/role-based-access-control
[webauthn]: https://www.w3.org/TR/webauthn-3/
[ctap]: https://fidoalliance.org/specifications/
[oidc-core]: https://openid.net/specs/openid-connect-core-1_0.html
[oidc-disc]: https://openid.net/specs/openid-connect-discovery-1_0.html
[keyuri]: https://github.com/google/google-authenticator/wiki/Key-Uri-Format
[line]: https://developers.line.biz/en/docs/line-login/integrate-line-login/
[facebook]: https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow
[bcrypt]: https://www.usenix.org/legacy/events/usenix99/provos.html
[owasp-auth]: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
[owasp-pw]: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
[owasp-session]: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
[owasp-csrf]: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
[owasp-log]: https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
[rfc2104]: https://www.rfc-editor.org/rfc/rfc2104
[rfc4226]: https://www.rfc-editor.org/rfc/rfc4226
[rfc4648]: https://www.rfc-editor.org/rfc/rfc4648
[rfc5116]: https://www.rfc-editor.org/rfc/rfc5116
[rfc6238]: https://www.rfc-editor.org/rfc/rfc6238
[rfc6265]: https://www.rfc-editor.org/rfc/rfc6265
[rfc6585]: https://www.rfc-editor.org/rfc/rfc6585
[rfc6749]: https://www.rfc-editor.org/rfc/rfc6749
[rfc7518]: https://www.rfc-editor.org/rfc/rfc7518
[rfc7519]: https://www.rfc-editor.org/rfc/rfc7519
[rfc7636]: https://www.rfc-editor.org/rfc/rfc7636
[rfc8414]: https://www.rfc-editor.org/rfc/rfc8414
[rfc8725]: https://www.rfc-editor.org/rfc/rfc8725
[rfc8809]: https://www.rfc-editor.org/rfc/rfc8809
[rfc8812]: https://www.rfc-editor.org/rfc/rfc8812
[rfc8949]: https://www.rfc-editor.org/rfc/rfc8949
[rfc9052]: https://www.rfc-editor.org/rfc/rfc9052
[rfc9053]: https://www.rfc-editor.org/rfc/rfc9053
[rfc9110]: https://www.rfc-editor.org/rfc/rfc9110
[rfc9207]: https://www.rfc-editor.org/rfc/rfc9207
[rfc9562]: https://www.rfc-editor.org/rfc/rfc9562
[rfc9700]: https://www.rfc-editor.org/rfc/rfc9700
