# CLAUDE.md

เอกสารนี้สรุปสถาปัตยกรรมและการตัดสินใจทางเทคนิคของโปรเจกต์นี้ สำหรับ Claude Code (หรือผู้พัฒนา)
ที่จะเข้ามาทำงานต่อในอนาคต อ่านไฟล์นี้ก่อนแก้ไขโค้ด เพื่อเข้าใจว่าทำไมโค้ดถึงถูกออกแบบแบบนี้

> ## ⚠️ ก่อนแก้ไข/เพิ่ม feature ใด ๆ
> 1. **อ่าน [CI-CD.md](CI-CD.md) ก่อนเริ่มงานทุกครั้ง** — มีขั้นตอนที่ CI บังคับตรวจ (npm audit, Semgrep,
>    docker build, Trivy image scan, smoke test) และคำสั่งรันเหมือน CI บนเครื่องตัวเองก่อน push
> 2. แก้โค้ดแล้ว **สแกนความปลอดภัยอีกรอบก่อน commit** — อย่างน้อยรัน Semgrep ตามคำสั่งใน CI-CD.md
>    (`docker run --rm -v "$PWD:/src" semgrep/semgrep:1.190.0 semgrep scan --config p/security-audit
>    --config p/secrets --config p/javascript --config p/nodejsscan --exclude node_modules
>    --exclude "*.md" /src`) แล้วพิจารณา finding ทุกอันอย่างจริงจังก่อนตัดสินว่าเป็น false positive
> 3. ถ้า flow ใหม่กระทบ login/2FA/RBAC ให้เพิ่ม assertion ใน [scripts/smoke-test.sh](scripts/smoke-test.sh)
>    (ระดับ API) และ/หรือ [e2e/ui-test.mjs](e2e/ui-test.mjs) (ผ่านหน้าเว็บจริงด้วย Playwright) ด้วย ไม่ใช่แค่
>    ทดสอบมือแล้วปล่อยผ่าน — สองตัวนี้คือ regression test ที่ CI มี
> 4. ถ้าแก้โค้ดที่มี skill ตรงกันใน [skills/](skills/README.md) (2FA/passkey/RBAC/SSO/session/CSRF/CI/frontend/compose) ให้รีเฟรช `reference/` และ SKILL.md ด้วย
> 5. **อัปเดตไฟล์นี้ (CLAUDE.md)** ด้วยการตัดสินใจ/เหตุผลใหม่ที่เกิดขึ้น และอัปเดต [README.md](README.md)
>    (อังกฤษ) **พร้อมกับ** [README.th.md](README.th.md) (ไทย) ให้เนื้อหาตรงกัน
>    ถ้ากระทบสิ่งที่ผู้ใช้เห็น (ขั้นตอนติดตั้ง/ตัวแปร env/API/flow) แล้ว commit + push เสมอ — นี่คือ
>    ข้อตกลงถาวรของโปรเจกต์นี้ ไม่ต้องรอให้สั่งซ้ำทุกครั้ง

## ภาพรวมโปรเจกต์

โปรเจกต์ตัวอย่างเพื่อการเรียนรู้ (learning example) ของระบบ Login ที่มี:

- **RBAC** (Role-Based Access Control) 3 role: `admin`, `manager`, `user`
- **บังคับ 2FA (TOTP) กับทุก user ไม่ว่าจะ login ด้วยวิธีไหน** — ไม่มี path ใดในระบบที่ทำให้ login
  สำเร็จได้โดยไม่ผ่าน 2FA รวมถึง login ผ่าน SSO ด้วย (passkey ที่ตรวจ biometric/PIN แล้วนับเป็น 2 ปัจจัยในตัว — ดูหัวข้อ Passkey)
- **Passkey (WebAuthn/FIDO2)**: login แบบไม่ใช้รหัสผ่าน หรือใช้แทนโค้ด TOTP ในขั้น 2FA — ลงทะเบียนได้หลังตั้ง TOTP แล้วเท่านั้น
- ระบบบริหารจัดการ user (สร้าง/แก้ role/ปิดใช้งาน/reset password/reset 2FA) โดย admin
- **SSO**: Facebook Login (OAuth 2.0), LINE Login (OIDC), Keycloak (OIDC), และ generic OIDC
  provider ใด ๆ — ทุกตัวเป็น optional เปิด/ปิดผ่าน `.env`
- รันทั้งหมดผ่าน Docker Compose (PostgreSQL + Express backend + Svelte frontend) มีทั้งแบบมี Keycloak
  ในตัว (`docker-compose.keycloak.yml` เป็น addon) และแบบไม่มี (`docker-compose.yml` เพียวๆ)

Stack: **Svelte 5 + Vite 8** (frontend) / **Node.js + Express** (backend) / **PostgreSQL 16** (database)

ดู [README.th.md](README.th.md) (อังกฤษ: [README.md](README.md)) สำหรับคำอธิบายขั้นตอนการทำงานแบบละเอียด (ใช้เป็นแหล่งเรียนรู้) และวิธีรัน,
ดู [CI-CD.md](CI-CD.md) สำหรับกระบวนการพัฒนา/ตรวจสอบอัตโนมัติ, ดู [CREDIT.md](CREDIT.md) สำหรับรายชื่อ
open-source software/บริการที่ใช้ในโปรเจกต์

**ชื่อโปรเจกต์: MFA Example** (เดิม 2FA Example) — เปลี่ยนเฉพาะ*ชื่อโปรเจกต์* (compose project `mfa-example`,
package/image `mfa-example-*`, DB default `mfa_app`/`mfa_example`, issuer default "MFA Example", ชื่อใน UI) ส่วนคำว่า
**2FA ที่หมายถึงตัวฟีเจอร์** (TOTP เป็นปัจจัยที่สอง, ชื่อตัวแปร/route/ตาราง เช่น `TWOFA_*`, `/2fa/*`, `totp_*`)
ตั้งใจคงไว้ เพราะ implement จริงคือ 2FA และเปลี่ยนตรงนั้นจะเป็น breaking change ของ API/schema/env โดยไม่ได้อะไร —
ผลข้างเคียงของการเปลี่ยนชื่อ compose project (volume ใหม่ ข้อมูลเดิมยังอยู่ใน volume ชื่อเก่า) อธิบายพร้อมวิธีย้ายไว้ใน
README หัวข้อ "ย้ายจากชื่อเดิม" ชื่อ repo บน GitHub ต้องเปลี่ยนเองที่ Settings ของ repo (GitHub redirect URL เดิมให้)

**มาตรฐานที่อ้างอิงอยู่ที่ [docs/STANDARDS.md](docs/STANDARDS.md)** — ผูกแต่ละขั้นตอนกับมาตรฐาน เลขข้อ และไฟล์ที่ implement
(ตรวจเลขข้อกับตัวเอกสารจริงแล้ว 2026-12-30) พร้อมหัวข้อ Known gaps ของจุดที่โค้ดยังไม่ตรง เพิ่ม/แก้ flow ด้านความปลอดภัย
หรือปิด gap แล้วต้องแก้ไฟล์นี้ด้วย **ห้ามเขียนว่า "ตรงมาตรฐาน" โดยไม่ได้เปิดข้อนั้นอ่าน**

## สถาปัตยกรรม

```
docker-compose.yml
├── postgres   (postgres:16-alpine, มี healthcheck)
├── backend    (Node 26-alpine, Express, รันด้วย nodemon — Dockerfile target `dev`)
└── frontend   (Node 26-alpine, Vite dev server — Dockerfile target `dev`)

docker-compose.keycloak.yml   (addon - รันคู่กับไฟล์บนเสมอ ไม่รันเดี่ยว)
├── keycloak   (quay.io/keycloak/keycloak, --import-realm จาก keycloak/realm-export.json)
└── backend    (override: เพิ่ม env ให้เปิด KEYCLOAK_ENABLED และชี้ไปที่ keycloak service)
```

รันแบบมี Keycloak: `docker compose -f docker-compose.yml -f docker-compose.keycloak.yml up -d --build`

- Frontend คุยกับ backend ผ่าน **Vite dev server proxy** (`/api/*` → `http://backend:4000`) เท่านั้น
  ไม่มี CORS cross-origin จริง เพราะ browser เห็นแค่ origin เดียวคือ `localhost:5173` — คุกกี้ (cookie)
  จึงเป็น same-origin เสมอ ไม่ต้องพึ่ง `SameSite=None` หรือตั้งค่า CORS ที่ซับซ้อน
- **Dockerfile เป็น multi-stage**: compose ใช้ `target: dev` ส่วน default (stage สุดท้าย) คือ `prod` — `image-scan` และ `cd.yml` build ตัว default
  เดิม CD publish image ที่รัน nodemon/Vite dev server พร้อม devDependencies ทุก stage ใช้ `npm ci` (ตาม lockfile) **ห้ามย้าย `prod` ไปไม่ใช่
  stage สุดท้าย** backend prod รัน `node` ตรง ๆ ไม่ผ่าน npm เพื่อให้ `SIGTERM` ถึง graceful shutdown และ `src/` เป็นของ root (process แก้โค้ดตัวเองไม่ได้)
- **Frontend prod = nginx-unprivileged** ([nginx.conf.template](frontend/nginx.conf.template)): `API_PROXY_TARGET` ใส่ผ่าน envsubst ของ
  entrypoint, `proxy_pass` ใช้ตัวแปร + `resolver` เพื่อให้ start ได้แม้ backend ยังไม่ขึ้นและตาม IP ใหม่ได้ ไม่มี fallback ไป `index.html` เพราะ routing เป็น
  hash CSP ต้องมี `img-src data:` (QR ของ 2FA) และ `style-src 'unsafe-inline'` (component ใช้ `style=`) header ชุดนี้ใส่เฉพาะไฟล์ static —
  `/api` ใช้ของ helmet ต้องรัน backend ด้วย `TRUST_PROXY=1` เพราะมี proxy จริงแล้ว (compose แบบ dev ยังเป็น `false`)
- `backend/src` และ `frontend/src` mount เป็น volume เข้า container เพื่อให้แก้โค้ดแล้วเห็นผลทันที
  (`nodemon` ฝั่ง backend ตั้ง `legacyWatch: true` ใน `nodemon.json` เพราะ file-change events ผ่าน
  bind mount บน Windows/Docker Desktop มักไม่ trigger inotify ตามปกติ ต้องใช้ polling)
- Backend รอ Postgres พร้อมด้วยสองชั้น: `depends_on: condition: service_healthy` ใน compose
  และ retry-with-backoff ใน `src/db/migrate.js` (กันเคส race condition ตอน container เพิ่ง start)
- ตัวแปรลับของฐานข้อมูล (`POSTGRES_USER/PASSWORD/DB`) อยู่ใน root `.env` เท่านั้น แล้ว
  `docker-compose.yml` forward ค่าเดียวกันเข้า backend ผ่าน `environment:` (override
  `backend/.env`) เพื่อไม่ให้ต้อง sync รหัสผ่านฐานข้อมูลไว้สองที่

## การไหลของ 2FA (สำคัญที่สุด — อ่านก่อนแก้ auth)

Login **ไม่มีทางสำเร็จได้จากรหัสผ่านอย่างเดียว** ทุก request ที่ผ่านรหัสผ่านถูกต้องจะได้ "pre-auth
token" (JWT อายุสั้น 5 นาที เก็บใน httpOnly cookie ชื่อ `pre_auth_token`, เซ็นด้วย secret คนละตัว
จาก access/refresh token) ที่ระบุ stage ไว้ใน payload:

1. **`stage: 'setup'`** — ถ้า `users.totp_enabled = false` (ยังไม่เคยตั้ง 2FA)
   → frontend พาไปหน้า `/2fa/setup` → เรียก `POST /api/auth/2fa/setup` (ต้องมี pre-auth cookie
   stage `setup`) → generate TOTP secret ใหม่ทุกครั้ง เก็บแบบเข้ารหัสไว้ก่อน (ยังไม่ enable) →
   คืน QR code + secret ให้ผู้ใช้สแกน → ผู้ใช้กรอกโค้ด 6 หลัก ยืนยันที่
   `POST /api/auth/2fa/setup/confirm` → ถ้าถูก: enable TOTP, generate backup codes 10 ชุด, ออก
   session เต็ม (access + refresh cookie) ทันที
2. **`stage: 'verify'`** — ถ้าตั้ง 2FA ไว้แล้ว → frontend พาไปหน้า `/2fa/verify` → กรอกโค้ด TOTP
   หรือ backup code ที่ `POST /api/auth/2fa/verify` → สำเร็จจึงออก session เต็ม

**TOTP secret ยาว 20 bytes (160 bit)** ตามที่ RFC 4226 §4 แนะนำ (`TOTP_SECRET_BYTES` ใน `twofa.service.js`) — เดิมใช้ค่าเริ่มต้นของ otplib 12 คือ 10 bytes (80 bit) เจอตอน Dependabot อัป otplib ของ e2e เป็น 13 ซึ่งปฏิเสธ secret ที่สั้นกว่า 16 bytes secret เดิมใน DB ยังใช้ได้ (verify ไม่สนความยาว) เฉพาะการตั้งใหม่/admin reset ที่ได้ secret ยาว backend ยังใช้ otplib 12 (`checkDelta` ของ replay protection ไม่มีใน v13 แบบเดิม) ส่วน e2e ใช้ v13 (`generateSync({ secret })`)

**โค้ด TOTP ใช้ได้ครั้งเดียว** — `verifyTotpCode(userId, secret, code)` ใน `twofa.service.js` หา
time-step ของโค้ดด้วย `checkDelta()` แล้ว `claimTotpStep()` (conditional `UPDATE ... WHERE
totp_last_used_step < $step`) ต้องสำเร็จด้วยถึงจะนับว่าถูก — `authenticator.check()` เฉย ๆ ของ otplib เป็น
stateless รับโค้ดเดิมซ้ำได้ตลอดช่วง window ±1 step (~90 วินาที) `totp_last_used_step` ถูกล้างทุกครั้งที่สร้าง
secret ใหม่ (`setTotpSecretPending`) และตอน admin reset 2FA

**2FA lockout ต่อบัญชี แยกจาก password lockout** (`failed_2fa_attempts`/`twofa_locked_until`, migration
`003_twofa_hardening.sql`, ค่า `TWOFA_MAX_ATTEMPTS`/`TWOFA_LOCK_MINUTES`) — rate limit ต่อ IP อย่างเดียว
ไม่พอ เพราะคนที่ได้รหัสผ่านไปแล้วกระจายการเดาโค้ดไปหลาย IP ได้ ตั้งใจ**ไม่ใช้ counter เดียวกับ password
lockout** เพราะจะทำให้คนที่แค่รู้ email ของ user SSO ยิงรหัสผิดจนล็อก 2FA ของเหยื่อได้ (ช่อง DoS เดียวกับที่
ตั้งใจไม่เช็ค lockout กับ SSO ด้านล่าง) และ**ห้าม reset counter นี้ตอน password login สำเร็จ** (`resetFailedLogins`
ไม่แตะ) ไม่งั้นคนที่มีรหัสผ่านแค่ login ใหม่ก็ได้โควตาเดาใหม่ — reset เฉพาะเมื่อ 2FA สำเร็จ หรือ admin reset
password/2FA **และไม่เริ่มนับใหม่ตอนหมดเวลาล็อกด้วย** (ต่างจาก password counter ที่ `recordFailedLogin` เริ่มที่ 1 ใหม่): หลังล็อกครั้งแรก ผิดอีกครั้งเดียวล็อก
ต่อทันที คนที่มีรหัสผ่านจึงเดาได้ราว 96 ครั้ง/วัน แทนที่จะเป็น 480 — Gemini เสนอให้ reset ทั้งคู่ ตั้งใจไม่ทำตัวนี้ ส่วน `loadPreAuthUser()` ใน `auth.controller.js` เช็คซ้ำทุกครั้งที่ใช้ pre-auth cookie ว่า user
ยังอยู่, ไม่ถูก disable, และ 2FA ไม่ถูกล็อก (pre-auth cookie อายุ 5 นาที สถานะอาจเปลี่ยนระหว่างนั้น)

`twoFaLimiter` ตั้ง `skipSuccessfulRequests: true` — นับเฉพาะครั้งที่ผิด เพราะจุดประสงค์คือจำกัดการเดา

**Admin ไม่มีทางปิด 2FA ให้ user คนไหนได้** มีแต่ "reset" (`POST /api/admin/users/:id/reset-2fa`)
ซึ่งล้าง `totp_secret_enc`/`totp_enabled` กลับไปเป็นค่าว่าง — แปลว่า login ครั้งต่อไปของ user
คนนั้นจะตกไปที่ stage `setup` ใหม่ทั้งหมด (บังคับตั้งใหม่ ไม่ใช่ทางลัดข้าม 2FA)

ดูรายละเอียด sequence diagram ทั้งหมดใน [README.th.md](README.th.md#-ขั้นตอนการทำงานของ-2fa)

## SSO / OIDC (Facebook, LINE, Keycloak, generic OIDC)

**หลักการเดียวกับ password login ทุกอย่าง**: SSO callback ที่สำเร็จจะไม่ออก session เต็มตรง ๆ
มันแค่ทำให้ระบบรู้ว่า "นี่คือ user คนไหน" แล้วเรียก `issuePreAuthCookie(res, user.id, stage)` **ตัวเดียวกัน**
กับที่ password login เรียก — จากนั้น flow ที่เหลือ (setup/verify 2FA) คือโค้ดชุดเดียวกันทั้งหมด ไม่มี
โค้ดพิเศษแยกสำหรับ user ที่มาจาก SSO เลย ดู [backend/src/controllers/sso.controller.js](backend/src/controllers/sso.controller.js)
ท้ายฟังก์ชัน `handleCallback`

### โครงสร้างไฟล์ (backend)

```
backend/src/
├── config/identityProviders.js     registry: อ่าน env ของแต่ละ provider, disable แบบ soft-fail
│                                    ถ้า enable แต่ config ไม่ครบ (ไม่ทำให้ทั้ง app boot ไม่ขึ้น)
├── services/
│   ├── oidcClient.service.js       ใช้ร่วมกันทั้ง Keycloak/LINE/generic OIDC (openid-client v6)
│   ├── facebook.service.js         OAuth 2.0 ล้วน เขียนมือด้วย fetch (Facebook ไม่มี OIDC discovery)
│   └── sso.service.js              dispatch ตาม provider.type + findOrCreateUserFromIdentity()
├── controllers/sso.controller.js   GET /providers, GET /:provider/start, GET /:provider/callback
└── routes/sso.routes.js
```

- **Facebook ≠ OIDC** ไม่มี `id_token`/discovery document เลย ต้องเขียน 3 HTTP call มือ (authorize
  dialog → exchange code → `/me` profile) จึงแยกเป็น service ของตัวเอง ส่วน **LINE, Keycloak, และ OIDC
  ทั่วไปทั้งหมด OIDC-compliant จริง** ใช้ `oidcClient.service.js` ตัวเดียวกัน ต่างกันแค่ค่า config
  (issuer/scope) ที่มาจาก `identityProviders.js`
- ใช้ [openid-client](https://github.com/panva/openid-client) v6 (functional API, `discovery()` +
  `authorizationCodeGrant()`) ไม่เขียน JWT/JWKS validation เองเพราะเสี่ยงพลาดง่ายเกินไป (signature
  verification, `nonce`/`state`/`iss` check ทั้งหมดปล่อยให้ library ทำ)
- **PKCE ใช้กับทุก OIDC provider เสมอ** (code_verifier/code_challenge) ไม่ใช่แค่ตอนไม่มี client secret —
  ปลอดภัยกว่าโดยไม่มี cost เพิ่ม Facebook ไม่รองรับ PKCE แบบเดียวกัน จึงใช้ `state` (CSRF) + confidential
  client secret exchange ฝั่ง server แทน (มาตรฐานของ Facebook Login สำหรับ web app แบบ server-side)

### CSRF/state ระหว่าง redirect ไป IdP แล้วกลับมา

Cookie `sso_state` (เซ็นด้วย `SSO_STATE_SECRET`, อายุ 10 นาที) เก็บ `{provider, state, nonce,
codeVerifier}` ไว้ตอน `GET /:provider/start` แล้วเช็คกลับตอน `GET /:provider/callback` — `SameSite=Lax`
ใช้งานได้ปกติเพราะการ redirect กลับจาก IdP เป็น top-level navigation (ไม่ใช่ cross-site subresource
request ที่ Lax จะบล็อก)

### ปัญหา internal vs public URL ตอนรัน Keycloak ใน docker-compose (สำคัญ ถ้าจะแก้ provider อื่นที่มีลักษณะคล้ายกัน)

Backend เข้าถึง Keycloak ผ่าน docker network (`http://keycloak:8080`) แต่ browser ต้อง redirect ไปที่
`http://localhost:8080` (host-mapped port) — endpoint ที่ browser ใช้ (`authorization_endpoint`,
`end_session_endpoint`) กับที่ backend ใช้เอง (`token_endpoint`, `jwks_uri`, `userinfo_endpoint`) จึง
**ต้องเป็นคนละ origin กัน** ทำ 2 เรื่องใน `oidcClient.service.js`'s `getConfig()`:

1. Discovery ทำผ่าน internal URL (`provider.issuer`) เสมอ — backend ต้อง resolve host นี้ได้
2. ถ้ามี `provider.publicIssuer` ตั้งไว้ (เฉพาะ Keycloak addon) จะ rewrite field `issuer`,
   `authorization_endpoint`, `end_session_endpoint` ในค่า metadata ที่ discover มาให้เป็น public origin
   ก่อนสร้าง `Configuration` ใหม่ — **ต้อง rewrite `issuer` ด้วย ไม่ใช่แค่ endpoint** เพราะ Keycloak
   รายงาน `iss` (ทั้งใน callback param ตาม RFC 9207 และใน `id_token` claim) ตาม origin ที่ browser ใช้
   จริงตอน authorize ไม่ใช่ตาม origin ที่ตอน discovery ถูกเรียก — ถ้าไม่ rewrite `issuer` ด้วย
   `openid-client` จะ reject callback ด้วย `unexpected "iss" response parameter value` (เจอ bug นี้จริง
   ตอนพัฒนา ดูหัวข้อผลการสแกนด้านล่าง)
3. **`redirect_uri` ที่ส่งไป token exchange ต้องสร้างจาก `env.FRONTEND_ORIGIN` เสมอ ห้ามใช้
   `req.protocol`/`req.get('host')`** — เพราะ request ที่ backend เห็นถูก Vite proxy (`changeOrigin:
   true`) เปลี่ยน Host header เป็น `backend:4000` ไปแล้ว ถ้าเอาไปสร้าง `redirect_uri` จะไม่ตรงกับตัวที่
   ใช้ตอน authorize request จริง (ที่ browser เห็นคือ `localhost:5173`) แล้ว provider จะ reject ด้วย
   `invalid_grant: Incorrect redirect_uri` (เจอ bug นี้จริงเช่นกัน)

### การ match/สร้าง user จาก external identity (`sso.service.js`)

ลำดับการตัดสินใจใน `findOrCreateUserFromIdentity()`:

1. มี `oauth_identities` row ที่ตรง `(provider, providerUserId)` อยู่แล้ว → คืน user เดิม
2. Email ที่ provider ส่งมา **verified** และตรงกับ user ที่มีอยู่ → link identity เข้ากับ user เดิม
   (เพิ่ม row ใน `oauth_identities`) **เฉพาะกรณี verified เท่านั้น** — email ที่ยังไม่ verified อาจเป็น
   ของคนอื่นที่ไม่ได้เป็นเจ้าของ address นั้นจริง ถ้า auto-link ให้จะกลายเป็นช่องให้ยึด account คนอื่นได้
3. Email ตรงกับ user ที่มีอยู่ แต่**ไม่ verified** → ไม่ link (เหตุผลข้อ 2) **และไม่เอา email นั้นมาใช้ซ้ำ
   กับ user ใหม่ด้วย** (จะชน `UNIQUE` constraint) → ตกไปใช้ placeholder แทน
4. ไม่มี user ให้ link เลย → สร้างใหม่ ถ้า provider ส่ง email มาและไม่ชนกับใคร ใช้ email จริงได้เลย
   (ไม่ต้องรอ verified เพราะเป็น account ใหม่ ไม่มี account เดิมให้ยึด) ถ้าไม่มี email เลย (เช่น LINE ที่
   ไม่ได้รับสิทธิ์ email permission) ใช้ placeholder รูปแบบ `<provider>.<providerUserId>@sso.local`

User ที่สร้างจาก SSO: `password_hash = NULL`, `role = 'user'`, `must_change_password = FALSE` —
`users.password_hash` เปลี่ยนเป็น nullable แล้ว (migration `002_add_sso.sql`) เพราะ account กลุ่มนี้ไม่มี
รหัสผ่าน local ให้ตั้งแต่แรก (`/auth/me` คืน field `hasPassword` ให้ frontend ซ่อนปุ่ม "เปลี่ยนรหัสผ่าน")

**Admin disable account ต้องบล็อกทุกช่องทาง login รวม SSO ด้วย** — เช็ค `user.status === 'disabled'`
ใน `sso.controller.js`'s `handleCallback` ก่อนออก pre-auth cookie (ไม่ใช่แค่ path password login) ไม่งั้น
admin disable ไปแล้ว user ที่ link ไว้กับ Keycloak/Facebook/LINE ยัง login กลับเข้ามาได้อยู่

**บัญชี lockout (`failed_login_attempts`/`locked_until`) ตั้งใจไม่เอามาเช็คกับ SSO login** — เพราะ
attacker รู้แค่ email ของเหยื่อก็ยิง `/api/auth/login` ผิดรหัส 5 ครั้งเพื่อ lock ได้โดยไม่ต้องรู้อะไรเพิ่ม
ถ้า SSO ก็ถูกบล็อกด้วย จะกลายเป็นเปิดช่องให้ DoS ผู้ใช้ SSO ได้ง่าย ๆ จากแค่รู้ email เขา — ต่างจาก
`status: disabled` ที่เป็นการกระทำของ admin โดยตรง ไม่ใช่สิ่งที่ attacker ข้างนอกกระตุ้นให้เกิดได้เอง

## Passkey (WebAuthn / FIDO2)

ใช้ [SimpleWebAuthn](https://simplewebauthn.dev) v14 (`@simplewebauthn/server` + `@simplewebauthn/browser`) — ไม่เขียน
CBOR/COSE/signature verification เอง เหตุผลเดียวกับ `openid-client` ไฟล์หลัก: `services/passkey.service.js` (DB + verify),
`controllers/passkey.controller.js`, `routes/passkey.routes.js` (mount ที่ `/api/auth/passkeys`), migration `004_passkeys.sql`,
`frontend/src/lib/passkeys.js` (ceremony หนึ่งรอบ = options → browser → verify)

**ใช้ได้ 2 บทบาท (ผู้ใช้เลือกให้มีทั้งคู่):**

1. **Login แบบไม่ใช้รหัสผ่าน** (`/login/options` + `/login/verify`) ออก session เต็มตรง ๆ — **นี่คือข้อยกเว้นเดียวของกฎ "ทุก
   login ต้องผ่าน pre-auth stage"** และไม่ได้ขัดกับเจตนา "บังคับ 2FA" เพราะ server บังคับ `requireUserVerification: true`
   (เช็ค flag UV ใน authenticator data ที่ถูกเซ็นมา ไม่ใช่แค่ขอผ่าน options ที่ client ข้ามได้) → passkey + biometric/PIN เป็น
   multi-factor ในตัว (NIST SP 800-63B-4 §3.1.7) **ห้ามลด `userVerification` ของ path นี้เป็น `preferred`** ไม่งั้นมันจะกลายเป็น login
   ปัจจัยเดียวจริง ๆ
2. **แทนโค้ด TOTP ในขั้น verify** (`/2fa/options` + `/2fa/verify`, ต้องมี pre-auth cookie stage `verify`) — ปัจจัยแรกผ่านแล้ว
   จึงใช้ UV `preferred`/ไม่บังคับ, `allowCredentials` จำกัดเฉพาะของ user นั้น, ผิดแล้วนับเข้า 2FA lockout ตัวเดียวกับ TOTP
   (`recordTwoFactorFailure`) ผ่าน `loadPreAuthUser` เหมือนกัน — ถ้า 2FA ถูกล็อกอยู่ path นี้ก็ใช้ไม่ได้ด้วย (แต่ passwordless
   ยังใช้ได้ เพราะคนที่เดาโค้ดผิดจนล็อกไม่ควรทำให้เจ้าของที่ถือ passkey เข้าไม่ได้)

**ลงทะเบียนต้อง step-up ด้วย TOTP** (`/register/options` รับ `{ code }`) — ใช้ `requireTotpStepUp()` ใน
`auth.controller.js` ตัวเดียวกับ regenerate backup codes (แยกออกมาเป็นฟังก์ชันในรอบนี้) เหตุผลเดียวกัน: passkey คือ credential
ที่ข้ามทั้งรหัสผ่านและ TOTP ได้ ถ้าแค่ session ก็เพิ่มได้ session ที่ถูกขโมยจะฝัง passkey ถาวรได้ แถวใน `webauthn_challenges`
(purpose `register`, ผูก `user_id`) คือหลักฐานว่า step-up ผ่านแล้วสำหรับ `/register/verify` — ต้องเช็ค `challenge.user_id ===
req.user.id` เสมอ ลงทะเบียนด้วย `residentKey: required` (passwordless ต้องใช้ discoverable credential), `userVerification:
required`, `attestationType: 'none'` และ `excludeCredentials` กันลงอุปกรณ์เดิมซ้ำ

**Challenge เก็บฝั่ง server ใช้ได้ครั้งเดียว** — cookie `webauthn_challenge` เก็บแค่ UUID ของแถวใน `webauthn_challenges`
(ไม่ต้องมี secret ใหม่) `consumeChallenge()` ทำ `DELETE ... WHERE id AND purpose AND expires_at > now() RETURNING` ก่อนตรวจ
ทุกครั้ง ไม่ว่าจะผ่านหรือไม่ — ถ้าใช้ signed cookie แบบ `sso_state` จะ replay ได้จนหมดอายุ และ request ที่ยิงพร้อมกันได้ challenge
ไปแค่ตัวเดียว cookie ที่ไม่ใช่ UUID ถูกกรองด้วย `uuidSchema` ก่อนถึง Postgres (ไม่งั้น 500) แถวที่หมดอายุถูกลบตอนสร้างแถวใหม่

**กติกาอื่นที่ต้องรักษา:**

- `expectedOrigin`/`expectedRPID` มาจาก `env.WEBAUTHN_ORIGIN`/`WEBAUTHN_RP_ID` (default จาก `FRONTEND_ORIGIN`) **ห้ามมาจาก
  request** — บทเรียนเดียวกับ `redirect_uri` ของ SSO (Vite proxy เปลี่ยน Host) passkey ผูกกับ RP ID ถาวร เปลี่ยนแล้วของเดิมใช้ไม่ได้
- User handle = UUID ของ user (ไม่ใช่ email — WebAuthn §14.6.1) และ `verifyAuthentication()` เช็คว่า `userHandle` ที่
  authenticator ส่งกลับมาตรงกับเจ้าของ credential
- Passwordless เช็ค `status === 'disabled'` เหมือนทุกช่องทาง, **ไม่เช็ค password lockout** (เหตุผลเดียวกับ SSO), และปฏิเสธถ้า
  `totp_enabled = false` (ไม่ควรเกิดได้ แต่ passkey ห้ามกลายเป็นทางถือ session โดยไม่มี TOTP เป็นทางกู้บัญชี)
- Admin reset 2FA (`resetTwoFactor`) **ลบ passkey ทั้งหมดของ user ด้วย** — reset 2FA = "อุปกรณ์หาย"
- Signature counter ถอยหลัง (สัญญาณ authenticator ถูก clone) SimpleWebAuthn reject ให้เอง passkey ที่ sync ข้ามเครื่องรายงาน 0 เสมอ (ปกติ)
- Rate limit: `passkeyOptionsLimiter` (30/5 นาที ต่อ IP) กับ endpoint สร้าง challenge, `loginLimiter` กับ `/login/verify`,
  `twoFaLimiter` กับ `/2fa/verify` และ `/register/options` (ตรวจโค้ด TOTP)
- Audit event: `passkey_registered`, `passkey_register_failed`, `passkey_register_stepup_failed`, `passkey_deleted`,
  `passkey_login_success`, `passkey_login_failed` (metadata `reason`), `2fa_passkey_success`, `2fa_passkey_failed`

## Token/Cookie ที่ใช้ (ทั้งหมดเป็น httpOnly, SameSite=Lax)

| Cookie | Secret env var | อายุ | ใช้ทำอะไร |
|---|---|---|---|
| `pre_auth_token` | `PRE_AUTH_TOKEN_SECRET` | 5 นาที (`PRE_AUTH_TOKEN_TTL`) | คั่นระหว่างผ่านรหัสผ่านแล้วกับผ่าน 2FA แล้ว เรียก API อื่นไม่ได้เลย |
| `access_token` | `ACCESS_TOKEN_SECRET` | 15 นาที (`ACCESS_TOKEN_TTL`) | ใช้เรียก API ที่ต้อง login |
| `refresh_token` | `REFRESH_TOKEN_SECRET` | 7 วัน (`REFRESH_TOKEN_TTL`) | ขอ access token ใหม่ผ่าน `/api/auth/refresh`, hash (SHA-256) เก็บใน DB เพื่อ revoke ได้ |
| `sso_state` | `SSO_STATE_SECRET` | 10 นาที | CSRF state + OIDC nonce + PKCE code_verifier ระหว่าง redirect ไป IdP แล้วกลับมา |
| `webauthn_challenge` | — (ไม่เซ็น: เป็นแค่ UUID ของแถวใน `webauthn_challenges`) | 5 นาที | ชี้ไปที่ challenge ของ passkey ceremony ที่กำลังทำ ถูกลบทิ้งตอนใช้ครั้งแรก |

ใช้ secret **คนละตัวกันทุก cookie** โดยตั้งใจ — ป้องกัน token ประเภทหนึ่งถูกใช้ปลอมเป็นอีกประเภทได้ถ้าหลุด
`jwt.sign`/`jwt.verify` ทุกที่ pin `algorithm: 'HS256'` ตรง ๆ ไม่พึ่ง default inference ของ library

`refresh_token` มีการ **rotate ทุกครั้งที่ใช้** (ตัวเก่าถูก revoke + ตั้ง `replaced_by` เป็น jti ตัวใหม่,
ออกตัวใหม่ทันที) ถ้ามีคนเอา refresh token ที่**ถูก rotate ไปแล้ว**มาใช้ซ้ำ (สัญญาณว่าโดนขโมย token) ระบบจะ
revoke session ทั้งหมดของ user คนนั้นทันที (`revokeAllForUser` ใน `token.service.js`) — **เฉพาะตัวที่
`replaced_by` มีค่าเท่านั้น** token ที่ถูก revoke เพราะ logout/เปลี่ยนรหัสผ่าน/admin แค่ตอบ 401 เฉย ๆ
(เจอจริงตอนเขียน smoke test: ถ้านับทุก token ที่ revoke เป็น "ถูกขโมย" เครื่องเก่าที่ยัง refresh อยู่จะลาก
session ใหม่ที่เพิ่งได้จากการเปลี่ยนรหัสผ่านให้หลุดไปด้วย) การ rotate ทำใน **transaction เดียว**
(`withTransaction` ใน `config/db.js`): lock แถว user → lock แถว token → insert ตัวใหม่ → ตั้ง `revoked_at` + `replaced_by` —
request ที่ยิงพร้อมกันด้วย token เดียวกันสำเร็จได้แค่ตัวเดียว ตัวที่แพ้ถือเป็น reuse **ห้าม `throw` ใน transaction ตอนเจอ reuse** เพราะ
rollback จะยกเลิกการ revoke ทั้งหมดไปด้วย ต้องคืน outcome ให้ commit ก่อนแล้วค่อย throw ข้างนอก `revokeAllForUser` lock แถว user ตัวเดียวกัน
refresh ที่วิ่งคู่กับการเปลี่ยนรหัสผ่านจึงแทรก token ใหม่หลุดรอดไปไม่ได้

`change-password` revoke refresh token ทุกตัวของ user แล้วออก session ใหม่ให้เครื่องที่เปลี่ยน (`issueFullSession`)
— การเปลี่ยนรหัสผ่านมักเป็นการตอบสนองต่อการสงสัยว่าบัญชีหลุด session เก่าจึงไม่ควรอยู่ต่อ (access token
เดิมที่ออกไปแล้วยังใช้ได้จนหมดอายุ 15 นาที เพราะเป็น stateless JWT — ข้อจำกัดที่รู้อยู่แล้ว)

**`must_change_password` บังคับที่ API ด้วย** — `requireAuth` ตอบ 403 `code: 'password_change_required'`
(`PasswordChangeRequiredError`) ยกเว้น `/auth/me` กับ `/auth/change-password` ที่ใช้ `requireAuthAllowingPasswordChange` เดิมบังคับแค่
redirect ใน UI ครั้งเดียว ถือรหัสชั่วคราวแล้วเรียก API ตรงได้เลย route ใหม่ใช้ `requireAuth` เสมอ ฝั่ง frontend `passwordCurrentGuard` พากลับไป
`/change-password`

**Frontend refresh เอง** (`api.js`): ได้ `401` → `POST /auth/refresh` หนึ่งครั้งแล้วยิง request เดิมซ้ำ — เดิมไม่มีเลย
ผู้ใช้หลุดทุก 15 นาทีทั้งที่ refresh cookie อายุ 7 วัน (Gemini review ชี้) **เฉพาะ 401 ที่มี `code: 'session'`** — คือ
`SessionExpiredError` (`utils/errors.js`) ที่ `verifyAccessCookie`/`requireAuth` โยนเมื่อ access cookie ไม่มี/หมดอายุ/ผิดประเภท
401 อื่นเป็นคำตอบจริง ห้าม refresh แล้วส่งซ้ำ (เช่น "Current password is incorrect" ของ change-password — รอบแรกใช้รายการ path
ยกเว้นแล้วพลาดจุดนี้ ทำให้รหัสผิดถูกส่งสองครั้งและกินโควตา `loginLimiter` สองเท่า, challenge passkey หมดอายุ, ขั้น pre-auth) ใช้ code
แทนรายการ path เพื่อไม่ต้องไล่ตามว่า controller ไหนโยน 401 เพิ่ม — **ถ้าเพิ่ม 401 ใหม่ที่หมายถึง "session หมด" ต้องใช้
`SessionExpiredError`** ส่วน 401 ของ `/auth/refresh` เองห้ามติด code นี้ (refresh จะรอตัวเองจนค้าง) **refresh ห้ามแข่งกัน**: reuse
detection ข้างบนจะมอง refresh สองตัวที่ใช้ token เดียวกันเป็นการขโมยแล้ว revoke ทุก session จึงรวม refresh ในแท็บเดียวเป็น promise เดียว
และใช้ `navigator.locks` ข้ามแท็บ (แท็บที่ได้ lock ทีหลังส่ง cookie ตัวใหม่ที่ rotate แล้ว) UI test ลบ cookie `access_token` แล้วต้องยังอยู่
หน้า profile และใส่รหัสเดิมผิดต้องเห็น request `change-password` ครั้งเดียวไม่มี refresh smoke test เช็คว่า 401 ไหนมี/ไม่มี tag
`issueRefreshCookie` ลบแถว `refresh_tokens` ที่หมดอายุของ user นั้นทุกครั้งที่ออกตัวใหม่ (แถวที่ rotate แล้วแต่ยังไม่หมดอายุต้องเก็บไว้ให้ reuse detection)

## ทำไม hash บางอย่าง แต่เข้ารหัส (encrypt) บางอย่าง

| ข้อมูล | วิธีเก็บ | เหตุผล |
|---|---|---|
| รหัสผ่านผู้ใช้ | bcrypt hash (`utils/password.js`) | ไม่ต้องใช้ค่าจริงอีกเลย เทียบด้วย bcrypt.compare ได้ |
| Backup codes | bcrypt hash (`utils/backupCodes.js`) | เป็น secret ที่ low-entropy เหมือนรหัสผ่าน ใช้ครั้งเดียวทิ้ง เทียบอย่างเดียวพอ |
| TOTP secret | AES-256-GCM encrypt (`utils/crypto.js`) | **ต้อง decrypt กลับมาค่าจริงได้** เพื่อเอาไปคำนวณโค้ด TOTP รอบต่อไป จะ hash แบบ one-way ไม่ได้ |
| Passkey public key | เก็บตรง ๆ (`webauthn_credentials.public_key`, COSE_Key) | เป็น public key — หลุดไปก็ใช้ login ไม่ได้ private key ไม่เคยออกจาก authenticator |
| Refresh token | SHA-256 hash (`token.service.js`) | เป็น token ที่ entropy สูงมากอยู่แล้ว (สุ่มจาก JWT) ไม่ต้องพึ่ง bcrypt ที่ตั้งใจให้ช้า แค่ทนพอสำหรับ compare |

`TOTP_ENCRYPTION_KEY` (32 bytes / 64 hex chars) ต้องถูกตั้งเองผ่าน `.env` — ไม่มี default เพราะถ้า
default ถูก commit เข้า repo จะทำให้ TOTP secret ทุกอันในฐานข้อมูล decrypt ได้จากคนนอก

`crypto.createCipheriv`/`createDecipheriv` ใน `utils/crypto.js` pin `authTagLength: 16` ตรง ๆ
(ไม่พึ่ง default ของ Node) แล้ว `decryptSecret` เช็คความยาว auth tag ที่อ่านมาก่อน `setAuthTag` — กัน
truncated-tag forgery attack ที่ auth tag สั้นกว่าที่ควรทำให้ปลอม ciphertext ได้ง่ายขึ้น (Semgrep เจอจริง
ตอน scan รอบแรก ดูหัวข้อผลการสแกนด้านล่าง)

## RBAC

Permission map แบบ centralised อยู่ที่ [backend/src/config/permissions.js](backend/src/config/permissions.js)

```js
PERMISSIONS = {
  'users:read':  ['admin', 'manager'],
  'users:write': ['admin'],
  'audit:read':  ['admin'],
}
```

Middleware `requirePermission(permission)` ([backend/src/middleware/rbac.middleware.js](backend/src/middleware/rbac.middleware.js))
เช็ค role ของ `req.user` กับ map นี้ — เพิ่ม permission หรือ role ใหม่แก้ที่ไฟล์นี้ไฟล์เดียว ไม่ต้อง
ไล่แก้ทุก route

Route ฝั่ง admin (`/api/admin/*`) ทุกตัวผ่าน `requireAuth` ก่อนเสมอ (ต้อง login และ 2FA แล้ว) แล้วค่อย
เช็ค permission เพิ่ม — เพราะฉะนั้น `manager` เข้าดูรายชื่อ user ได้ (`users:read`) แต่แก้ role/สร้าง/
reset อะไรไม่ได้เลย (`users:write` เฉพาะ admin)

Admin แก้ role/สถานะของ**ตัวเอง**ให้หลุดจาก admin หรือ disable ตัวเองไม่ได้ (กันล็อกตัวเองออกจากระบบ)
ดู guard ใน [backend/src/controllers/admin.controller.js](backend/src/controllers/admin.controller.js) `patchUser`
— `:id` ทุก route ผ่าน `parseUserId()` (zod `uuid()` แล้ว `toLowerCase()`) ก่อนเสมอ: id ที่ไม่ใช่ UUID ได้ 404
แทน 500 จาก Postgres และ guard ข้างบนเทียบ string ตรง ๆ ถ้าไม่ normalize ตัวพิมพ์ admin จะส่ง id ตัวเองแบบ
ตัวพิมพ์ใหญ่ (Postgres รับได้) เพื่อเลี่ยง guard นี้ได้

## ความปลอดภัยอื่น ๆ ที่ implement ไว้

- **Account lockout**: ผิดรหัสผ่านติดกัน `LOGIN_MAX_ATTEMPTS` ครั้ง (default 5) → lock
  `LOGIN_LOCK_MINUTES` นาที (default 15) นับจาก `users.failed_login_attempts`/`locked_until` — พ้นเวลาล็อกแล้วเริ่มนับ 1 ใหม่
  (เดิม counter ค้างที่ 5 พิมพ์ผิดครั้งเดียวหลังปลดล็อกก็โดนล็อกอีก)
- **รหัสผ่านใหม่ไม่เกิน 72 bytes (UTF-8)** ตามขีดจำกัดของ bcrypt (`schemas.js`) ส่วน `loginSchema` ยังรับถึง 128 ตัวอักษร ให้บัญชีที่ตั้งรหัสยาวไว้ก่อนยัง login ได้
- **Admin reset password ก็ปลดล็อกด้วย** (`resetFailedLogins` ถูกเรียกใน `postResetPassword`) —
  ไม่งั้น user ที่โดนล็อกแล้ว admin ช่วยรีเซ็ตรหัสให้ ก็ยัง login ไม่ได้จนกว่าจะครบเวลา ซึ่งขัด
  กับเจตนาของฟีเจอร์ "แอดมินช่วยกู้บัญชี"
- **Rate limit** login (`express-rate-limit`, 20 req / 15 นาที ต่อ IP) และ 2FA verify/setup-confirm
  (10 req / 5 นาที ต่อ IP) แยกกัน — 2FA endpoint เข้มกว่าเพราะโค้ด 6 หลักมีช่องให้เดา
- Error message ตอน login ผิด เป็นข้อความเดียวกันไม่ว่าจะ "ไม่มี email นี้" หรือ "รหัสผ่านผิด"
  (ป้องกัน user enumeration) — **timing ก็ต้องเหมือนกันด้วย** ไม่ใช่แค่ข้อความ: `login` controller เรียก
  `bcrypt.compare` ทุกครั้งไม่ว่า user จะมีจริงหรือไม่ (เทียบกับ `DUMMY_PASSWORD_HASH` คงที่ถ้าไม่มี
  user/ไม่มีรหัสผ่าน local) กัน timing attack ที่เดา email ที่มีอยู่จริงจากความช้าของ response
- `helmet()` ตั้ง security headers เริ่มต้น
- `TRUST_PROXY` **ปิดเป็น `false` โดย default** (ไม่ใช่เปิดไว้เผื่อ) เพราะ docker-compose นี้ไม่มี
  reverse proxy จริงอยู่หน้า backend — เปิดทิ้งไว้โดยไม่มี proxy จริงจะทำให้ client ปลอม
  `X-Forwarded-For` header เพื่อปลอม `req.ip` ได้ ซึ่งจะไปเจาะ rate limiter/account lockout/audit log
  ทั้งหมดที่พึ่ง `req.ip` อยู่ ต้องตั้งเป็นจำนวน hop เอง (เช่น `"1"`) เฉพาะตอนที่มี reverse proxy จริง
  หน้า backend เท่านั้น
- Container ทุกตัวรันเป็น **non-root**: `node` (dev ทั้งคู่ และ backend prod) และ `nginx` (frontend prod) ไม่ใช่ root ตาม default ของ base image

## โครงสร้างไฟล์ backend

```
backend/src/
├── config/       env.js (zod validate ตัวแปรแวดล้อมหลัก, fail fast ถ้าขาด), db.js (pg Pool),
│                 permissions.js (RBAC map), identityProviders.js (SSO registry, soft-fail)
├── db/           migrations/001_init.sql ... 004_passkeys.sql, migrate.js (runner + wait-for-db),
│                 seed.js (bootstrap admin)
├── middleware/   auth (access/pre-auth cookie verify), rbac (permission check), rateLimit (login/2fa/passkey + generalLimiter), csrf (csrf-csrf double-submit + Origin guard), error
├── validators/   schemas.js (zod schema ของทุก request body)
├── services/     user/token/twofa/passkey/audit + oidcClient/facebook/sso (SSO) — business logic ทั้งหมด
├── controllers/  auth, admin, sso, passkey (.controller.js) — บาง แค่ประกอบ
│                 service + ตอบ HTTP
└── routes/       auth.routes.js, admin.routes.js, sso.routes.js, passkey.routes.js
```

Controllers ไม่คุย DB ตรง ๆ — เรียกผ่าน services เท่านั้น ถ้าจะเพิ่ม endpoint ใหม่ ควรเพิ่มฟังก์ชันใน
service ที่เกี่ยวข้องก่อน แล้ว controller ค่อยเรียกใช้

## skills/ และไฟล์ที่เพิ่มรอบหลัง

- `skills/<ชื่อ>/SKILL.md` + `reference/` = Claude Code skill 9 ตัวที่สกัดจากตัวอย่างใน repo (ดู [skills/README.md](skills/README.md))
  **มีสำเนาใน `.claude/skills/` ด้วย** ให้ Claude Code โหลดเองหลัง clone — แก้ skill ต้องแก้ทั้งสองที่ (job `skills-sync` ใน CI ใช้ `diff -r`
  จับถ้าไม่ตรงกัน) CodeQL ข้ามทั้งสองโฟลเดอร์ (`.github/codeql/codeql-config.yml`), Snyk ข้ามผ่าน `.snyk`, Gitleaks allowlist ใน `.gitleaks.toml`
- GitHub Pages เสิร์ฟ `docs/` จาก `main` (<https://nuttkku.github.io/MFA-example-coding/>) — `docs/index.html` redirect ไป `features-canvas.html`
- `main` มี branch protection: บังคับ check 17 ตัว (ดู [CI-CD.md](CI-CD.md#branching-และ-versioning)) — เปลี่ยนชื่อ job ใน CI ต้องแก้ required checks ด้วย
- [SECURITY.md](SECURITY.md) = ช่องทางแจ้งช่องโหว่ (GitHub private vulnerability reporting)
  `reference/` เป็น**สำเนา snapshot** ของไฟล์จริง — **แก้โค้ดจริงที่กระทบ skill ใดแล้วต้องรีเฟรชสำเนา + ปรับ SKILL.md ด้วย**
  ด้วย `bash scripts/check-skill-references.sh --fix` ซึ่งอ่านคู่ไฟล์จาก `scripts/skill-references.txt` (ระบุ source ทีละไฟล์ชัด ๆ —
  **เลิกใช้ loop `cp` ตาม basename** เพราะเคยเอา `backend/package.json` ไปทับ `package.json` ของ skill frontend) job `skills-sync` รัน
  script นี้แบบไม่มี `--fix` ด้วย ไฟล์ใน `reference/` ที่ไม่มีใน manifest ก็ fail `.snyk` ตั้ง `exclude: code: skills/**` เพื่อไม่ให้ Snyk Code
  นับสำเนาซ้ำ (เจอ finding ซ้ำที่ `skills/*/reference/` ตอนแรก)
- `.github/dependabot.yml` อัปเดต npm (backend/frontend/e2e), GitHub Actions, Dockerfile รายสัปดาห์ (grouped minor/patch;
  major ของ `eslint` + `@eslint/*` รวมเป็น group เดียวเพราะเป็น peer กัน แยก PR แล้วพังทั้งคู่; **ignore major ของ `otplib` ฝั่ง backend**
  เพราะ v13 ไม่มี `checkDelta()` แบบเดิมที่ replay protection ใช้ ต้องย้ายเองพร้อมแก้ `twofa.service.js`) —
  ทางอัปเดต dependency ที่ไม่พึ่งโควตา Snyk; `.github/workflows/codeql.yml` + job `osv-scan`/`secret-scan` ใน `ci.yml` + `.gitleaks.toml`
- `generalLimiter` (600 req/15 นาที ต่อ IP) ครอบ router ของ `/auth`, `/auth/passkeys`, `/admin` — limiter เฉพาะ route ซ้อนทับเข้าไป
  (CodeQL `js/missing-rate-limiting` จับ route ที่ไม่มี limiter) **ลำดับ mount ใน `app.js` สำคัญ**: `/api/auth/sso` และ `/api/auth/passkeys` ต้องมา
  ก่อน `/api/auth` เพราะ `router.use()` ของ `authRoutes` ทำงานกับทุก request ใต้ `/api/auth/*` — router ทั้งสามใส่ `generalLimiter` ของตัวเอง ถ้าสลับลำดับ
  จะถูกนับสองครั้ง (เดิม passkey เป็นแบบนั้น เพดานจริงเหลือ ~300)
- `logger.js` เปลี่ยน CR/LF ใน string argument เป็นช่องว่าง (กัน log injection)

## โครงสร้างไฟล์ frontend

```
frontend/src/
├── lib/
│   ├── api.js              fetch wrapper เดียวสำหรับทั้งแอป (credentials: 'include' เสมอ)
│   ├── guards.js            authGuard / adminGuard / userManagementReadGuard สำหรับ route
│   ├── events.js            preventDefault()/self() แทน event modifier ของ Svelte 4
│   ├── passkeys.js          WebAuthn ceremony (options → @simplewebauthn/browser → verify) + ข้อความ error
│   └── stores/
│       ├── auth.js          session state (เรียก GET /auth/me ตอน app mount)
│       └── backupCodes.js   เก็บ backup codes ชั่วคราวในหน่วยความจำ (ไม่ persist) ระหว่างเปลี่ยนหน้า
├── pages/                   1 ไฟล์ต่อ 1 หน้า route
├── components/Navbar.svelte
└── App.svelte                ประกาศ route table ทั้งหมด (ใช้ svelte-spa-router + wrap() สำหรับ guard)
```

Routing ใช้ `svelte-spa-router` (hash-based, `#/...`) — ไม่ใช่ SvelteKit เพราะโปรเจกต์นี้ไม่ต้องการ
SSR หรือ file-based routing แค่ SPA ล้วน ๆ ก็พอกับ scope นี้

`Login.svelte` เรียก `GET /api/auth/sso/providers` ตอน mount เพื่อวาดปุ่ม SSO เฉพาะ provider ที่ backend
enable ไว้จริง (ไม่ hardcode รายชื่อ provider ไว้ฝั่ง frontend) ปุ่มพวกนี้เป็น `<a href>` ธรรมดา (ไม่ใช่
`fetch`) เพราะต้องเป็น browser navigation จริงให้ redirect chain ไป IdP แล้วกลับมาทำงานได้

## คำสั่งที่ใช้บ่อย

```bash
# ครั้งแรก: สร้าง .env ทั้งหมดพร้อม secret สุ่มให้อัตโนมัติ (หรือจะ cp .env.example ทีละไฟล์เองก็ได้)
bash scripts/generate-secrets.sh

docker compose up -d --build      # build + start (ไม่มี Keycloak)
docker compose -f docker-compose.yml -f docker-compose.keycloak.yml up -d --build   # มี Keycloak
docker compose logs -f backend    # ดู log backend (migration/seed จะรันตอน start อัตโนมัติ)
docker compose down                # หยุด (เก็บ data ไว้) - ถ้ารันแบบมี Keycloak ต้องใส่ -f สองไฟล์เหมือนกัน
docker compose down -v             # หยุด + ลบ volume postgres (รีเซ็ตฐานข้อมูลทั้งหมด)

(cd backend && npm test && npm run lint)   # unit test (node:test, ไม่ต้องมี DB) + ESLint
(cd frontend && npm run lint)              # ESLint + eslint-plugin-svelte
npx prettier@3.9.10 --check .             # รูปแบบโค้ด .js (ดู .prettierignore)
bash scripts/smoke-test.sh         # ยิง API จริงทดสอบ flow หลักทั้งหมด (ต้อง up -d ไว้ก่อน)
(cd e2e && npm ci && npx playwright install chromium && node ui-test.mjs)   # ทดสอบผ่านหน้าเว็บจริง (ต้องใช้ DB ใหม่: down -v แล้ว up ก่อน)
```

ไม่มี migration/seed command ที่ต้องรันแยกมือ — `backend/src/server.js` เรียก `runMigrations()`
แล้ว `seedAdmin()` + `seedTestUser()` ก่อน `app.listen()` ทุกครั้งที่ container start (idempotent ทั้งคู่)

`seedTestUser()` ([backend/src/db/seed.js](backend/src/db/seed.js)) สร้างบัญชี role `user` เพิ่มจาก
`TEST_USER_EMAIL`/`TEST_USER_PASSWORD` (default: `user@example.com` / `UserTest123`) — เพื่อให้มีบัญชี
ทั้ง 2 สิทธิ์ (`admin` จาก `seedAdmin()`, `user` จากตัวนี้) พร้อมทดสอบ RBAC ได้ทันทีโดยไม่ต้องสร้างมือก่อน
ต่างจาก `ADMIN_EMAIL`/`ADMIN_PASSWORD` ที่**ไม่มี default** (บังคับตั้งเอง) ตัวนี้มี default เพราะเป็นแค่
ความสะดวกสำหรับทดสอบ ไม่ใช่ขั้นตอน bootstrap ที่จำเป็น และตั้งใจ**ไม่บังคับเปลี่ยนรหัสผ่าน**
(`must_change_password: FALSE`) เพื่อให้ login ทดสอบได้ทันทีไม่มี friction เพิ่ม — แต่ยังต้องผ่าน 2FA
setup บังคับเหมือนบัญชีอื่นทุกบัญชี (ไม่มีทางลัดตรงนี้ ต่อให้เป็นบัญชีทดสอบก็ตาม)

**บัญชีนี้ auto-seed เฉพาะเมื่อ `NODE_ENV !== 'production'`** — `seedTestUser()` เช็ค `isProduction`
เป็นเงื่อนไขแรกแล้ว return ทันทีถ้าเป็น production ไม่แตะฐานข้อมูลเลย เจตนาคือไม่ให้บัญชีทดสอบที่มี
รหัสผ่าน default หลุดเข้าไปอยู่ในฐานข้อมูลจริงโดยที่ไม่มีใครรู้ตัว (ต่างจาก `ADMIN_EMAIL`/`ADMIN_PASSWORD`
ที่ต้อง seed เสมอไม่ว่า environment ไหน เพราะเป็น bootstrap ที่จำเป็นต่อการใช้งานระบบ — ไม่มีทาง "ข้าม"
ได้เหมือนบัญชีทดสอบ) เพราะฉะนั้นถ้า deploy ด้วย `NODE_ENV=production` บัญชีนี้จะไม่ถูกสร้างเลยตั้งแต่ต้น
ไม่ต้องมาลบทีหลัง

## สิ่งที่ตั้งใจไม่ทำ (scope ที่ตัดออกเพื่อความง่าย)

- **ไม่มี public self-registration ด้วยรหัสผ่าน** — เจตนาให้เป็นระบบปิดที่ admin สร้าง user ด้วยรหัสผ่าน
  ให้เท่านั้น (`ระบบบริหารจัดการ user` ตามที่ระบุ requirement) **แต่ SSO เป็นข้อยกเว้นที่ตั้งใจ**: login
  ผ่าน Facebook/LINE/Keycloak/OIDC ครั้งแรกจะสร้าง account ให้อัตโนมัติ (self-service) เพราะ IdP ภายนอก
  เป็นคนยืนยันตัวตนแทนแล้ว — ยังคงต้องผ่าน 2FA บังคับเหมือน user ทุกคน ไม่ใช่ทางลัด
- ไม่มี "remember this device" / trusted device สำหรับข้าม 2FA — ตั้งใจให้ 2FA บังคับทุกครั้งที่ login
  แบบเข้มที่สุด ตรงตาม requirement "Force ทุก User" (รวม login ผ่าน SSO ด้วย)
- ไม่มี SMS/email OTP เป็น fallback (มีแต่ backup codes) — ลดความซับซ้อนของการต่อ third-party service
  ในตัวอย่างเพื่อการเรียนรู้
- Rate limiter ใช้ in-memory store เป็นค่าเริ่มต้น (พอสำหรับ instance เดียว) — ถ้าตั้ง `REDIS_URL` จะใช้ Redis ร่วมกันผ่าน
  `rate-limit-redis` (`config/redis.js` + `docker-compose.redis.yml`) แต่ละ limiter มี prefix ของตัวเอง (`rl:login:` ฯลฯ)
  ใช้ `rate-limit-redis@6` คู่กับ `express-rate-limit` v8 และ `redis@6` (node-redis 6 ใช้ RESP3 เป็นค่าเริ่มต้น; ทดสอบ smoke test ผ่าน `docker-compose.redis.yml` แล้ว counter ของทุก limiter อยู่ใน Redis — CI ไม่ได้รันแบบมี Redis) Redis ล่มตอน request → route ที่มี limiter
  ตอบ 500 (ตั้งใจไม่ fail-open) เชื่อมต่อด้วย top-level await ตอน import เพราะ store โหลด Lua script ทันทีที่สร้าง
- **Account lockout ไม่ครอบคลุม SSO login** (ดูเหตุผลเต็มในหัวข้อ SSO ด้านบน) — ตั้งใจ ไม่ใช่ช่องโหว่ที่ลืมปิด (เช่นเดียวกับ passkey login)
- **ไม่มีบัญชีแบบ passkey อย่างเดียว** — ต้องตั้ง TOTP ก่อนลงทะเบียน passkey ได้ เพื่อให้มีทางกู้บัญชีเสมอ และยังไม่ทำ
  conditional UI (passkey autofill) / Signal API ให้ frontend เรียบง่าย
- *(เดิม: CI ไม่ทดสอบ Keycloak — ตอนนี้มี job `keycloak-test` ใช้ Playwright กรอกฟอร์ม Keycloak จริงแล้ว ดู [CI-CD.md](CI-CD.md))*
  ส่วน Facebook/LINE ยังทดสอบอัตโนมัติไม่ได้ (ต้องใช้บัญชีจริงของ provider)

## ผลการสแกนความปลอดภัย

สแกนรอบแรก 2 รอบตามที่ requirement กำหนด (รอบ 1 ก่อนเพิ่ม SSO, รอบ 2 หลังเพิ่ม SSO) ด้วย `npm audit` +
[Semgrep](https://semgrep.dev) (`p/security-audit`, `p/secrets`, `p/javascript`, `p/nodejsscan`)
ผ่าน Docker image `semgrep/semgrep` (ไม่ต้องติดตั้งอะไรบนเครื่อง) ร่วมกับ manual review — คำสั่งเต็มอยู่ที่
[CI-CD.md](CI-CD.md#รันเหมือน-ci-บนเครื่องตัวเอง-ก่อน-push)

### รอบ 1 (ก่อนเพิ่ม SSO) — แก้แล้วทุกจุด

| จุดที่เจอ | เครื่องมือที่เจอ | การแก้ |
|---|---|---|
| `createCipheriv`/`createDecipheriv` (AES-256-GCM) ไม่ pin `authTagLength` | Semgrep (`gcm-no-tag-length`) | pin `authTagLength: 16` ทั้ง encrypt/decrypt + เช็คความยาว tag ก่อน `setAuthTag` |
| ทั้ง 2 Dockerfile ไม่ประกาศ `USER` (รันเป็น root) | Semgrep (`dockerfile.security.missing-user`) | เพิ่ม `chown -R node:node /app` + `USER node` |
| Login timing leak: ข้าม `bcrypt.compare` ถ้าไม่เจอ user ทำให้ตอบเร็วกว่า user ที่มีจริงแต่รหัสผ่านผิด | Manual review | เรียก `bcrypt.compare` เสมอ เทียบกับ `DUMMY_PASSWORD_HASH` ถ้าไม่มี user/ไม่มีรหัสผ่าน |
| `trust proxy` เปิดไว้ตลอด (`1`) ทั้งที่ไม่มี reverse proxy จริงหน้า backend | Manual review | เปลี่ยนเป็น `TRUST_PROXY` env var, default `false`, ให้ตั้งเป็นจำนวน hop เองเฉพาะตอนมี proxy จริง |
| `jwt.verify` ไม่ pin `algorithms` (พึ่ง default inference ของ library) | Manual review | pin `algorithms: ['HS256']` ทุกจุดที่ verify, `algorithm: 'HS256'` ตอน sign |
| Password field ไม่มี max length (bcrypt truncate เกิน 72 bytes แบบไม่มีใครรู้) | Manual review | เพิ่ม `.max(128)` ทุก schema ที่รับรหัสผ่าน/รหัสผ่านเดิม |
| Vite dev server เปิด CORS แบบ allow-all โดย default (`server.cors` default `true`) | `npm audit` (esbuild GHSA-67mh-4wv8-2f99, ทางอ้อม) | ตั้ง `server.cors: false` ใน `vite.config.js` — app นี้ไม่ต้องพึ่ง cross-origin request ถึง dev server เลย |

**Finding ที่ปล่อยผ่านโดยตั้งใจ** (`npm audit` ฝั่ง frontend — **แก้แล้วในรอบ 4** ด้วยการย้ายเป็น Svelte 5 +
Vite 8 ย่อหน้านี้เก็บไว้เป็นประวัติ): Svelte SSR XSS advisories (หลายตัว) กับ
esbuild dev-server CORS advisory ยังเจออยู่ในทุก patch ของ svelte@4.x/vite@5.x/esbuild@0.21.x ที่มี
(ไม่มี non-breaking patch ที่แก้ได้ — ต้อง major upgrade เป็น Svelte 5 + Vite 6+ ซึ่งเปลี่ยน reactivity
model ทั้งหมด นอกสโคปของงานนี้) ตรวจแล้วว่า **ไม่มี code path ที่ exploit ได้จริงในแอปนี้**: ไม่มีการเรียก
SSR (`svelte/server`) และไม่มีการใช้ `{@html ...}` ที่ไหนเลย (grep ยืนยันแล้ว) — SSR-XSS advisories ทั้งหมด
ต้องมี SSR ถึงจะ exploit ได้ ส่วน esbuild CORS advisory เฉพาะ `esbuild.serve()` ที่แอปนี้ไม่ได้เรียกตรง ๆ
(Vite ใช้ esbuild เป็น library ไม่ใช่ spawn server ของมันเอง) บันทึกไว้เป็นแนวทางต่อยอดใน README แทน

### รอบ 2 (หลังเพิ่ม SSO) — แก้แล้วทุกจุด

| จุดที่เจอ | เครื่องมือที่เจอ | การแก้ |
|---|---|---|
| Login ด้วย email ที่ตรงกับ user เดิมแต่ **ไม่ verified** จาก provider จะเอา email นั้นไปสร้าง user ใหม่ซ้ำ → ชน `UNIQUE` constraint ที่ DB (500 error) | Manual review + reproduce จริงด้วย Keycloak test user | แยก "ควร link ไหม" (ต้อง verified) ออกจาก "ควรใช้ email จริงกับ user ใหม่ไหม" (ใช้ได้ถ้าไม่ชนใคร) ดู `findOrCreateUserFromIdentity` |
| Admin สั่ง disable account แล้ว user ที่ link ไว้กับ Keycloak/Facebook/LINE ยัง login ผ่าน SSO เข้ามาได้อยู่ (เช็ค `status` แค่ path password login) | Manual review + reproduce จริง | เพิ่มเช็ค `user.status === 'disabled'` ใน `sso.controller.js`'s `handleCallback` ก่อนออก pre-auth cookie |
| Redirect ไป Keycloak's authorization_endpoint ใช้ internal host (`keycloak:8080`) ที่ browser resolve ไม่ได้ | เจอตอนรัน end-to-end จริงกับ Keycloak (ไม่ใช่ scanner) | internal/public issuer split ใน `oidcClient.service.js` (ดูหัวข้อ SSO ด้านบน) |
| `iss` callback parameter/`id_token` claim ไม่ตรงกับ configured issuer หลัง rewrite แค่ endpoint (ไม่ได้ rewrite `issuer` เอง) | เจอตอนรัน end-to-end จริงกับ Keycloak | เพิ่ม `issuer` เข้าไปใน field ที่ rewrite เป็น public origin ด้วย |
| Token exchange ล้มเหลวด้วย `invalid_grant: Incorrect redirect_uri` เพราะสร้าง `redirect_uri` จาก `req.get('host')` ที่ถูก Vite proxy เปลี่ยนเป็น `backend:4000` | เจอตอนรัน end-to-end จริงกับ Keycloak | สร้าง `redirect_uri`/`currentUrl` จาก `env.FRONTEND_ORIGIN` เสมอ ไม่ใช่จาก request object |

**False positive ที่ตรวจแล้วไม่ใช่ปัญหา**: Semgrep เจอ `DUMMY_PASSWORD_HASH` ใน `utils/password.js` เป็น
"hardcoded secret"/"bcrypt hash detected" — ค่านี้ไม่ใช่ credential จริง เป็น hash คงที่ที่ตั้งใจ hardcode
ไว้เพื่อให้ timing ของ `bcrypt.compare` เท่ากันทุก path (ดูหัวข้อ timing attack ด้านบน) เปิดเผยค่านี้ไม่ทำให้
ใครเข้าระบบได้ เพราะไม่ผูกกับ user จริงคนไหนเลย

### รอบ 3 (เพิ่ม Trivy image scanning เข้า CI) — แก้แล้วทุกจุดที่แก้ได้จริง

| จุดที่เจอ | เครื่องมือที่เจอ | การแก้ |
|---|---|---|
| `libssl3`/`libcrypto3` (OpenSSL) ของ Alpine base image เก่ากว่า patch ล่าสุด (`CVE-2026-45447`) | Trivy | เพิ่ม `RUN apk update && apk upgrade --no-cache` ในทั้ง 2 Dockerfile ให้ดึง OS package security patch ล่าสุดตอน build เสมอ |

**False positive ที่ตรวจแล้วไม่ใช่ปัญหา** (ยืนยันด้วยการเปิดเข้าไปดูใน image จริง ไม่ใช่เดา):

- npm CLI มี dependency ของตัวเอง (`tar`, `glob`, `minimatch`, `cross-spawn`, `sigstore`, ...) อยู่ใต้
  `/usr/local/lib/node_modules/npm/node_modules/` — เป็นของ npm ใช้ตอนติดตั้ง package เท่านั้น ไม่ใช่
  ของแอปเรา (แอปอยู่ที่ `/app/node_modules`) และไม่ถูกเรียกใช้ตอน container รันจริง (`npm run dev`
  แค่ spawn nodemon ไม่แตะ path การติดตั้ง/แตกไฟล์ที่ CVE พวกนี้อยู่) → ตัดออกจากการสแกนด้วย
  `--skip-dirs` ใน `ci.yml` แทนการ ignore เป็นราย CVE เพราะ base image จะมี CVE ใหม่ในกลุ่มนี้โผล่มา
  เรื่อย ๆ ทุกครั้งที่อัปเดต
- *(สองข้อด้านล่างเป็นประวัติ — exclusion ทั้งคู่ถูกลบออกแล้วในรอบ 4 เพราะ Vite 8 ไม่ใช้ esbuild และแก้ CVE
  ของ vite แล้ว)*
- `esbuild` (dependency ของ Vite) เป็น binary compile จาก Go — Trivy อ่าน Go stdlib module ที่ฝังอยู่
  ในตัว binary ได้ เจอ CVE ของ `net`/`net/http`/`net/mail` ของ Go ทั้งที่ esbuild ใช้แค่แปลงไฟล์ source
  ของเราเองในเครื่อง ไม่เปิด network service ที่ exercise code path พวกนั้นเลย → ตัดออกด้วย
  `--skip-files` เฉพาะ path ของ binary นั้น
- `vite` (dependency จริงของเรา) มี `CVE-2026-53571` (`server.fs.deny` bypass ผ่าน Windows alternate
  path) — exploit ต้องอาศัย Vite dev server รันบน Windows filesystem แต่ container นี้รันบน Linux
  เสมอไม่ว่า host จะเป็น OS ไหน จึงไม่มี code path ที่ exploit ได้จริงในการรันแบบนี้ (แก้ตรงจริง ๆ ต้อง
  major upgrade เป็น Vite 6+ ซึ่งต้องใช้ Svelte 5 — ติด constraint เดียวกับ esbuild/Svelte SSR ที่บันทึก
  ไว้ในรอบ 1) → บันทึกไว้ใน `frontend/.trivyignore` พร้อมเหตุผลกำกับ ไม่ใช่ปล่อย
  เงียบ ๆ

### รอบ 4 (Snyk + manual review ของโค้ดล่าสุด) — แก้แล้วทุกจุดที่แก้ได้จริง

Snyk เชื่อมกับ repo ผ่าน GitHub integration (ผลมาจาก PR ที่ Snyk เปิด #1–#4) — Snyk CLI กับ Semgrep registry
รันใน sandbox ตอนพัฒนารอบนี้ไม่ได้เพราะ network policy บล็อก จึงใช้ผลจาก PR ของ Snyk + log ของ CI run ล่าสุด
แทน แล้วยืนยันว่า `// nosemgrep` กดทับได้จริงด้วย semgrep ในเครื่อง + rule จำลอง

| จุดที่เจอ | เครื่องมือที่เจอ | การแก้ |
|---|---|---|
| `qs` (ผ่าน express/body-parser) DoS 2 ตัว (`SNYK-JS-QS-19432017`, `-19432019`) | Snyk (PR #1 เสนอ Express 5, Merge Risk: High) | แก้ก่อนด้วย `express@4.22.3` (ดึง `qs@6.16.0` ที่แก้แล้ว, non-breaking) แล้วย้ายเป็น Express 5 ใน commit แยกหลังทดสอบครบ (ดูด้านล่าง) |
| `morgan` log injection ผ่าน `:remote-user` (`SNYK-JS-MORGAN-19432128`) | Snyk (PR #4) | `morgan@^1.12.0` |
| `proxy-addr` IP spoofing ผ่าน IPv4-mapped IPv6 (critical), `brace-expansion` DoS | `npm audit` | `npm audit fix` (non-breaking) |
| `braces` DoS ผ่าน `nodemon` → `chokidar@3` — ไม่มีเวอร์ชันแก้ของ `braces` เลย | `npm audit` | `overrides: { chokidar: ^4 }` ใน `backend/package.json` (chokidar 4 ไม่ใช้ `braces`) + ต้องตั้ง `pollingInterval` ใน `nodemon.json` (nodemon ส่ง `interval: undefined` ให้ chokidar 4 ตอน `legacyWatch` แล้ว crash) — ทดสอบแล้วว่าแก้ไฟล์แล้ว nodemon restart ปกติ |
| `nanoid`, `source-map-js` DoS (frontend) | `npm audit` + Trivy (CI แดงอยู่) | `npm audit fix` (non-breaking) |
| `openid-client`/`pg` ตามหลัง patch ล่าสุด (ไม่มี CVE) | Snyk (PR #2, #3) | อัปเดตไปพร้อมกัน |
| Semgrep `good_helmet_checks` 6 ตัว — rule ประเภท "good" ที่รายงานว่า helmet **ตั้ง** header ให้แล้ว แต่ถูกนับเป็น blocking ภายใต้ `--error` (CI แดงอยู่) | Semgrep | `// nosemgrep` บรรทัดเดียวก่อน `app.use(helmet())` พร้อมเหตุผล |
| `DUMMY_PASSWORD_HASH` — false positive ที่บันทึกไว้ตั้งแต่รอบ 2 แต่ยังทำ CI แดงอยู่ | Semgrep | `// nosemgrep` บรรทัดเดียวพร้อมเหตุผล |
| โค้ด TOTP ใช้ซ้ำได้ภายใน ~90 วินาที (replay) | Manual review | จำ time-step ล่าสุด (`totp_last_used_step`) ดูหัวข้อการไหลของ 2FA |
| ไม่มี lockout ต่อบัญชีสำหรับโค้ด 2FA — มีแต่ rate limit ต่อ IP | Manual review | `failed_2fa_attempts`/`twofa_locked_until` แยกจาก password lockout |
| `verify`/`setup/confirm` ไม่เช็คว่า user ถูก disable ไประหว่างอายุ pre-auth cookie และ crash (500) ถ้า user ถูกลบ | Manual review | `loadPreAuthUser()` |
| Backup code / refresh token rotation มี race (SELECT แล้ว UPDATE แยกกัน) — request พร้อมกันใช้ของชิ้นเดียวกันได้ 2 ครั้ง | Manual review | conditional `UPDATE ... WHERE used_at/revoked_at IS NULL` + เช็ค `rowCount` (ทดสอบยิงพร้อมกันแล้ว: ผ่านแค่ตัวเดียว) |
| เปลี่ยนรหัสผ่านแล้ว refresh token ของเครื่องอื่นยังใช้ต่อได้ | Manual review | `revokeAllForUser` + ออก session ใหม่ให้เครื่องนี้ |
| `/refresh` ออก access token ให้ user ที่ถูก disable/ลบไปแล้ว (crash 500 ถ้าถูกลบ) | Manual review | เช็ค user ก่อนออก token, ถ้า disabled revoke ทั้งหมด |
| `/change-password` ไม่มี rate limit (ใช้ session ที่ขโมยมาเดารหัสเดิมได้ไม่จำกัด) | Manual review | ใส่ `loginLimiter` |
| `:id` ของ admin route ไม่ validate — id ผิดรูปได้ 500, id ตัวพิมพ์ใหญ่เลี่ยง guard ห้ามลด role ตัวเองได้ | Manual review | `parseUserId()` (zod uuid + lowercase) |
| SSO callback log `req.query.error` ดิบ ๆ → log injection (CR/LF) | Manual review | `sanitizeProviderError()` เหลือแค่ `[\w.-]`, ยาวไม่เกิน 64 |

**Frontend ย้ายเป็น Svelte 5 + Vite 8 + `@sveltejs/vite-plugin-svelte` 7 + `svelte-spa-router` 5** — advisory
ที่เหลือทั้งหมดฝั่ง frontend (Svelte SSR/DOM-clobbering XSS, esbuild dev-server CORS, `vite` `server.fs.deny`
bypass ระดับ high ที่ทำ CI แดงอยู่บน `main`) ไม่มี patch ใน Svelte 4/Vite 5 แล้ว `npm audit` ฝั่ง frontend
หลังย้ายเหลือ 0 ตัว โค้ดที่ต้องแก้มีแค่ 2 จุด:

- `main.js`: `new App({ target })` → `mount(App, { target })` (Svelte 5 component เป็น function ไม่ใช่ class)
- `App.svelte`: `<Router on:conditionsFailed=...>` → `onConditionsFailed=...` (svelte-spa-router 5 ใช้ callback
  prop แทน component event)

จากนั้นแปลงทุก component เป็น **runes** (`$state`/`$derived`, event attribute `onclick`/`onsubmit` แทน
`on:` directive) และบังคับ `compilerOptions.runes: true` ใน `vite.config.js` — syntax แบบ Svelte 4 ที่หลงเหลือจะ
compile ไม่ผ่านทันที ไม่ใช่แอบรันใน legacy mode ส่วน modifier `|preventDefault`/`|self` ที่ Svelte 5 ไม่มีแล้ว
แทนด้วย wrapper เล็ก ๆ ใน `frontend/src/lib/events.js` store เดิม (`svelte/store` + `$authStore`) ใช้ต่อได้ใน
runes mode จึงไม่ได้แปลง Vite 8 ต้องใช้ Node `^20.19 || >=22.12`
(`node:20-alpine` ตอนนี้เป็น 20.20) และใช้ rolldown แทน esbuild จึงลบ `skip-files` ของ esbuild กับ
`frontend/.trivyignore` ออกจาก CI

**Backend ย้ายเป็น Express 5** (`express@^5`, body-parser 2) — ไม่มีโค้ดที่ใช้ API ที่ถูกถอดออก (`req.param()`,
`res.redirect('back')`, wildcard `*` แบบไม่มีชื่อ, การเขียนทับ `req.query`) สิ่งที่เปลี่ยนพฤติกรรมจริงมีแค่ `req.body`
เป็น `undefined` (ไม่ใช่ `{}`) เมื่อไม่มี body ซึ่ง zod schema ทุกตัวปฏิเสธเป็น 400 เหมือนเดิม `asyncHandler` ยังเก็บไว้
แม้ Express 5 จะส่ง promise rejection เข้า error handler เองแล้ว (ไม่มีผลเสีย และไม่ต้องไล่แก้ทุก controller)

`error.middleware.js` ตอบ 4xx ตาม `err.status` สำหรับ error ของ Express/body-parser เองที่ `expose: true` (JSON เสีย →
400, body ใหญ่เกิน → 413) — เดิม (ทั้ง Express 4 และ 5) ตกไปเป็น 500 + log "Unexpected error" ทำให้ใครก็ยิง JSON
เสียมาให้ log เต็มได้

**Regenerate backup codes ต้อง step-up ด้วยโค้ด TOTP** (`POST /2fa/backup-codes/regenerate` รับ `{ code }`) —
backup codes คือ credential ข้าม 2FA ที่อยู่ได้นาน ถ้าใช้แค่ session ก็ออกให้ได้ คนที่ขโมย session cookie ไปจะแปลง
session ชั่วคราวเป็นสิทธิ์ข้าม 2FA ถาวรได้ ตั้งใจรับเฉพาะ TOTP ไม่รับ backup code (ต้องพิสูจน์ว่ายังถือเครื่องอยู่)
ผ่าน `verifyTotpCode` ตัวเดียวกับ login (มี replay protection) ผิดแล้วนับเข้า 2FA lockout ตัวเดียวกัน และมี
`twoFaLimiter`

> **หมายเหตุ CSRF + retry**: `api.js` retry ด้วย token ใหม่เฉพาะเมื่อ response เป็น `{ code: 'csrf' }` (tag ใน `error.middleware.js`) ไม่ใช่ทุก 403 — ครั้งแรกที่ทำ retry ทุก 403 ทำให้ "บัญชีถูกปิด" ของ passkey login ถูกแทนด้วย 401 ของ challenge ที่ถูกใช้ไปแล้ว (UI test จับได้)
>
> `.snyk` exclude `skills/**` ออกจาก Snyk Code เพราะเป็นสำเนา snapshot ของโค้ดจริง ไม่ใช่โค้ดที่รัน

### รอบ 6 (Snyk CLI: `snyk test` + `snyk code test`) — เหลือ 0 ยกเว้น 1 false positive

เริ่มจาก Snyk Code 13 finding + dependency 2 ตัว (`zod` high, `qs` high) ปิดหมดโดยแก้โค้ดจริง:

| จุดที่เจอ | เครื่องมือ | การแก้ |
|---|---|---|
| `zod@3` Allocation of Resources Without Limits (high) | Snyk | อัปเป็น `zod@^4.6.6` (schema เดิมใช้ได้ทั้งหมด ไม่ต้องแก้) |
| `qs@6.16.0` Uncaught Exception (high) ผ่าน express | Snyk | `overrides: { qs: ^6.16.1 }` |
| Cookie ไม่มี HttpOnly/Secure (8 finding) — Snyk ไม่ตามค่าใน object spread (`...COOKIE_BASE`) | Snyk Code | ตั้งทุก cookie ผ่าน `setSecureCookie()` ตัวเดียวที่เขียน flag ตรง ๆ |
| `jwt.decode()` ใน `signWithMaxAge` | Snyk Code | เปลี่ยนเป็น `jwt.verify()` อ่าน `exp` |
| `DUMMY_PASSWORD_HASH` hardcoded | Snyk Code | สร้างตอน start ด้วย `bcrypt.hashSync(randomBytes)` (เอา `// nosemgrep` ออกได้) |
| `req.query.search` ไม่ตรวจ type | Snyk Code | `listUsersQuerySchema.parse(req.query)` |
| ไม่มี CSRF protection | Snyk Code | **double-submit token** ด้วย `csrf-csrf` + Origin guard ([csrf.middleware.js](backend/src/middleware/csrf.middleware.js)) |

**CSRF**: browser ทุก request ที่ไม่ใช่ GET ต้องส่ง header `X-CSRF-Token` (ได้จาก `GET /api/csrf-token`, frontend
`api.js` จัดการให้เอง + retry 1 ครั้งถ้า 403) และ `Origin` ต้องตรง `FRONTEND_ORIGIN` request ที่**ไม่มี `Origin`**
(curl/smoke test/server-to-server) ข้ามการตรวจ token เพราะไม่ใช่ browser จึงไม่มี ambient cookie ให้ attacker
ขี่ — secret ของ token derive จาก `SSO_STATE_SECRET` ด้วย HMAC (ไม่ต้องมี env ใหม่) **`cookieParser` ต้องอยู่ก่อน
CSRF middleware** (smoke test จับได้: ไม่งั้น 500) smoke test มี assertion ทั้ง foreign Origin และ Origin ถูกแต่ไม่มี token

**CI เพิ่ม (ทดแทน Snyk ตอนโควตาหมด)**: OSV-Scanner, Gitleaks (+ `.gitleaks.toml`), CodeQL — ดู [CI-CD.md](CI-CD.md)

**ที่ยังเหลือ 1 ตัว**: Snyk Code `UseCsurfForExpress` ที่ [app.js](backend/src/app.js) เป็น false positive — rule
จับจากชื่อแพ็กเกจ `csurf` (deprecated แล้ว) ไม่รู้จัก `csrf-csrf` ไม่เพิ่มแพ็กเกจที่เลิกดูแลเพียงเพื่อเอาใจ scanner
(`snyk ignore` ใน CLI เขียนเป็น exclude ทั้งไฟล์และไม่มีผลกับ Snyk Code, inline `deepcode ignore` ใช้ได้เฉพาะ IDE
plugin) ต้อง ignore ที่เว็บ Snyk พร้อมเหตุผล

### รอบ 5 (เพิ่ม Passkey) — แก้แล้วทุกจุด

| จุดที่เจอ | เครื่องมือที่เจอ | การแก้ |
|---|---|---|
| `regex_dos` บน regex เช็ครูปแบบ challenge id (`/^[0-9a-f-]{36}$/i`) — จริง ๆ ไม่ใช่ ReDoS (anchored, ความยาวคงที่, ไม่มี quantifier ซ้อน) แต่ block CI | Semgrep | เปลี่ยนไปใช้ `uuidSchema` (zod) ตัวเดียวกับที่ validate `:id` ของ admin route แทนการ `nosemgrep` |
| Smoke test ส่วน 2FA lockout ได้ 429 แทน 403 หลังเพิ่ม assertion ของ passkey | Smoke test | request ที่ fail ทุกตัวบน route ที่มี `twoFaLimiter` (10 ครั้ง/5 นาที ต่อ IP) กินโควตาเดียวกันทั้ง script — ย้าย check "ไม่มี session → 401" ไปที่ `GET /api/auth/passkeys` (ไม่มี limiter) และใส่ comment เตือนไว้ใน script |

`npm audit` ทั้ง backend/frontend หลังเพิ่ม `@simplewebauthn/*` = 0 ตัว

### รอบ 7 (CodeQL บน `main` หลัง merge)

CodeQL (query suite `security-extended`) เจอสิ่งที่ Snyk Code ไม่เจอ: `missing-rate-limiting` ของ route passkey/auth/admin
(แก้ด้วย `generalLimiter`), `clear-text-logging` ของรหัสผ่านชั่วคราวใน `e2e/ui-test.mjs` (เอาออกจากข้อความ fail ทั้งหมด —
แค่ `.length` ก็ยังถูก flag), `missing-token-validation` ที่ `app.js` (**false positive** — csrf-csrf ไม่ถูกรู้จักตามชื่อ เช่นเดียวกับ Snyk;
dismiss ใน GitHub Code scanning แล้ว) และ `log-injection` ที่ logger — sanitize แล้วแต่ CodeQL ยังรายงาน (ตามไม่ทันผ่าน `map`) ยังเปิดอยู่

### รอบ 8 (ตรวจตาม review ของ Gemini)

| จุดที่เจอ | เครื่องมือ | การแก้ |
|---|---|---|
| `body-parser` 2.3.0 DoS (high, GHSA-27r3-jxmh-p828) ทำ `audit`/OSV/Trivy backend แดงทุก PR | `npm audit`, OSV, Trivy | `npm audit fix` → 2.4.0 |
| `minimatch` 10.x (ผ่าน `nodemon`) DoS (moderate) — ไม่มี 10.x ที่แก้ | `npm audit`, OSV | `overrides: { minimatch: ^11.0.1 }` ทั้ง backend และ frontend (nodemon และ eslint 10 ล็อก `^10` ไว้ แต่ใช้แค่ export `minimatch`/`Minimatch` ที่ v11 ยังมี) ทดสอบแล้วว่า nodemon restart ได้และ eslint ยังจับ error ได้ ใช้ override ทั้งแพ็กเกจได้หลังย้ายเป็น eslint 10 เพราะ eslint 9 ยังใช้ minimatch 3 ที่ API ต่างกัน |
| `deepmerge` prototype poisoning (low) ผ่าน `@sveltejs/vite-plugin-svelte` — ยังไม่มีเวอร์ชันแก้ | OSV | `frontend/osv-scanner.toml` ignore พร้อมเหตุผล + `ignoreUntil` (ใช้แค่ merge config ของเราตอน build ไม่มี input ผู้ใช้ ไม่อยู่ใน bundle) |
| `skills/*/reference/` 7 ไฟล์ล้าหลัง/ผิดตัว (`package.json` ของ skill frontend เป็นของ backend) | Gemini | manifest + `check-skill-references.sh` ใน CI |
| Frontend ไม่เคยเรียก `/auth/refresh` | Gemini | ดูหัวข้อ Token/Cookie |
| `image-scan` ไม่มี `fail-fast: false` — backend แดงแล้ว frontend ถูก cancel | Gemini | เพิ่ม |

### รอบ 9 (อัปเดต dependency, 2026-12-30)

CI แดงทุก PR เพราะ advisory ใหม่: `vite` (critical, RCE ผ่าน dev server ที่เปิดออก network), `cross-spawn` (critical/high),
`semver`, `minimatch`, `postcss-selector-parser` — แก้ด้วย `npm update` ทั้ง 3 โฟลเดอร์ใน PR เดียว (แยกทีละตัวแบบ PR ของ
Dependabot/Snyk แต่ละอันยังแดงเพราะ advisory ตัวอื่น) `deepmerge` หลุดจาก dependency tree แล้ว จึงลบ
`frontend/osv-scanner.toml` ที่ ignore มันไว้

### รอบ 10 (ตรวจตาม review รอบสองของ Gemini)

| จุดที่เจอ | การแก้ |
|---|---|
| `must_change_password` บังคับแค่ใน UI | `requireAuth` ตอบ 403 (ดูหัวข้อ Token/Cookie) |
| Backup code ที่พิมพ์ไม่มีขีดผ่าน `normalize` แต่ไม่ตรงกับ hash | `normalizeBackupCode` จัดเป็น `XXXX-XXXX` เสมอ |
| รหัสผ่านเกิน 72 bytes: ส่วนที่เกินไม่มีผล รหัสที่ต่างกันเฉพาะท้ายใช้แทนกันได้ | จำกัด 72 bytes ตอนตั้ง |
| Refresh rotation, reset 2FA, ออก backup codes, สร้าง user + identity ของ SSO เป็นหลาย statement ไม่อยู่ใน transaction | `withTransaction` |
| Email ซ้ำ/SSO ครั้งแรกยิงพร้อมกันชน `UNIQUE` แล้วได้ 500 | `isUniqueViolation` → 409 (admin) หรือค้นใหม่หนึ่งครั้ง (SSO) |
| Login บอกว่าบัญชีถูกปิดโดยไม่ต้องรู้รหัสผ่าน | เช็คหลังตรวจรหัสผ่าน (ข้อความบัญชี**ถูกล็อก**ยังบอกอยู่ — ดู Known gaps ใน STANDARDS.md) |
| `GET /sso/:provider/start` ตอบ JSON 500 เมื่อ IdP ล่ม | redirect กลับหน้า login ด้วย `sso_failed`; บัญชีที่ถูกปิดได้ `account_disabled` |
| Facebook ส่ง client secret/access token ใน URL ไม่มี timeout | POST body, `Authorization` header, 10 วินาที |
| `email_verified` เช็คแบบ truthy (`"false"` ผ่าน), `sub` ไม่ถูกตรวจ | ต้องเป็น `true` จริง และ `sub` เป็น string ไม่ว่าง |
| หลาย instance start พร้อมกันรัน migration ชนกัน; `SIGTERM` ตัด request ทิ้ง | advisory lock; graceful shutdown |
| UI: `/` เป็น 404, error ถูก reload ลบทิ้ง/ซ่อนหลัง modal, หน้า verify ค้างเมื่อ pre-auth หมดอายุ | ดู `App.svelte`, `AdminUsers.svelte`, `Verify2FA.svelte` |

ยืนยันกับ stack จริง: refresh พร้อมกัน 3 ตัวได้ 200/401/401 แล้ว token ของตัวที่ชนะถูก revoke ด้วย (พิสูจน์ว่าการ revoke ถูก commit), หลังพ้นล็อก password
counter = 1 แต่ 2FA counter คงที่ 5 Audit event ใหม่: `logout`

**Docker/CI (PR แยก)**: Dockerfile multi-stage, `cd.yml` ตรวจ tag ให้เป็น `vX.Y.Z` จริง (glob `v*.*.*` รับ `v1.2.3-rc1` ซึ่งจะทับ `:latest`)
และแปลงชื่อ owner เป็นตัวเล็ก (GHCR ไม่รับตัวใหญ่), pin เวอร์ชัน image ของ Semgrep/OSV-Scanner/Gitleaks — CI จึงไม่เปลี่ยนผลเองเมื่อ scanner ออกเวอร์ชันใหม่
แต่ **Dependabot ไม่อัปเดตให้** เพราะเป็น `docker run` ใน `run:` ต้องอัปเองทั้งใน `ci.yml` และ `CI-CD.md` ส่วนฐานข้อมูลช่องโหว่/rule ยังโหลดตัวล่าสุดทุกครั้ง
`generate-secrets.sh` รับไฟล์ `.env` ที่เป็น CRLF ได้

**บทเรียนที่ต้องจำ**: (1) retry ของ CSRF ต้องเฉพาะ `code: 'csrf'` ไม่ใช่ทุก 403 (2) บน Windows รัน smoke test ใน Linux container
(3) Semgrep ใน container อาจสแกนแค่ไม่กี่ไฟล์ ให้ระบุ path แล้วดู `Targets scanned` (4) zod 4: `z.record(z.string(), z.unknown())`

## การทดสอบที่ทำไปแล้ว

**Unit test (`backend/test/`, `node:test` ไม่มี dependency เพิ่ม)** — 47 test ไม่ต้องใช้ฐานข้อมูล (`test/setup.js` ตั้ง env
ครบก่อน import ทุกครั้ง ไม่อ่าน `backend/.env` ของเครื่อง): AES-GCM + truncated tag, backup codes, RBAC matrix, token แต่ละประเภท
ปลอมแทนกันไม่ได้ + `alg: none`/HS512 ถูกปฏิเสธ, CSRF origin guard + double-submit, error handler tag `code: 'csrf'`, log injection,
schema (รวม zod 4 `z.record`) ส่วนที่แตะ DB (TOTP replay, refresh rotation, SSO linking) ยังทดสอบผ่าน smoke test เท่านั้น
**ESLint 10** (flat config) ทั้ง backend/frontend ห้าม `{@html}` และ `eval` — รอบแรกจับ `{#each}` ที่ไม่มี key 3 จุด
**Prettier** ใช้กับไฟล์ `.js` เท่านั้น (Svelte ต้องใช้ plugin เพิ่ม) จัดรูปแบบทั้ง repo ครั้งเดียวใน commit แยก แล้วรัน smoke + UI test ยืนยันว่าไม่เปลี่ยนพฤติกรรม
CI job `quality` รันทั้งสามอย่าง


Build และรันผ่าน `docker compose` จริงบน Docker Desktop (ทั้ง 2 variant: มี/ไม่มี Keycloak) แล้วทดสอบผ่าน
`curl` ครบทุก flow หลัก — เขียนเป็น script อัตโนมัติแล้วที่ [scripts/smoke-test.sh](scripts/smoke-test.sh)
(รันใน CI ทุก PR ด้วย):

- login → forced setup (QR/secret → TOTP confirm) → backup codes ออกให้ 10 ชุด → session cookie →
  `/auth/me` → change password → admin create user (`manager`/`user`) → RBAC ปฏิเสธ `user` ที่เรียก
  `/admin/users` (403) → account lockout หลังผิดรหัส 5 ครั้ง → admin reset password ปลดล็อกได้ → login
  ด้วย backup code สำเร็จและใช้ซ้ำไม่ได้ → refresh token rotation → logout แล้ว `/auth/me` เป็น 401
- รอบ 4: smoke test เพิ่ม assertion — เปลี่ยนรหัสผ่านแล้ว session เก่าถูก revoke, refresh token ที่ rotate
  แล้วใช้ซ้ำโดน revoke ทั้ง family, TOTP replay ถูกปฏิเสธ, backup code ใช้ซ้ำไม่ได้, โค้ดผิด 5 ครั้งล็อก 2FA
  (403) — รันผ่านครบกับ backend จริง + Postgres 16 (ใน sandbox รอบนี้ build image ไม่ได้เพราะ `apk` ออก
  network ไม่ได้ จึงรัน backend ด้วย node ตรง ๆ แทน container) ทดสอบมือเพิ่ม: refresh พร้อมกัน 2 request ผ่าน
  แค่ตัวเดียว, โค้ด TOTP ของ step ถัดไปใช้ได้ปกติ, admin route กับ id ผิดรูปได้ 404, uppercase id ของตัวเองโดน
  guard (409)
- รอบ 4 (หลังย้าย Svelte 5 + Vite 8): `vite build` ผ่าน, smoke test ผ่านครบผ่าน Vite 8 dev proxy, และทดสอบ UI
  จริงด้วย Playwright (Chromium) ครบ flow: guard ส่งคนไม่ login ไป `/login` → login → บังคับตั้ง 2FA (QR +
  secret) → backup codes 10 ชุด → บังคับเปลี่ยนรหัสผ่าน → dashboard → หน้า users (สร้าง user ผ่าน modal) →
  audit log → profile → logout → user ใหม่ทำ flow เดียวกัน → RBAC guard ส่งไป `/unauthorized` — ไม่มี JS error
  ในหน้าเว็บ (มีแค่ 401 ของ `/auth/me` ตอนยังไม่ login กับ 404 ของ `/favicon.ico` ซึ่งเป็นแบบนี้อยู่แล้ว)
- **`e2e/ui-test.mjs` (Playwright) อยู่ใน CI แล้ว** (job `ui-test`) — ขับ UI จริงผ่าน Vite proxy ครบ flow: guard,
  ข้อความ error ของ SSO, forced setup/password change, หน้า users (modal: role dialog/backdrop/Escape, สร้าง, ค้นหา,
  เปลี่ยน role, disable/enable, reset 2FA, reset password 20 ครั้ง), audit log, step-up regenerate, verify ด้วย
  backup code, RBAC ของ user ธรรมดา และไม่มี browser error ที่ไม่คาดไว้ ต้องใช้ฐานข้อมูลใหม่ (ทำ first login ของ
  bootstrap admin) จึงเป็น job แยกจาก `smoke-test` ที่มี stack ของตัวเอง ที่ต้องมีเพราะ bug ฝั่ง frontend อย่าง
  temporary password ที่ fail แบบสุ่ม ~16% (เจอจาก Playwright ในรอบ 4) smoke test ระดับ API มองไม่เห็นเลย —
  ยืนยันแล้วว่าถ้าใส่ generator ตัวเก่ากลับไป test นี้ fail
- ทุก Svelte component ยืนยันแล้วว่า compile ผ่าน Vite ได้ไม่มี error (`curl` แต่ละไฟล์ได้ HTTP 200)
- รอบ 5 (Passkey): `e2e/ui-test.mjs` ใช้ **virtual authenticator ของ Chromium ผ่าน CDP** (`WebAuthn.addVirtualAuthenticator`,
  ctap2 + resident key + UV) ทำ ceremony จริงครบ: ไม่มีปุ่ม passkey ที่หน้า verify ก่อนลงทะเบียน → เพิ่ม passkey ด้วยโค้ด TOTP ผิด
  ถูกปฏิเสธ → เพิ่มด้วยโค้ดถูกสำเร็จ → login แบบไม่ใช้รหัสผ่านเข้า dashboard ตรง → password + passkey แทน TOTP → ลบ passkey →
  authenticator ที่ยังถือ private key อยู่ login ไม่ได้แล้ว → user ธรรมดาลงทะเบียน passkey → admin disable (ใน browser context แยก)
  แล้ว passkey login ถูกปฏิเสธ → admin reset 2FA แล้ว passkey ของ user ใช้ไม่ได้อีก smoke test เพิ่ม: ต้อง step-up, options บังคับ UV, credential ที่ไม่รู้จัก
  ถูกปฏิเสธและ challenge ใช้ซ้ำไม่ได้, verify โดยไม่มี challenge cookie ได้ 401, verify stage ไม่เสนอ passkey ให้บัญชีที่ไม่มี
  ทดสอบมือ: cookie `webauthn_challenge` ที่ไม่ใช่ UUID ได้ 401 (ไม่ใช่ 500), audit log บันทึก event ครบ — รันทั้งหมดผ่าน `docker compose`
  จริงบน DB ใหม่

ทดสอบ SSO/Keycloak แบบ end-to-end จริงด้วย `curl` (จำลอง browser: ตาม redirect, submit ฟอร์ม login ของ
Keycloak, ตาม callback กลับ) ครบทุก branch ของ `findOrCreateUserFromIdentity`:

- User ใหม่ที่มี verified email → สร้าง account ใหม่ ตกไป stage `setup` (บังคับตั้ง 2FA) → login รอบสอง
  ด้วย identity เดิม → ตกไป stage `verify` (ไม่ใช่ `setup` ซ้ำ) ถูก
- Email verified ตรงกับ user ที่ admin สร้างไว้ก่อนแล้ว → link identity เข้า user เดิม (ไม่สร้างซ้ำ,
  ไม่เปลี่ยน password ที่มีอยู่)
- Email **ไม่ verified** ตรงกับ user ที่มีอยู่ → ไม่ link, ไม่ crash, สร้าง user ใหม่แยกด้วย placeholder
  email แทน (ยืนยันแล้วว่า user เดิมไม่ถูกแก้ไข)
- Provider ไม่ส่ง email มาเลย → ใช้ placeholder `<provider>.<sub>@sso.local` (ทดสอบ logic ตรง ๆ ผ่าน
  node script เพราะ Keycloak's required-action ฝั่ง UI ขวางไม่ให้ทดสอบผ่าน browser flow ได้)
- Account ที่ admin สั่ง disable → SSO login ถูกปฏิเสธ (`error=sso_denied`) ไม่ออก pre-auth cookie ให้

ทดสอบทั้ง 2 docker-compose variant (มี/ไม่มี Keycloak) ว่า build และ boot ผ่านทั้งคู่, `docker compose
down -v` แล้ว migration/seed รันซ้ำได้ถูกต้องจากฐานข้อมูลเปล่า

## Docker: WSL only, stop containers when done (owner rule, 2027-01-02)
Applies to the owner's workstations. Production and KKU servers keep their own Docker setup: never stop containers on a server because of this rule.
- Docker Desktop is being retired. Use Docker Engine inside WSL2 (`docker` / `docker compose` from the WSL shell). Don't start, install or depend on Docker Desktop, and don't add scripts or docs that need it.
- When you finish testing, stop what you started: `docker compose down`. Add `-v` only for throwaway test data, never for volumes that hold real data.
- At the start of a session run `docker ps`. Stop containers that look unused (not part of the current task and not something the owner asked to keep running).
  Stop them, don't delete them: `docker stop` / `docker compose stop`, not `docker rm`, `down -v` or `prune`. If you can't tell whose a container is, list it and ask.
