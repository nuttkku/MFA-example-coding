# 🔐 MFA Example — Login + RBAC + บังคับ 2FA (TOTP) + Passkey (WebAuthn) + SSO (OIDC/Facebook/LINE/Keycloak)

[English](README.md) | **ภาษาไทย**

> โปรเจกต์นี้เดิมชื่อ **2FA Example** (repo `2FA-example-coding`) เปลี่ยนชื่อเป็น **MFA Example** — ปัจจัยที่สองที่
> implement คือ TOTP (+ backup codes) และ Passkey (WebAuthn) ชื่อ MFA สื่อถึงการรองรับหลายปัจจัย ถ้าเคยรันเวอร์ชัน
> ชื่อเดิมไว้ ดู [ย้ายจากชื่อเดิม (2fa-example)](#ย้ายจากชื่อเดิม-2fa-example)

โปรเจกต์ตัวอย่างสำหรับ **เรียนรู้การสร้างระบบ Login ที่บังคับ 2FA กับผู้ใช้ทุกคน** พร้อมระบบ
**RBAC (Role-Based Access Control)**, หน้าบริหารจัดการผู้ใช้, **Passkey (WebAuthn/FIDO2)** และ **Single Sign-On (SSO)** ผ่าน
Facebook / LINE / Keycloak / OpenID Connect ทั่วไป — เขียนขึ้นเพื่อให้อ่านโค้ดแล้วเข้าใจ "วิธีทำงานจริง"
ของ TOTP 2FA, JWT session, OAuth2/OIDC, การเข้ารหัส/hash ข้อมูลลับ และ RBAC ไม่ใช่แค่เอาไปรันอย่างเดียว

> ⚠️ **นี่คือโปรเจกต์เพื่อการศึกษา** ไม่ควรนำขึ้น production ตรง ๆ โดยไม่ผ่านการรีวิวความปลอดภัยเพิ่มเติม
> (ดูหัวข้อ [ข้อจำกัดที่ตั้งใจไว้](#-ข้อจำกัดที่ตั้งใจไว้) และ [จุดที่ยังไม่ตรงมาตรฐาน](docs/STANDARDS.md#known-gaps--จุดที่ยังไม่ตรง))

## สารบัญ

- [เทคโนโลยีที่ใช้](#-เทคโนโลยีที่ใช้)
- [สถาปัตยกรรมระบบ](#-สถาปัตยกรรมระบบ)
- [เริ่มใช้งาน (Quick Start)](#-เริ่มใช้งาน-quick-start)
- [ขั้นตอนการทำงานของ 2FA](#-ขั้นตอนการทำงานของ-2fa) — หัวใจของโปรเจกต์นี้
- [Passkey (WebAuthn / FIDO2)](#-passkey-webauthn--fido2)
- [SSO / OIDC (Facebook, LINE, Keycloak)](#-sso--oidc-facebook-line-keycloak)
- [RBAC ทำงานอย่างไร](#-rbac-ทำงานอย่างไร)
- [ความลับถูกเก็บอย่างไร: hash vs encrypt](#-ความลับถูกเก็บอย่างไร-hash-vs-encrypt)
- [Session & Token](#-session--token)
- [มาตรฐานและเอกสารอ้างอิง](#-มาตรฐานและเอกสารอ้างอิง)
- [โครงสร้างโปรเจกต์](#-โครงสร้างโปรเจกต์)
- [ตัวแปรแวดล้อม (Environment Variables)](#-ตัวแปรแวดล้อม-environment-variables)
- [API Reference](#-api-reference)
- [ความปลอดภัย: สแกนและ CI/CD](#-ความปลอดภัย-สแกนและ-cicd)
- [ข้อจำกัดที่ตั้งใจไว้](#-ข้อจำกัดที่ตั้งใจไว้)
- [แนวทางต่อยอด](#-แนวทางต่อยอด)
- [วิธีนำ repo และ skills ไปใช้ต่อ](#-วิธีนำ-repo-และ-skills-ไปใช้ต่อ)
- [Credits](#-credits) · [รายงานช่องโหว่ (SECURITY.md)](SECURITY.md)

## 🛠 เทคโนโลยีที่ใช้

| ส่วน | เทคโนโลยี |
|---|---|
| Frontend | [Svelte 5](https://svelte.dev) + [Vite 8](https://vitejs.dev) + [svelte-spa-router](https://github.com/ItalyPaleAle/svelte-spa-router) |
| Backend | [Node.js 26](https://nodejs.org) + [Express 5](https://expressjs.com) |
| Database | [PostgreSQL 16](https://www.postgresql.org) (ผ่าน `pg` driver, raw SQL — ไม่ใช้ ORM เพื่อให้เห็น query ตรง ๆ) |
| 2FA | [otplib](https://github.com/yeojz/otplib) (TOTP) + [qrcode](https://github.com/soldair/node-qrcode) |
| Passkey | [SimpleWebAuthn](https://simplewebauthn.dev) (`@simplewebauthn/server` + `@simplewebauthn/browser`) |
| SSO / OIDC | [openid-client](https://github.com/panva/openid-client) v6 (Keycloak/LINE/generic OIDC) + Facebook OAuth2 เขียนมือ |
| Auth | [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken) (JWT ใน httpOnly cookie), [bcryptjs](https://github.com/dcodeIO/bcrypt.js) |
| Identity Provider (optional) | [Keycloak](https://www.keycloak.org) — รันเป็น addon container ผ่าน `docker-compose.keycloak.yml` |
| Infra | Docker + Docker Compose, GitHub Actions (CI/CD) |

## 🏗 สถาปัตยกรรมระบบ

```mermaid
flowchart LR
    Browser(["🌐 Browser<br/>localhost:5173"])

    subgraph docker["Docker Compose network"]
        FE["frontend<br/>Svelte + Vite dev server<br/>:5173"]
        BE["backend<br/>Express API<br/>:4000"]
        DB[("postgres<br/>:5432")]
    end

    Browser -->|"HTML/JS + /api/* (proxied)"| FE
    FE -->|"Vite proxy: /api/* → backend:4000"| BE
    BE -->|"SQL (pg)"| DB
```

Browser คุยกับ origin เดียวคือ `localhost:5173` เท่านั้น — Vite dev server proxy คำขอที่ขึ้นต้นด้วย
`/api` ไปยัง container `backend` ให้เอง (ดู [frontend/vite.config.js](frontend/vite.config.js))
ทำให้ cookie ที่ backend เซ็ตเป็น **same-origin เสมอ** ไม่ต้องยุ่งกับ CORS/`SameSite=None` ที่ซับซ้อน
ซึ่งเป็นกับดักที่คนเขียนระบบ auth แบบ SPA + API แยกกันมักเจอ

**docker-compose มี 2 แบบ** เลือกได้ตามต้องการ:

| แบบ | คำสั่ง | เหมาะกับ |
|---|---|---|
| ไม่มี Keycloak (ค่าเริ่มต้น) | `docker compose up -d --build` | เรียน 2FA/RBAC ล้วน ๆ, ใช้ Facebook/LINE/OIDC ของจริงถ้าตั้งค่า |
| มี Keycloak ในตัว | `docker compose -f docker-compose.yml -f docker-compose.keycloak.yml up -d --build` | อยากลองทั้ง flow SSO แบบ end-to-end ทันทีโดยไม่ต้องไปสมัคร provider ข้างนอกเลย (Keycloak import realm ให้พร้อมใช้ พร้อม demo user) |

`docker-compose.keycloak.yml` เป็น **addon file** เพิ่ม service `keycloak` เข้าไปและ override
environment ของ `backend` ให้ชี้ไปที่มัน — ไม่ได้แทนที่ `docker-compose.yml` ต้องส่ง `-f` สองไฟล์เสมอ
เวลารันแบบมี Keycloak (รวมถึงตอน `down` ด้วย)

## 🚀 เริ่มใช้งาน (Quick Start)

### สิ่งที่ต้องมี

- [Docker](https://www.docker.com/) และ Docker Compose (มาพร้อม Docker Desktop)
- [OpenSSL](https://www.openssl.org/) (มีอยู่แล้วใน macOS/Linux, บน Windows ใช้ Git Bash ก็มี) สำหรับ generate secret

### ขั้นตอน

**1. สร้างไฟล์ .env พร้อม secret สุ่มให้อัตโนมัติ**

```bash
bash scripts/generate-secrets.sh
```

สคริปต์นี้ copy `.env.example` → `.env` ทั้ง 3 ที่ (root, `backend/`, `frontend/`) แล้ว generate
`ACCESS_TOKEN_SECRET` / `REFRESH_TOKEN_SECRET` / `PRE_AUTH_TOKEN_SECRET` / `SSO_STATE_SECRET` /
`TOTP_ENCRYPTION_KEY` ให้อัตโนมัติด้วย `openssl rand` (รันซ้ำได้ ไม่ทับไฟล์ที่มีอยู่แล้ว) ไม่อยากใช้
สคริปต์ก็ `cp` ไฟล์ `.env.example` แต่ละที่เองแล้ว generate ด้วย `openssl rand -hex 64`
(3 ตัว token secret) กับ `openssl rand -hex 32` (`TOTP_ENCRYPTION_KEY`) ก็ได้เหมือนกัน

**2. แก้รหัสผ่านฐานข้อมูลและ admin เริ่มต้น (แนะนำ)**

เปิด `.env` (root) แก้ `POSTGRES_PASSWORD`, และเปิด `backend/.env` แก้ `ADMIN_EMAIL` / `ADMIN_PASSWORD`
ให้เป็นค่าของคุณเอง (ต้อง sync `POSTGRES_PASSWORD` ให้ตรงกันทั้ง root `.env` เท่านั้น — ดู
[docker-compose.yml](docker-compose.yml) ที่ forward ค่านี้เข้า backend container ให้อัตโนมัติแล้ว)

**3. Build และรัน**

```bash
docker compose up -d --build
```

หรือถ้าอยากลอง SSO ผ่าน Keycloak ทันทีโดยไม่ต้องสมัคร provider ข้างนอกเลย ใช้คำสั่งนี้แทน (ดูรายละเอียด
ที่หัวข้อ [SSO / OIDC](#-sso--oidc-facebook-line-keycloak)):

```bash
docker compose -f docker-compose.yml -f docker-compose.keycloak.yml up -d --build
```

รอสักครู่ — backend จะรัน database migration และสร้างบัญชี admin เริ่มต้นให้อัตโนมัติตอน start
(ดู log ด้วย `docker compose logs -f backend`)

**4. เปิดเว็บ**

เปิด [http://localhost:5173](http://localhost:5173) — มีบัญชีให้ทดสอบพร้อมทั้ง 2 สิทธิ์ตั้งแต่ครั้งแรก
ที่ start (seed ให้อัตโนมัติ ค่าเริ่มต้นมาจาก `backend/.env`):

| สิทธิ์ | Email | รหัสผ่าน | หมายเหตุ |
|---|---|---|---|
| `admin` | `ADMIN_EMAIL` (default `admin@example.com`) | `ADMIN_PASSWORD` (default `change_me_immediately!1`) | ถูกบังคับเปลี่ยนรหัสผ่าน + ตั้ง 2FA ทันทีตั้งแต่ login ครั้งแรก |
| `user` | `TEST_USER_EMAIL` (default `user@example.com`) | `TEST_USER_PASSWORD` (default `UserTest123`) | ไม่บังคับเปลี่ยนรหัสผ่าน แต่ยังต้องตั้ง 2FA เหมือนกันทุกบัญชี ใช้ทดสอบว่าเมนู/endpoint ที่ admin เท่านั้นเข้าได้ ถูกซ่อน/ปฏิเสธจริงสำหรับ role นี้ |

ทั้ง 2 บัญชีต้องผ่าน 2FA setup บังคับก่อนถึงจะเข้าใช้งานได้ (ไม่มีทางลัด แม้เป็นบัญชีทดสอบ) — login ด้วย
รหัสผ่านที่ตั้งไว้ ระบบจะบังคับให้ตั้ง 2FA และ (เฉพาะ `admin`) เปลี่ยนรหัสผ่านทันทีตั้งแต่ครั้งแรกที่ login

> ⚠️ บัญชี `TEST_USER_*` มีไว้เพื่อความสะดวกในการทดสอบ/สาธิต RBAC เท่านั้น — **ไม่ถูก seed เข้าฐานข้อมูล
> เลยถ้า `NODE_ENV=production`** (เช็คก่อนแตะฐานข้อมูลเลยใน `seedTestUser()`) ดังนั้น deploy จริงจะไม่มี
> บัญชีนี้ให้ต้องมาลบทีหลัง ต่างจาก `ADMIN_EMAIL`/`ADMIN_PASSWORD` ที่ยัง seed เสมอทุก environment
> เพราะเป็น bootstrap ที่จำเป็น (แต่ยังคงต้องเปลี่ยนค่า default เองอยู่ดี)

### คำสั่งอื่น ๆ ที่มีประโยชน์

```bash
docker compose logs -f backend    # ดู log ของ API
docker compose down               # หยุดทุก service (เก็บข้อมูลใน DB ไว้)
docker compose down -v            # หยุด + ล้างฐานข้อมูลทั้งหมด (รอบต่อไปจะ seed admin/test user ใหม่)
(cd backend && npm ci && npm test) # unit test (ไม่ต้องมีฐานข้อมูล/Docker)
bash scripts/smoke-test.sh        # ทดสอบ flow หลักทั้งหมดแบบอัตโนมัติ (ต้องมีสแตกรันอยู่ก่อน)
(cd e2e && npm ci && npx playwright install chromium && node ui-test.mjs)  # ทดสอบผ่านหน้าเว็บจริง (ใช้ DB ใหม่)
```

> ถ้ารันแบบมี Keycloak ต้องใส่ `-f docker-compose.yml -f docker-compose.keycloak.yml` ทุกคำสั่ง
> `docker compose` เหมือนกันตอน `up`, ไม่ใช่แค่ตอนแรก

### Image สำหรับ production

Dockerfile ทั้งสองมี 2 target: Compose build ตัว `dev` ส่วน `docker build` เฉย ๆ ได้ตัว default คือ `prod` ซึ่งเป็นตัวเดียวกับที่ CI สแกน
และที่ publish ขึ้น GHCR เมื่อ push tag `vX.Y.Z`

```bash
docker build -t mfa-example-backend ./backend      # node + dependency เฉพาะที่ใช้จริง, port 4000
docker build -t mfa-example-frontend ./frontend    # ไฟล์ static หลัง nginx แบบ non-root, port 8080
```

| ค่า | Container | ตั้งเป็น |
|---|---|---|
| `API_PROXY_TARGET` | frontend | ปลายทางที่ nginx ส่ง `/api` ไป รูปแบบ `http://host:port` ไม่มี path (default `http://backend:4000`) |
| `FRONTEND_ORIGIN` | backend | ที่อยู่ที่ผู้ใช้พิมพ์ใน browser |
| `TRUST_PROXY` | backend | `1` และบวกเพิ่มทีละ 1 ต่อ proxy ที่อยู่หน้าอีกชั้น (เช่น load balancer ที่ทำ HTTPS) ถ้าไม่ตั้ง ผู้ใช้ทุกคนจะใช้โควตา rate limit ร่วมกัน |
| `COOKIE_SECURE` | backend | `true` เมื่อเว็บใช้ HTTPS แล้ว |

Backend ยังต้องมีค่าฐานข้อมูลและ secret ตาม [`backend/.env.example`](backend/.env.example) รันด้วย `NODE_ENV=production` จึงไม่สร้างบัญชีทดสอบ
อย่าเปิด port ของ backend ออกภายนอก เพราะเมื่อตั้ง `TRUST_PROXY` แล้ว คนที่ต่อตรงเข้ามาจะปลอม IP ได้

### ย้ายจากชื่อเดิม (2fa-example)

ชื่อ compose project เปลี่ยนจาก `2fa-example` เป็น `mfa-example` ทำให้ Docker volume ของ Postgres เปลี่ยนชื่อตาม
(`2fa-example_postgres_data` → `mfa-example_postgres_data`) — ถ้าเคยรันชื่อเดิมไว้แล้ว `up` ครั้งแรกหลังอัปเดตจะได้
**ฐานข้อมูลใหม่ที่ว่างเปล่า** (ข้อมูลเดิมไม่หาย ยังอยู่ใน volume ชื่อเดิม) ถ้าต้องการใช้ข้อมูลเดิมต่อ ให้ทำครั้งเดียว:

```bash
docker compose -p 2fa-example down          # หยุด container ชุดชื่อเดิม (เก็บ volume ไว้)
docker volume create mfa-example_postgres_data
docker run --rm -v 2fa-example_postgres_data:/from -v mfa-example_postgres_data:/to alpine:3 \
  sh -c 'cp -a /from/. /to/'
docker compose up -d --build                # ชื่อใหม่ ใช้ข้อมูลเดิม
```

`.env` ที่สร้างไว้แล้วใช้ต่อได้เลย (ชื่อ DB/user ใหม่ `mfa_app`/`mfa_example` ใน `.env.example` มีผลเฉพาะตอนสร้าง
`.env` ใหม่) ถ้าดึง image จาก GHCR: ชื่อ package ใหม่คือ `ghcr.io/<owner>/mfa-example-backend|frontend` เวอร์ชันที่
publish ก่อนเปลี่ยนชื่อยังอยู่ใต้ชื่อเดิม `2fa-example-*` ส่วน authenticator app ที่ตั้งไว้แล้วยังแสดงชื่อ issuer เดิม
"2FA Example" (ชื่อใหม่ "MFA Example" มีผลเฉพาะตอนตั้ง 2FA ใหม่) — โค้ดยังใช้ได้ปกติ ไม่ต้องตั้งใหม่

## 🔑 ขั้นตอนการทำงานของ 2FA

นี่คือส่วนสำคัญที่สุดของโปรเจกต์นี้ ถ้าเข้าใจ flow นี้ก็เข้าใจหัวใจของระบบทั้งหมด

**หลักการ:** การ login ด้วย email + password อย่างเดียว **ไม่มีทางทำให้ได้ session ที่ใช้เรียก API
อื่นได้เลย** ไม่ว่า role ไหนก็ตาม — รหัสผ่านที่ถูกต้องจะได้แค่ **"pre-auth token"** อายุสั้น (5 นาที)
ที่พาไปต่อยอดกับ 2FA เท่านั้น ไม่สามารถใช้เรียก endpoint อื่นที่ต้อง login ได้

### กรณีที่ 1: ผู้ใช้ยังไม่เคยตั้ง 2FA (บังคับตั้งใหม่)

```mermaid
sequenceDiagram
    actor U as ผู้ใช้
    participant FE as Frontend
    participant BE as Backend API
    participant DB as PostgreSQL

    U->>FE: กรอก email + password
    FE->>BE: POST /api/auth/login
    BE->>DB: ตรวจรหัสผ่าน (bcrypt.compare)
    DB-->>BE: ถูกต้อง, totp_enabled = false
    BE-->>FE: 200 { stage: "setup_required" }<br/>+ cookie pre_auth_token (stage=setup, 5 นาที)

    FE->>BE: POST /api/auth/2fa/setup
    BE->>BE: สุ่ม TOTP secret ใหม่<br/>เข้ารหัส AES-256-GCM แล้วเก็บ (ยังไม่ enable)
    BE-->>FE: { qrCodeDataUrl, secret }
    FE->>U: แสดง QR code ให้สแกนด้วย Authenticator app

    U->>FE: กรอกโค้ด 6 หลักจากแอป
    FE->>BE: POST /api/auth/2fa/setup/confirm { code }
    BE->>BE: decrypt secret แล้วตรวจโค้ดด้วย otplib
    BE->>DB: totp_enabled = true<br/>generate backup codes 10 ชุด (เก็บแบบ bcrypt hash)
    BE-->>FE: 200 { backupCodes: [...] }<br/>+ cookie access_token, refresh_token<br/>+ ลบ cookie pre_auth_token
    FE->>U: แสดง backup codes (ครั้งเดียว!) ให้บันทึกไว้
```

### กรณีที่ 2: ผู้ใช้ตั้ง 2FA ไว้แล้ว (login ปกติ)

```mermaid
sequenceDiagram
    actor U as ผู้ใช้
    participant FE as Frontend
    participant BE as Backend API
    participant DB as PostgreSQL

    U->>FE: กรอก email + password
    FE->>BE: POST /api/auth/login
    BE->>DB: ตรวจรหัสผ่าน, totp_enabled = true
    BE-->>FE: 200 { stage: "verify_required" }<br/>+ cookie pre_auth_token (stage=verify, 5 นาที)

    U->>FE: กรอกโค้ด 6 หลัก (หรือ backup code)
    FE->>BE: POST /api/auth/2fa/verify { code }
    BE->>BE: decrypt secret ที่เก็บไว้ แล้วตรวจโค้ดด้วย otplib<br/>(หรือเทียบ backup code hash ถ้าใส่มาแบบ XXXX-XXXX)
    BE-->>FE: 200 { stage: "complete" }<br/>+ cookie access_token (15 นาที), refresh_token (7 วัน)<br/>+ ลบ cookie pre_auth_token
    FE->>U: เข้าหน้า Dashboard
```

### สิ่งที่ทำให้ 2FA เป็น "บังคับจริง" ไม่ใช่แค่ตัวเลือก

1. **ไม่มี branch ไหนใน `login` controller ที่ออก session เต็มได้เลย** — ดูโค้ดจริงที่
   [backend/src/controllers/auth.controller.js](backend/src/controllers/auth.controller.js) ฟังก์ชัน
   `login` จะเห็นว่าทุก path (ไม่ว่า `totp_enabled` จะเป็น true หรือ false) จบด้วยการออก
   pre-auth token เท่านั้น ไม่มี `issueFullSession()` ปนอยู่เลย
2. **Admin ปิด 2FA ให้ user ไม่ได้** มีแต่ "reset" (`POST /api/admin/users/:id/reset-2fa`) ซึ่งแค่ล้าง
   secret เดิมทิ้ง — ผลคือ user คนนั้น login ครั้งหน้าจะตกไปกรณีที่ 1 (บังคับตั้งใหม่) ทันที ไม่ใช่ทางลัด
   ให้ข้าม 2FA แต่อย่างใด
3. **pre-auth token เซ็นด้วย secret คนละตัว** (`PRE_AUTH_TOKEN_SECRET`) จาก access token
   (`ACCESS_TOKEN_SECRET`) — แม้โค้ดจะมี bug ที่ไหนสักที่ที่ดันเอา pre-auth token ไปเข้า middleware
   ตรวจ access token ก็ verify ไม่ผ่านอยู่ดี เพราะ secret ไม่ตรงกัน
4. **โค้ด TOTP ใช้ซ้ำไม่ได้ (replay protection)** — ระบบจำ time-step ล่าสุดที่รับไปแล้ว
   (`users.totp_last_used_step`) โค้ดที่เคยใช้ไปแล้ว (เช่นถูกแอบดูหรือถูก phishing) จะถูกปฏิเสธแม้ยังไม่หมดอายุ
5. **เดาโค้ดไม่ได้เรื่อย ๆ (per-account lockout)** — ใส่โค้ดผิด (TOTP หรือ backup code) ครบ
   `TWOFA_MAX_ATTEMPTS` ครั้ง (default 5) จะล็อก 2FA ของบัญชีนั้น `TWOFA_LOCK_MINUTES` นาที นับแยกจาก
   lockout ของรหัสผ่าน และไม่ถูกรีเซ็ตด้วยการ login รหัสผ่านใหม่ (กันคนที่รู้รหัสผ่านอยู่แล้วเปลี่ยน IP
   ไปเรื่อย ๆ เพื่อเลี่ยง rate limit ต่อ IP) — admin reset password/reset 2FA จะปลดล็อกให้

### Backup codes

ตอนตั้ง 2FA สำเร็จ (หรือกด "regenerate" ในหน้า Profile ซึ่งต้องใส่โค้ด TOTP ปัจจุบันยืนยันก่อน) ระบบจะสุ่ม backup code 10 ชุด รูปแบบ
`XXXX-XXXX` แสดงให้ผู้ใช้เห็น **ครั้งเดียว** แล้วเก็บแค่ bcrypt hash ไว้ในตาราง `backup_codes` — ใช้แทน
โค้ด TOTP ได้ตอน verify (ตัวเลข 6 หลักคือ TOTP นอกนั้นถือเป็น backup code) แต่ละโค้ดใช้ได้ครั้งเดียว
(พิมพ์ขีดกลางหรือไม่ก็ได้) แล้วจะถูก mark `used_at` ทันที (ด้วย conditional `UPDATE ... WHERE used_at IS NULL` เพื่อให้ request
ที่ยิงพร้อมกันด้วยโค้ดเดียวกันสำเร็จได้แค่ request เดียว)

## 🗝 Passkey (WebAuthn / FIDO2)

Passkey คือ credential แบบ public-key ที่ private key อยู่ในอุปกรณ์ของผู้ใช้ (Touch ID/Face ID, Windows Hello,
Android, security key อย่าง YubiKey หรือ password manager ที่ sync ข้ามเครื่อง) และ**ไม่เคยออกจากอุปกรณ์** —
server เก็บแค่ public key ไว้ตรวจลายเซ็นอย่างเดียว ข้อมูลที่หลุดจากฐานข้อมูลจึงเอาไป login ไม่ได้ และกัน phishing ได้ในตัว
เพราะ browser ผูก credential ไว้กับ domain (RP ID) — เว็บปลอมที่ domain ไม่ตรงขอลายเซ็นไม่ได้

### มาตรฐานที่ใช้

Passkey เป็นมาตรฐานของ **W3C และ FIDO Alliance** เป็นหลัก (ไม่มี RFC ตัวเดียวที่นิยาม passkey) โดยใช้ RFC ของ IETF เป็นชิ้นส่วน:

| มาตรฐาน | ใช้ตรงไหน |
|---|---|
| [W3C Web Authentication Level 3](https://www.w3.org/TR/webauthn-3/) | API ฝั่ง browser (`navigator.credentials.create/get`) และขั้นตอนตรวจฝั่ง server (§7.1 registration, §7.2 authentication) |
| [FIDO2 CTAP 2.x](https://fidoalliance.org/specifications/) | โปรโตคอลระหว่าง browser กับ authenticator (browser จัดการให้) |
| [RFC 9052](https://www.rfc-editor.org/rfc/rfc9052) / [RFC 9053](https://www.rfc-editor.org/rfc/rfc9053) (COSE) | รูปแบบ public key ที่เก็บ (`COSE_Key`) และ algorithm id (ES256 = -7, EdDSA = -8) |
| [RFC 8812](https://www.rfc-editor.org/rfc/rfc8812) | COSE algorithm RS256 (-257) ที่ Windows Hello ใช้ |
| [RFC 8949](https://www.rfc-editor.org/rfc/rfc8949) (CBOR) | encoding ของ attestation object / authenticator data |
| [RFC 8809](https://www.rfc-editor.org/rfc/rfc8809) | IANA registry ของ attestation format / extension ของ WebAuthn |
| [RFC 4648 §5](https://www.rfc-editor.org/rfc/rfc4648#section-5) (base64url) | encoding ของ credential id / challenge ใน JSON |

งาน crypto/CBOR/COSE ทั้งหมดให้ [SimpleWebAuthn](https://simplewebauthn.dev) ทำ ไม่เขียนเอง — เหตุผลเดียวกับที่ใช้
`openid-client` แทนการ verify JWT ของ OIDC เอง (จุดเล็ก ๆ ที่พลาดง่ายอาจทำให้ปลอมลายเซ็นได้)

### ใช้ได้ 2 แบบ

1. **Login แบบไม่ใช้รหัสผ่าน** — ปุ่ม "Sign in with a passkey" ที่หน้า login ไม่ต้องกรอก email/password เลย (ใช้
   *discoverable credential*) แล้วได้ session เต็มทันที **แบบนี้ไม่ได้ข้าม 2FA**: server บังคับ
   `userVerification: required` และตรวจ flag UV ใน authenticator data ที่ถูกเซ็นมา (ไม่ใช่แค่ขอเฉย ๆ) แปลว่า authenticator
   ตรวจลายนิ้วมือ/ใบหน้า/PIN แล้วจริง passkey หนึ่งครั้งจึงครบ 2 ปัจจัยในตัว (สิ่งที่มี = อุปกรณ์ที่ถือ private key +
   สิ่งที่เป็น/รู้ = biometric/PIN) ตรงกับ NIST SP 800-63B-4 §3.1.7
   ([multi-factor cryptographic authentication](https://pages.nist.gov/800-63-4/sp800-63b.html#mfc))
2. **ใช้แทนโค้ด TOTP ในขั้น 2FA** — หลัง login ด้วยรหัสผ่านหรือ SSO หน้า `/2fa/verify` จะมีปุ่ม "Use a passkey instead"
   (แสดงเฉพาะบัญชีที่ลงทะเบียน passkey ไว้) ขั้นนี้ผ่านปัจจัยแรกมาแล้ว จึงขอ UV แบบ `preferred` (แค่ถือ authenticator อยู่ก็พอ)

```mermaid
sequenceDiagram
    actor U as ผู้ใช้
    participant FE as Frontend
    participant BE as Backend
    participant A as Authenticator<br/>(Touch ID / Windows Hello / security key)

    U->>FE: กด "Sign in with a passkey"
    FE->>BE: POST /api/auth/passkeys/login/options
    BE->>BE: สุ่ม challenge เก็บในตาราง webauthn_challenges
    BE-->>FE: options (challenge, rpId, userVerification: required)<br/>+ cookie webauthn_challenge (id ของแถว challenge)
    FE->>A: navigator.credentials.get(options)
    A->>U: ขอลายนิ้วมือ / ใบหน้า / PIN
    A-->>FE: assertion (authenticatorData + clientDataJSON + signature)
    FE->>BE: POST /api/auth/passkeys/login/verify { credential }
    BE->>BE: DELETE challenge (ใช้ได้ครั้งเดียว) แล้วตรวจ origin, rpIdHash,<br/>flag UP+UV, ลายเซ็นด้วย public key ที่เก็บไว้, signature counter
    BE->>BE: เช็คว่าบัญชีไม่ถูก disable และตั้ง TOTP ไว้แล้ว
    BE-->>FE: 200 { stage: "complete" } + access/refresh cookie
```

### ลงทะเบียน passkey

ทำได้ที่หน้า **Profile → Passkeys** หลัง login แล้วเท่านั้น และ**ต้องใส่โค้ด TOTP ปัจจุบันยืนยันก่อน (step-up)** —
passkey คือ credential ที่ login ได้โดยไม่ต้องใช้รหัสผ่านหรือโค้ดอีก ถ้าแค่มี session ก็เพิ่มได้ คนที่ขโมย session cookie ไป
ก็จะฝัง passkey ของตัวเองไว้เข้าบัญชีได้ถาวร (เหตุผลเดียวกับ regenerate backup codes) ระบบขอ `residentKey: required`
(เพื่อให้ login แบบไม่กรอก email ได้) และ `userVerification: required` โดยไม่ขอ attestation (ไม่จำกัดยี่ห้อ authenticator)

### จุดที่ออกแบบไว้โดยตั้งใจ

- **ต้องตั้ง TOTP ก่อนเสมอ** — passkey เพิ่มได้หลังผ่าน forced 2FA setup เท่านั้น TOTP + backup codes จึงยังเป็นทางกู้บัญชี
  เวลาอุปกรณ์หาย และ admin **reset 2FA จะลบ passkey ทั้งหมดของ user ด้วย** (reset 2FA หมายถึง "อุปกรณ์หาย" ซึ่ง passkey
  อาจอยู่ในอุปกรณ์นั้น)
- **Challenge ใช้ได้ครั้งเดียว** — เก็บฝั่ง server (ตาราง `webauthn_challenges`, อายุ 5 นาที) browser ถือแค่ id ใน httpOnly
  cookie แล้ว server ใช้ `DELETE ... RETURNING` ตอนตรวจ ไม่ว่าผลจะผ่านหรือไม่ challenge ยังผูกกับจุดประสงค์
  (`register`/`login`/`2fa`) และ user ด้วย
- **RP ID/origin มาจาก config ไม่ใช่จาก request** (`WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGIN`, default มาจาก `FRONTEND_ORIGIN`) —
  เหตุผลเดียวกับ `redirect_uri` ของ SSO: Vite proxy เปลี่ยน Host header ไปแล้ว
- **บัญชีที่ admin disable แล้ว login ด้วย passkey ไม่ได้** เหมือนทุกช่องทาง ส่วน password lockout ไม่ถูกเช็ค (เหตุผลเดียวกับ SSO:
  ใครรู้แค่ email ก็ยิงรหัสผิดให้บัญชีล็อกได้)
- **User handle** ที่ฝากไว้ใน authenticator คือ UUID ของบัญชี ไม่ใช่ email ([WebAuthn §14.6.1](https://www.w3.org/TR/webauthn-3/#sctn-user-handle-privacy) ห้ามใส่ข้อมูลส่วนบุคคล)
- Browser ยอมให้ใช้ WebAuthn เฉพาะ `https://` หรือ `http://localhost` — deploy จริงต้องมี HTTPS และเนื่องจาก passkey ผูกกับ
  RP ID ถ้าเปลี่ยน domain ทีหลัง passkey ที่ลงทะเบียนไว้ทั้งหมดจะใช้ไม่ได้

## 🔗 SSO / OIDC (Facebook, LINE, Keycloak)

นอกจาก login ด้วย email/password แล้ว ระบบรองรับ **Single Sign-On** ผ่าน:

- **Facebook Login** (OAuth 2.0)
- **LINE Login** (OpenID Connect)
- **Keycloak** (OpenID Connect — self-hosted identity provider)
- **OIDC ทั่วไป** (generic — ใช้ล็อกอินผ่าน IdP อื่นที่ compliant กับ OpenID Connect ได้ เช่น Google,
  Auth0, Okta, Azure AD, หรือ Keycloak realm อื่น)

ทุกตัวเป็น **optional** ปิดอยู่โดย default เปิดผ่าน `.env` ทีละตัว — ปุ่ม SSO บนหน้า login จะโผล่มาเฉพาะ
provider ที่เปิดไว้จริง (frontend เรียก `GET /api/auth/sso/providers` มาดูว่าเปิดตัวไหนบ้าง)

### หลักการที่สำคัญที่สุด: SSO ไม่ได้ยกเว้น 2FA

**Login ผ่าน SSO สำเร็จ ≠ ได้ session ใช้เรียก API ได้ทันที** — เหมือนกับ password login เป๊ะ ๆ
IdP ภายนอกแค่บอกว่า "คนนี้คือใคร" แต่ระบบจะยังพา user คนนั้นไปเข้า flow บังคับตั้ง/ยืนยัน 2FA (ตาม
[ขั้นตอนการทำงานของ 2FA](#-ขั้นตอนการทำงานของ-2fa) ด้านบน) เหมือน user ทุกคนไม่มีข้อยกเว้น — เพราะ
callback ของ SSO เรียกฟังก์ชันออก **pre-auth token ตัวเดียวกัน** กับที่ password login เรียก ไม่มี
code path พิเศษที่ข้ามไปออก session เต็มได้เลย

```mermaid
sequenceDiagram
    actor U as ผู้ใช้
    participant FE as Frontend
    participant BE as Backend API
    participant IdP as Identity Provider<br/>(Facebook/LINE/Keycloak/OIDC)
    participant DB as PostgreSQL

    U->>FE: กดปุ่ม "Continue with Keycloak"
    FE->>BE: GET /api/auth/sso/keycloak/start
    BE->>BE: สร้าง state/nonce/PKCE code_verifier<br/>เก็บใน cookie sso_state (เซ็นด้วย SSO_STATE_SECRET)
    BE-->>FE: 302 redirect ไป IdP's authorization endpoint
    FE->>IdP: (browser ตาม redirect)
    U->>IdP: Login ที่หน้าของ IdP เอง
    IdP-->>FE: 302 redirect กลับมาที่ /api/auth/sso/keycloak/callback?code=...&state=...

    FE->>BE: GET /api/auth/sso/keycloak/callback
    BE->>BE: เช็ค state ตรงกับ cookie sso_state ไหม (CSRF)
    BE->>IdP: แลก code เป็น token (server-to-server, ใช้ client secret)
    IdP-->>BE: access_token + id_token
    BE->>IdP: (ถ้าได้) ดึง userinfo เพิ่ม
    BE->>DB: หา user ที่ link กับ identity นี้อยู่แล้ว หรือสร้างใหม่<br/>(ดูลำดับการตัดสินใจในหัวข้อถัดไป)
    DB-->>BE: user row (role, totp_enabled, status)
    BE->>BE: user.status ต้องไม่ใช่ disabled ไม่งั้นปฏิเสธ

    Note over BE,FE: จากจุดนี้เหมือน password login เป๊ะ ๆ
    BE-->>FE: 302 redirect ไป #/2fa/setup หรือ #/2fa/verify<br/>+ cookie pre_auth_token (เหมือน password login ทุกอย่าง)
    FE->>U: บังคับตั้ง/ยืนยัน 2FA เหมือน user ทุกคน
```

### ระบบจับคู่ external identity กับ user ในระบบ

ตอน login สำเร็จจาก IdP ระบบต้องตัดสินใจว่า "นี่คือ user คนไหนในระบบเรา" ตามลำดับนี้ (ดูโค้ดจริงที่
[backend/src/services/sso.service.js](backend/src/services/sso.service.js) ฟังก์ชัน
`findOrCreateUserFromIdentity`):

1. เคย login ด้วย identity นี้มาก่อนแล้ว (มี row ใน `oauth_identities` ตรงกับ provider + provider user id)
   → ใช้ user เดิม
2. Email ที่ IdP ส่งมา **verified แล้ว** และตรงกับ user ที่มีอยู่ในระบบ (เช่น admin สร้างไว้ก่อน) → link
   identity เข้ากับ user เดิม (ไม่สร้างซ้ำ) — **ทำเฉพาะ email ที่ verified เท่านั้น** ถ้า IdP บอกว่า
   email ยังไม่ verified จะไม่ auto-link ให้ เพราะอาจเป็นคนละคนที่ดันใส่ email เดียวกันแต่ไม่ได้เป็น
   เจ้าของจริง (กัน account takeover)
3. ไม่มี user ให้ link เลย → สร้างใหม่ ให้ role `user` และ **ไม่มีรหัสผ่าน local** (`password_hash =
   NULL`) เพราะยังไม่เคยตั้งไว้ — ยังต้องผ่าน 2FA บังคับเหมือน user ทุกคนก่อนเข้าใช้งานได้

Account ที่มาจาก SSO อย่างเดียว (ไม่มีรหัสผ่าน local) จะไม่เห็นลิงก์ "เปลี่ยนรหัสผ่าน" ในหน้า Profile —
แต่ admin ยังสามารถกด "Reset password" ให้ในหน้า Admin Users ได้ตามปกติ (ทำให้ account นั้นมีรหัสผ่าน
local เพิ่มขึ้นมา ใช้ login ได้ทั้ง 2 ทาง)

### วิธีเปิดใช้งานแต่ละ provider

ทุก redirect URI ที่ต้องลงทะเบียนกับ provider คือ `http://localhost:5173/api/auth/sso/<provider>/callback`
(เปลี่ยน `<provider>` เป็น `facebook` / `line` / `keycloak` / `oidc`)

<details>
<summary><strong>Facebook Login</strong></summary>

1. สร้างแอปที่ [Facebook for Developers](https://developers.facebook.com/) → เพิ่ม product
   "Facebook Login" → เลือก "Web"
2. ใน Facebook Login settings ใส่ **Valid OAuth Redirect URI**:
   `http://localhost:5173/api/auth/sso/facebook/callback`
3. คัดลอก App ID / App Secret มาใส่ `backend/.env`:
   ```
   FACEBOOK_ENABLED=true
   FACEBOOK_CLIENT_ID=<App ID>
   FACEBOOK_CLIENT_SECRET=<App Secret>
   ```
4. `docker compose up -d --build` ใหม่ (หรือรอ nodemon restart เอง)

</details>

<details>
<summary><strong>LINE Login</strong></summary>

1. สร้าง channel ที่ [LINE Developers Console](https://developers.line.biz/console/) เลือกประเภท
   "LINE Login"
2. เปิด "OpenID Connect" ใน channel settings แล้วเพิ่ม **Callback URL**:
   `http://localhost:5173/api/auth/sso/line/callback`
3. คัดลอก Channel ID / Channel secret มาใส่ `backend/.env`:
   ```
   LINE_ENABLED=true
   LINE_CLIENT_ID=<Channel ID>
   LINE_CLIENT_SECRET=<Channel secret>
   ```
4. Email จาก LINE ต้องขอสิทธิ์ "email permission" แยกจาก LINE เป็นรายกรณี (อนุมัติมือ) — ถ้าไม่ได้ขอ/
   ยังไม่ได้รับอนุมัติ ระบบจะ fallback ไปสร้าง account ด้วย placeholder email อัตโนมัติ ใช้งานได้ปกติ
   ไม่ error

</details>

<details>
<summary><strong>OpenID Connect ทั่วไป (Google, Auth0, Okta, ...)</strong></summary>

ใช้ config ชุด `OIDC_*` สำหรับ IdP ตัวใดก็ได้ที่มี OpenID Connect Discovery document
(`/.well-known/openid-configuration`) — ตัวอย่างกับ Google:

```
OIDC_ENABLED=true
OIDC_DISPLAY_NAME=Google
OIDC_ISSUER_URL=https://accounts.google.com
OIDC_CLIENT_ID=<client id จาก Google Cloud Console>
OIDC_CLIENT_SECRET=<client secret>
```

Redirect URI ที่ต้องลงทะเบียนกับ provider: `http://localhost:5173/api/auth/sso/oidc/callback`

</details>

<details>
<summary><strong>Keycloak (self-hosted)</strong></summary>

มี 2 ทางเลือก:

**ทางเลือกที่ 1 — ใช้ตัวที่มาพร้อม repo (แนะนำสำหรับลองเล่น/เรียนรู้)**

```bash
docker compose -f docker-compose.yml -f docker-compose.keycloak.yml up -d --build
```

คำสั่งนี้จะรัน Keycloak ให้พร้อม import realm `twofa-example` ที่มี client (`twofa-backend`) และ
redirect URI ลงทะเบียนไว้ให้แล้วจาก [keycloak/realm-export.json](keycloak/realm-export.json) — ไม่ต้อง
ไปตั้งค่าอะไรในหน้า Keycloak admin console เลย พร้อม demo user ให้ทดสอบทันที:
**demo@example.com / DemoPass123**

เปิด [http://localhost:8080](http://localhost:8080) ด้วย admin console (`admin`/`admin` ตาม default
ใน `docker-compose.keycloak.yml` — เปลี่ยนได้ผ่าน `KEYCLOAK_ADMIN_USER`/`KEYCLOAK_ADMIN_PASSWORD` ใน
root `.env`) ถ้าอยากดู/แก้ config ของ realm

> ⚠️ Client secret ที่ใช้ (`twofa-backend-secret-change-me`) ถูก commit ไว้ใน git ตรง ๆ — ยอมรับได้
> เฉพาะเพราะ Keycloak instance นี้เป็น sandbox ในเครื่องตัวเองเท่านั้น **ห้ามเอา pattern นี้ไปใช้กับ
> Keycloak ที่มีผู้ใช้จริงเด็ดขาด**

**ทางเลือกที่ 2 — ต่อกับ Keycloak ของตัวเอง (ที่มีอยู่แล้ว/deploy เอง)**

```
KEYCLOAK_ENABLED=true
KEYCLOAK_ISSUER_URL=https://your-keycloak.example.com/realms/your-realm
KEYCLOAK_CLIENT_ID=<client id>
KEYCLOAK_CLIENT_SECRET=<client secret>
```

ถ้า Keycloak รันในเครือข่าย docker เดียวกันแต่ browser เข้าถึงด้วย host คนละตัวกับที่ backend เข้าถึง
(เช่นสถานการณ์เดียวกับ addon ในทางเลือกที่ 1) ต้องตั้ง `KEYCLOAK_PUBLIC_ISSUER_URL` ด้วย — ดูคำอธิบาย
เต็มเรื่อง internal vs public URL ใน [CLAUDE.md](CLAUDE.md#sso--oidc-facebook-line-keycloak-generic-oidc)

</details>

## 🛂 RBAC ทำงานอย่างไร

มี 3 role: `admin`, `manager`, `user` — permission ทั้งหมดกำหนดจากที่เดียวใน
[backend/src/config/permissions.js](backend/src/config/permissions.js):

```js
export const PERMISSIONS = {
  'users:read':  ['admin', 'manager'],  // manager ดูรายชื่อ user ได้ แก้ไขไม่ได้
  'users:write': ['admin'],             // สร้าง/แก้ role/reset ต่าง ๆ — admin เท่านั้น
  'audit:read':  ['admin'],             // ดู audit log — admin เท่านั้น
};
```

Middleware `requirePermission('users:write')` เช็ค `req.user.role` กับ map นี้ก่อนเข้าตัว controller
ทุกครั้ง (ดู [backend/src/middleware/rbac.middleware.js](backend/src/middleware/rbac.middleware.js))
เพิ่ม role หรือ permission ใหม่ แก้ที่ไฟล์เดียวนี้พอ ไม่ต้องไล่แก้ทุก route

ตัวอย่างการปฏิเสธจริง: `user` role เรียก `GET /api/admin/users` จะได้ `403 Forbidden` ทันที แม้จะมี
access token ที่ valid อยู่ก็ตาม เพราะการ login สำเร็จ ≠ มีสิทธิ์ทำทุกอย่าง

## 🔒 ความลับถูกเก็บอย่างไร: hash vs encrypt

ข้อกำหนดของโปรเจกต์นี้คือ **credential ทุกตัวเก็บในไฟล์ `.env`** (ไม่ hardcode ในโค้ด) และ
**secret ที่เก็บในฐานข้อมูลต้องไม่เก็บเป็นข้อความล้วน (plaintext)** — แต่ "hash" กับ "encrypt" ใช้ต่างกัน
คนละกรณี ตามตารางนี้:

| ข้อมูล | เก็บด้วย | ทำไม |
|---|---|---|
| รหัสผ่านผู้ใช้ | **bcrypt hash** (one-way) | ระบบไม่จำเป็นต้องรู้รหัสผ่านจริงเลย แค่เทียบว่า hash ตรงกันไหมตอน login |
| Backup codes | **bcrypt hash** (one-way) | เป็น secret สุ่มที่ใช้ครั้งเดียวทิ้ง เหมือนรหัสผ่าน — ไม่ต้องเอาค่าจริงมาโชว์ซ้ำอีก |
| TOTP secret | **AES-256-GCM encrypt** (two-way) | ระบบ**ต้อง**ถอดกลับเป็นค่าจริงได้ทุกครั้งที่ผู้ใช้ login เพื่อคำนวณโค้ด TOTP ที่คาดหวัง ณ เวลานั้น จะ hash แบบ one-way ไม่ได้เลยเพราะไม่มีทางย้อนกลับ |
| Refresh token | **SHA-256 hash** | ตัว token เองสุ่มจาก JWT ที่ entropy สูงมากอยู่แล้ว (ไม่ใช่คำที่คนจำได้แบบรหัสผ่าน) ไม่จำเป็นต้องใช้ bcrypt ที่ตั้งใจให้คำนวณช้าเพื่อกันเดา — SHA-256 พอสำหรับเทียบว่า token ที่ส่งมาตรงกับที่ DB เก็บไว้ |

จุดที่มักเข้าใจผิด: **TOTP secret เข้ารหัส ไม่ได้ hash** เพราะการ hash เป็น one-way (ทำแล้วย้อนกลับไม่ได้)
แต่ TOTP ต้องเอา secret ตัวจริงไปคำนวณ HMAC-SHA1 ทุกครั้งที่ตรวจโค้ด ถ้า hash secret ไว้ ระบบจะไม่มีวัน
ตรวจโค้ดจากแอปผู้ใช้ได้อีกเลย จึงต้องใช้ **AES-256-GCM** (symmetric encryption ที่ถอดกลับได้ด้วย key
ที่เก็บใน `.env` — `TOTP_ENCRYPTION_KEY`) แทน

## 🍪 Session & Token

| Cookie | อายุ | Secret (env var) |
|---|---|---|
| `pre_auth_token` | 5 นาที | `PRE_AUTH_TOKEN_SECRET` |
| `access_token` | 15 นาที | `ACCESS_TOKEN_SECRET` |
| `refresh_token` | 7 วัน | `REFRESH_TOKEN_SECRET` |
| `sso_state` | 10 นาที | `SSO_STATE_SECRET` (CSRF state + OIDC nonce + PKCE ระหว่าง redirect ไป-กลับ IdP เท่านั้น) |
| `webauthn_challenge` | 5 นาที | ไม่มี (เก็บแค่ id ของ challenge ที่อยู่ฝั่ง server) |

ทั้งหมดเป็น **httpOnly cookie** (JavaScript ฝั่ง browser อ่านไม่ได้ กัน XSS ขโมย token ไปใช้)
`SameSite=Lax` และ `Secure` เปิด/ปิดตาม `COOKIE_SECURE` ใน `.env` (เปิดเมื่อรันผ่าน HTTPS จริง)

`refresh_token` ถูก **rotate ทุกครั้งที่ใช้**: เรียก `POST /api/auth/refresh` แต่ละครั้ง token เก่าจะถูก
revoke (mark ในตาราง `refresh_tokens`) แล้วออกตัวใหม่ทันที ถ้ามีใครเอา refresh token ที่ revoke ไปแล้ว
มาใช้ซ้ำ (สัญญาณว่าโดนขโมย token ไปแล้วมีคนใช้คนละที่กัน) ระบบจะ revoke session **ทั้งหมด** ของ user
คนนั้นทันที เพื่อบังคับให้ login ใหม่ — เฉพาะ token ที่ถูก **rotate** ไปแล้วเท่านั้น (`replaced_by` มีค่า)
ส่วน token ที่ถูก revoke ตามปกติ (logout/เปลี่ยนรหัสผ่าน/admin) แค่ใช้ไม่ได้ ไม่ลาก session อื่นไปด้วย

Frontend เรียก `/api/auth/refresh` ให้เอง: request ไหนได้ `401` ที่ backend ติด `code: "session"` (access token 15 นาที
หมดอายุหรือไม่มี) `api.js` จะ refresh หนึ่งครั้งแล้วยิง request เดิมซ้ำ ผู้ใช้ที่เปิดหน้าเว็บทิ้งไว้จึงไม่หลุดจนกว่า refresh token
(7 วัน) จะหมด 401 อื่นที่เป็นคำตอบจริง (รหัสผ่านเดิมผิด, ขั้น 2FA, passkey) ไม่ถูกส่งซ้ำ refresh ที่ยิงพร้อมกันจะถูกรวมเป็นครั้งเดียว และข้ามแท็บก็ทำทีละแท็บ
(Web Locks) เพราะ refresh token ตัวเดียวถูกใช้สองครั้งจะเข้าเงื่อนไข "ถูกขโมย" ข้างบน

**เปลี่ยนรหัสผ่านแล้ว session อื่นทั้งหมดของบัญชีนั้นถูก revoke** (refresh token ทุกเครื่อง) แล้วออก session
ใหม่ให้เครื่องที่เปลี่ยนรหัสเท่านั้น

**รหัสผ่านชั่วคราวใช้ได้แค่ตั้งรหัสใหม่** — ระหว่างที่ `must_change_password` ยังเป็นจริง (admin login ครั้งแรก หรือบัญชีที่
admin สร้าง/รีเซ็ตให้) ทุก API ยกเว้น `/auth/me` และ `/auth/change-password` ตอบ `403` พร้อม
`code: "password_change_required"` และหน้าเว็บจะพากลับไปหน้าเปลี่ยนรหัสผ่านเสมอ รหัสผ่านใหม่ต้องยาวอย่างน้อย 10 ตัวอักษรและไม่เกิน
72 bytes (UTF-8, ภาษาไทยตัวละ 3 bytes) เพราะ bcrypt ไม่สนใจส่วนที่เกิน

### CSRF protection

Cookie ทุกตัวเป็น `SameSite=Lax` อยู่แล้ว แต่ยังมีชั้นเสริมสำหรับ request ที่เปลี่ยนสถานะ (POST/PATCH/DELETE):
**double-submit token** ด้วย [csrf-csrf](https://github.com/Psifi-Solutions/csrf-csrf) + ตรวจ `Origin` ต้องตรงกับ
`FRONTEND_ORIGIN` ([csrf.middleware.js](backend/src/middleware/csrf.middleware.js))

- Frontend ขอ token จาก `GET /api/csrf-token` (ตั้ง cookie `csrf_token` ให้ด้วย) แล้วแนบ header `X-CSRF-Token` ทุก request ที่ไม่ใช่ GET — `frontend/src/lib/api.js` ทำให้เอง และขอ token ใหม่ + ลองซ้ำ 1 ครั้งเมื่อ backend ตอบ `{ code: 'csrf' }`
- Request ที่ **ไม่มี header `Origin`** (curl, สคริปต์, smoke test) ข้ามการตรวจ token เพราะไม่ใช่ browser จึงไม่มี cookie ให้ attacker ขี่ — ใช้ `curl` ยิง API ตรง ๆ ได้ตามปกติ
- Request ที่มี `Origin` แต่ไม่ใช่ frontend ของเรา → 403 ทันที
- Secret ของ token derive จาก `SSO_STATE_SECRET` ด้วย HMAC ไม่ต้องตั้งตัวแปรใหม่
- Snyk Code/CodeQL อาจรายงาน "CSRF" ที่ `app.js` ซ้ำ: เป็น false positive เพราะ rule จับจากชื่อแพ็กเกจ `csurf` (เลิกดูแลแล้ว) ดู [CLAUDE.md](CLAUDE.md#ผลการสแกนความปลอดภัย)

## 📚 มาตรฐานและเอกสารอ้างอิง

[docs/STANDARDS.md](docs/STANDARDS.md) รวมมาตรฐานที่แต่ละขั้นตอนอ้างอิง (NIST SP 800-63B-4, WebAuthn Level 3, OpenID Connect,
RFC ของ IETF, OWASP) พร้อมเลขข้อและไฟล์ที่ implement และบอก[จุดที่โค้ดยังไม่ตรงมาตรฐาน](docs/STANDARDS.md#known-gaps--จุดที่ยังไม่ตรง)
ไว้ด้วย เช่น ยังไม่มี blocklist ของรหัสผ่าน ส่วน software ที่ใช้ให้เครดิตไว้ใน [CREDIT.md](CREDIT.md)

## 📁 โครงสร้างโปรเจกต์

```
MFA-example-coding/
├── README.md / README.th.md     # เอกสารนี้ฉบับอังกฤษ / ไทย (แก้แล้วต้องแก้ทั้งคู่)
├── docs/STANDARDS.md            # มาตรฐานที่อ้างอิง + จุดที่ยังไม่ตรง
├── docker-compose.yml
├── docker-compose.keycloak.yml  # addon: เพิ่ม Keycloak + ชี้ backend ไปที่มัน (รันคู่กับไฟล์บนเสมอ)
├── keycloak/realm-export.json   # realm/client/demo user ที่ Keycloak import ให้อัตโนมัติ
├── .env.example                 # ตัวแปรระดับ infra (DB credential, ports)
├── scripts/
│   ├── generate-secrets.sh      # สร้าง .env ทั้งหมด + generate secret ให้อัตโนมัติ
│   └── smoke-test.sh            # ทดสอบ flow หลักทั้งหมดแบบ end-to-end ระดับ API (ใช้ใน CI ด้วย)
├── e2e/ui-test.mjs              # ทดสอบผ่านหน้าเว็บจริงด้วย Playwright (ใช้ใน CI ด้วย)
├── .github/workflows/           # ci.yml (audit+Semgrep+OSV+Gitleaks+build+Trivy+smoke+UI test ทุก PR), codeql.yml, cd.yml (publish image ตอน tag)
├── .github/dependabot.yml       # อัปเดต dependency รายสัปดาห์ (npm x3, GitHub Actions, Dockerfile)
├── .gitleaks.toml               # config ของ Gitleaks (allowlist เฉพาะ false positive ที่ตรวจแล้ว)
├── .snyk                        # ให้ Snyk Code ข้าม skills/ (เป็นสำเนา snapshot)
├── skills/                      # Claude Code skills สกัดจากตัวอย่างใน repo นี้ (ดู skills/README.md)
├── CI-CD.md
├── CREDIT.md                    # รายชื่อ open-source software/บริการที่ใช้ในโปรเจกต์
├── backend/
│   ├── Dockerfile
│   ├── .env.example            # JWT secret, TOTP key, admin/test user bootstrap, SSO provider config ฯลฯ
│   └── src/
│       ├── config/              env.js (validate ด้วย zod), db.js, permissions.js, identityProviders.js (SSO)
│       ├── db/                  migrations/ (001_init ... 004_passkeys), migrate.js, seed.js
│       ├── middleware/          auth, rbac, rateLimit, csrf, error
│       ├── validators/          zod schema ของทุก request
│       ├── services/            business logic (user/token/twofa/passkey/audit/oidcClient/facebook/sso)
│       ├── controllers/         auth, admin, sso, passkey controller
│       └── routes/
└── frontend/
    ├── Dockerfile
    ├── .env.example
    └── src/
        ├── lib/                 api.js, passkeys.js (WebAuthn ceremonies), guards.js, stores/
        ├── pages/                1 ไฟล์ต่อ 1 หน้า (Login, Setup2FA, Verify2FA, AdminUsers, ...)
        ├── components/Navbar.svelte
        └── App.svelte            route table
```

รายละเอียดเชิงลึกกว่านี้ (การตัดสินใจออกแบบ, เหตุผลของแต่ละจุด) อยู่ใน [CLAUDE.md](CLAUDE.md), กระบวนการ
CI/CD อยู่ใน [CI-CD.md](CI-CD.md)

## ⚙️ ตัวแปรแวดล้อม (Environment Variables)

### Root `.env` (ใช้โดย docker-compose สำหรับ PostgreSQL)

| ตัวแปร | คำอธิบาย |
|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Credential ของฐานข้อมูล — ถูก forward เข้า backend container ให้อัตโนมัติ |
| `POSTGRES_PORT`, `BACKEND_PORT`, `FRONTEND_PORT` | Port บนเครื่อง host ที่ map เข้า container |

### `backend/.env`

| ตัวแปร | คำอธิบาย |
|---|---|
| `ACCESS_TOKEN_SECRET` / `REFRESH_TOKEN_SECRET` / `PRE_AUTH_TOKEN_SECRET` / `SSO_STATE_SECRET` | ต้องเป็นค่าสุ่มยาว ๆ คนละค่ากันทั้ง 4 ตัว (`openssl rand -hex 64`) — หรือรัน `scripts/generate-secrets.sh` ให้ทำให้อัตโนมัติ |
| `TOTP_ENCRYPTION_KEY` | 64 hex chars (`openssl rand -hex 32`) ใช้เข้ารหัส TOTP secret ในฐานข้อมูล |
| `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL` / `PRE_AUTH_TOKEN_TTL` | อายุ token แต่ละประเภท (ค่า default: `15m` / `7d` / `5m`) |
| `REDIS_URL` | (optional) เช่น `redis://redis:6379` ให้ rate limiter เก็บ counter ใน Redis ร่วมกันหลาย instance — ไม่ตั้ง = เก็บใน memory ดู `docker-compose.redis.yml` |
| `TRUST_PROXY` | ปล่อยเป็น `false` ไว้ ถ้าไม่มี reverse proxy จริงอยู่หน้า backend (ค่า default ปลอดภัยกว่า) |
| `COOKIE_SECURE` | ตั้ง `true` เฉพาะตอนรันผ่าน HTTPS จริง |
| `LOGIN_MAX_ATTEMPTS` / `LOGIN_LOCK_MINUTES` | นโยบาย account lockout |
| `TWOFA_MAX_ATTEMPTS` / `TWOFA_LOCK_MINUTES` | จำนวนโค้ด 2FA ผิดต่อบัญชีก่อนล็อก 2FA และระยะเวลาล็อก (default `5` / `15`) |
| `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN` / `WEBAUTHN_RP_NAME` | (optional) domain ที่ passkey ผูกไว้, origin ที่ browser ต้องรายงาน, ชื่อที่แสดงใน dialog ของ passkey — default คือ hostname ของ `FRONTEND_ORIGIN` / `FRONTEND_ORIGIN` / `TWOFA_ISSUER` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_FULL_NAME` | บัญชี admin ที่ seed ให้อัตโนมัติตอน start ครั้งแรก (ถูกบังคับเปลี่ยนรหัสผ่าน + ตั้ง 2FA ทันทีที่ login ครั้งแรก) |
| `TEST_USER_EMAIL` / `TEST_USER_PASSWORD` / `TEST_USER_FULL_NAME` | บัญชี role `user` สำหรับทดสอบ RBAC โดยไม่ต้องสร้างมือ (มี default ในตัว ไม่บังคับตั้งเหมือน `ADMIN_*`) — seed ให้เฉพาะเมื่อ `NODE_ENV` ไม่ใช่ `production` เท่านั้น |
| `FACEBOOK_ENABLED` / `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET` | เปิด Facebook Login (ดูวิธีขอมาที่หัวข้อ [SSO / OIDC](#-sso--oidc-facebook-line-keycloak)) |
| `LINE_ENABLED` / `LINE_CLIENT_ID` / `LINE_CLIENT_SECRET` | เปิด LINE Login |
| `KEYCLOAK_ENABLED` / `KEYCLOAK_ISSUER_URL` / `KEYCLOAK_CLIENT_ID` / `KEYCLOAK_CLIENT_SECRET` | เปิด Keycloak (มี `KEYCLOAK_PUBLIC_ISSUER_URL`/`KEYCLOAK_ALLOW_INSECURE` เพิ่มเติมสำหรับ setup แบบ docker-compose ในเครื่อง) |
| `OIDC_ENABLED` / `OIDC_DISPLAY_NAME` / `OIDC_ISSUER_URL` / `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | เปิด generic OIDC provider ใด ๆ (Google, Auth0, Okta, ...) |

ทุกตัวแปร SSO เป็น optional และปิดโดย default (`*_ENABLED=false`) — ถ้าเปิดไว้แต่ config ไม่ครบ backend
จะ log warning แล้ว disable provider นั้นให้เอง ไม่ทำให้ทั้ง app boot ไม่ขึ้น

### `frontend/.env`

| ตัวแปร | คำอธิบาย |
|---|---|
| `VITE_API_BASE_URL` | ปกติใช้ `/api` (ให้ Vite proxy จัดการต่อ ไม่ต้องรู้จัก backend host ตรง ๆ) |

ดูค่า default และคำอธิบายเต็มในตัวไฟล์ `.env.example` ของแต่ละที่

## 📡 API Reference

> **CSRF:** `GET /api/csrf-token` → `{ csrfToken }` — request จาก browser ที่ไม่ใช่ GET ต้องแนบ `X-CSRF-Token` (ดู [CSRF protection](#csrf-protection)) ส่วน client ที่ไม่ส่ง `Origin` (curl) ไม่ต้อง

### Auth (`/api/auth`)

| Method | Path | ต้อง login? | คำอธิบาย |
|---|---|---|---|
| POST | `/login` | ❌ | ตรวจ email/password → คืน stage `setup_required` หรือ `verify_required` เท่านั้น |
| POST | `/2fa/setup` | pre-auth (stage `setup`) | สุ่ม TOTP secret ใหม่ คืน QR code + secret |
| POST | `/2fa/setup/confirm` | pre-auth (stage `setup`) | ยืนยันโค้ดแรก → enable 2FA + ออก session + คืน backup codes |
| POST | `/2fa/verify` | pre-auth (stage `verify`) | ตรวจโค้ด TOTP/backup code → ออก session |
| POST | `/refresh` | refresh cookie | ขอ access token ใหม่ (rotate refresh token) |
| POST | `/logout` | ❌ (ใช้ refresh cookie ถ้ามี) | revoke refresh token, ลบ cookie ของการ login ทั้งหมด และบันทึกลง audit log |
| GET | `/me` | ✅ | ข้อมูลผู้ใช้ปัจจุบัน |
| POST | `/change-password` | ✅ | เปลี่ยนรหัสผ่าน (ต้องยืนยันรหัสเดิม) — revoke session อื่นทั้งหมด แล้วออก session ใหม่ให้เครื่องนี้ ใช้ได้แม้ยังเป็นรหัสผ่านชั่วคราว |
| POST | `/2fa/backup-codes/regenerate` | ✅ + โค้ด TOTP | สร้าง backup codes ชุดใหม่ (ชุดเดิมใช้ไม่ได้อีก) — ต้องส่ง `{ code }` เป็นโค้ด TOTP ปัจจุบัน (step-up) |

### Passkey (`/api/auth/passkeys`)

| Method | Path | ต้อง login? | คำอธิบาย |
|---|---|---|---|
| POST | `/login/options` | ❌ | เริ่ม login แบบไม่ใช้รหัสผ่าน — คืน options (challenge, `userVerification: required`) + cookie `webauthn_challenge` |
| POST | `/login/verify` | ❌ (ต้องมี cookie `webauthn_challenge`) | ตรวจ assertion `{ credential }` → ออก session เต็ม |
| GET | `/2fa/methods` | pre-auth (stage `verify`) | `{ totp, passkey }` — บัญชีนี้ใช้ passkey ในขั้น 2FA ได้หรือไม่ |
| POST | `/2fa/options` | pre-auth (stage `verify`) | เริ่มใช้ passkey แทนโค้ด TOTP (จำกัดเฉพาะ passkey ของ user คนนี้) |
| POST | `/2fa/verify` | pre-auth (stage `verify`) | ตรวจ assertion → ออก session (ผิดนับเข้า 2FA lockout เดียวกับโค้ด TOTP) |
| GET | `/` | ✅ | รายการ passkey ของตัวเอง |
| POST | `/register/options` | ✅ + โค้ด TOTP | เริ่มลงทะเบียน passkey — ต้องส่ง `{ code }` เป็นโค้ด TOTP ปัจจุบัน (step-up) |
| POST | `/register/verify` | ✅ | ตรวจ attestation `{ name, credential }` → เก็บ public key |
| DELETE | `/:id` | ✅ | ลบ passkey ของตัวเอง |

### SSO (`/api/auth/sso`)

| Method | Path | ต้อง login? | คำอธิบาย |
|---|---|---|---|
| GET | `/providers` | ❌ | รายชื่อ provider ที่เปิดไว้ (สำหรับวาดปุ่มบนหน้า login) |
| GET | `/:provider/start` | ❌ | Redirect ไปหน้า login ของ provider นั้น (`:provider` = `facebook`/`line`/`keycloak`/`oidc`) |
| GET | `/:provider/callback` | ❌ (แต่ต้องมี cookie `sso_state` ที่ถูกต้อง) | Provider redirect กลับมาที่นี่ → สำเร็จแล้ว redirect ต่อไปหน้า 2FA setup/verify เหมือน password login |

### Admin (`/api/admin`) — ต้อง login เสมอ + RBAC permission ตามตาราง

| Method | Path | Permission | คำอธิบาย |
|---|---|---|---|
| GET | `/users` | `users:read` | รายชื่อผู้ใช้ทั้งหมด (ค้นหาได้ด้วย `?search=`) |
| POST | `/users` | `users:write` | สร้างผู้ใช้ใหม่ (ต้องตั้ง 2FA เองตอน login ครั้งแรกเสมอ) |
| PATCH | `/users/:id` | `users:write` | แก้ role/status |
| POST | `/users/:id/reset-password` | `users:write` | ตั้งรหัสผ่านชั่วคราวใหม่ + บังคับเปลี่ยนรอบหน้า + ปลดล็อกบัญชี |
| POST | `/users/:id/reset-2fa` | `users:write` | ล้าง 2FA เดิม → login ครั้งหน้าต้องตั้งใหม่ (ไม่ใช่ทางลัดข้าม 2FA) |
| GET | `/audit-logs` | `audit:read` | ประวัติ login/2FA/การกระทำของ admin |

## 🛡 ความปลอดภัย: สแกนและ CI/CD

โค้ดในโปรเจกต์นี้ผ่านการสแกนความปลอดภัยด้วย `npm audit` + [Semgrep](https://semgrep.dev) +
[Trivy](https://trivy.dev) + [OSV-Scanner](https://google.github.io/osv-scanner/) + [Gitleaks](https://github.com/gitleaks/gitleaks) +
[CodeQL](https://codeql.github.com) + [Snyk](https://snyk.io) (Snyk เชื่อมกับ repo ผ่าน GitHub integration แล้วเปิด
PR แก้ dependency ให้อัตโนมัติ) และ manual review หลายรอบ — สรุปทุก finding ที่เจอและวิธีแก้อยู่ใน
[CLAUDE.md](CLAUDE.md#ผลการสแกนความปลอดภัย)

กระบวนการพัฒนา/ตรวจสอบอัตโนมัติ (CI) ทุก push/PR และ publish image (CD) ตอน release ออกแบบไว้ละเอียดที่
[CI-CD.md](CI-CD.md) — สรุปสั้น ๆ: ทุก PR ต้องผ่าน `npm audit`, Semgrep, OSV-Scanner, Gitleaks, CodeQL, `docker compose build`, Trivy และ
smoke test แบบ end-to-end ([scripts/smoke-test.sh](scripts/smoke-test.sh)) และ UI test ผ่าน browser ([e2e/ui-test.mjs](e2e/ui-test.mjs)) ก่อน merge ได้

## 🧱 ข้อจำกัดที่ตั้งใจไว้

โปรเจกต์นี้ตัด scope บางอย่างออกเพื่อให้โค้ดอ่านง่ายและโฟกัสที่ 2FA/RBAC/SSO เป็นหลัก:

- **ไม่มีหน้าสมัครสมาชิกสาธารณะด้วยรหัสผ่าน** — ตั้งใจให้เป็นระบบปิดที่ admin สร้างบัญชีด้วยรหัสผ่านให้
  เท่านั้น (login ผ่าน **SSO** เป็นข้อยกเว้นที่ตั้งใจ: สร้าง account ให้อัตโนมัติได้เพราะ IdP ภายนอกยืนยัน
  ตัวตนแทนแล้ว — แต่ยังต้องผ่าน 2FA บังคับเหมือนกันหมด)
- **ไม่มี "จำเครื่องนี้ไว้" เพื่อข้าม 2FA** — เจตนาให้ 2FA บังคับทุกครั้งที่ login แบบเข้มที่สุด รวมถึง
  login ผ่าน SSO ด้วย
- **ไม่มี SMS/email OTP** เป็นทางเลือกสำรอง (มีแต่ backup codes) — ลดความซับซ้อนของการต่อ third-party
- **Rate limiter เก็บ state ใน memory ของ process เป็นค่าเริ่มต้น** — ถ้ารันหลาย instance ให้ตั้ง `REDIS_URL`
  (หรือรันคู่ `docker-compose.redis.yml`) เพื่อใช้ counter ร่วมกัน
- **Passkey ใช้ได้เฉพาะหลังตั้ง TOTP แล้ว** (ไม่มีบัญชีแบบ passkey อย่างเดียว) — ตั้งใจให้ TOTP + backup codes
  เป็นทางกู้บัญชีเสมอ และยังไม่รองรับ conditional UI (passkey autofill ในช่อง email) เพื่อให้โค้ดฝั่ง frontend เรียบง่าย
- **Account lockout ไม่ครอบคลุม SSO login** — ตั้งใจ (กันไม่ให้ใครแค่รู้ email เหยื่อแล้วยิงรหัสผ่านผิด
  จนล็อก SSO ของเหยื่อไปด้วย) ดูเหตุผลเต็มใน [CLAUDE.md](CLAUDE.md)
- **Docker Compose รัน image แบบ dev** (nodemon และ Vite dev server) — ถ้าจะ deploy จริงให้ใช้ [image สำหรับ production](#image-สำหรับ-production)
- CI ทดสอบ SSO อัตโนมัติเฉพาะ Keycloak (job `keycloak-test`) — Facebook/LINE ต้องใช้บัญชีจริงของ provider จึงทดสอบมือเท่านั้น

## 🌱 แนวทางต่อยอด

อยากลองต่อยอดโปรเจกต์นี้เพื่อฝึกฝีมือเพิ่ม ลองทำสิ่งเหล่านี้:

- เพิ่ม conditional UI ของ passkey (`autocomplete="username webauthn"` + `useBrowserAutofill`) ให้ browser เสนอ passkey
  ในช่อง email เอง และส่ง Signal API (`PublicKeyCredential.signalUnknownCredential`) ให้ authenticator ลบ passkey ที่ถูกลบฝั่ง server แล้ว
- เพิ่มหน้า "sessions ที่ active อยู่" ให้ผู้ใช้เห็นและ revoke refresh token ของตัวเองได้เป็นรายตัว
- Deploy [image สำหรับ production](#image-สำหรับ-production) ขึ้น server จริง พร้อม HTTPS ด้านหน้า
- เพิ่ม Google/Microsoft/GitHub ผ่าน config `OIDC_*` เดิม (ไม่ต้องเขียนโค้ดใหม่ แค่ใส่ issuer/client id
  ของ provider นั้น)
- บังคับ step-up (ใส่โค้ด TOTP อีกครั้ง) ก่อนเปลี่ยนรหัสผ่านด้วย (ตอนนี้บังคับแล้วเฉพาะ regenerate backup codes และการเพิ่ม passkey)

## 🙏 Credits

รายชื่อ open-source software/บริการทั้งหมดที่ใช้ในโปรเจกต์นี้ อยู่ใน [CREDIT.md](CREDIT.md)

## License

ดู [LICENSE](LICENSE)

## 🧰 วิธีนำ repo และ skills ไปใช้ต่อ

### ใช้ repo นี้เป็นต้นแบบโปรเจกต์ของตัวเอง

```bash
git clone https://github.com/nuttkku/MFA-example-coding.git my-app && cd my-app
bash scripts/generate-secrets.sh      # สร้าง .env ทั้งหมดพร้อม secret สุ่ม (ไม่ commit ไฟล์ .env)
# แก้ ADMIN_EMAIL / ADMIN_PASSWORD ใน backend/.env (ไม่มี default) แล้ว:
docker compose up -d --build          # http://localhost:5173
```

ก่อนเอาไปต่อยอดจริงควรแก้: ชื่อโปรเจกต์ (`name` ใน `docker-compose.yml`, `package.json` ทั้ง 3 ที่,
`TWOFA_ISSUER`/`WEBAUTHN_RP_NAME`), ลบ/ปรับ `seedTestUser` (ไม่ทำงานเมื่อ `NODE_ENV=production` อยู่แล้ว),
ตั้ง `WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGIN` ให้ตรงโดเมนจริง (เปลี่ยนทีหลัง passkey เดิมใช้ไม่ได้), `COOKIE_SECURE=true`
เมื่อใช้ HTTPS และ `TRUST_PROXY` เมื่อมี reverse proxy ดู [ตัวแปรแวดล้อม](#️-ตัวแปรแวดล้อม-environment-variables)

ทดสอบก่อนแก้/ก่อน push (รายละเอียดใน [CI-CD.md](CI-CD.md)): `bash scripts/smoke-test.sh` และ
`(cd e2e && npm ci && npx playwright install chromium && node ui-test.mjs)` — **บน Windows** curl ของ Git Bash
ลบ cookie ที่หมดอายุไม่ครบ ทำให้ขั้น logout ใน smoke test ล้มทั้งที่ระบบถูกต้อง ให้รันใน Linux container แบบเดียวกับ CI:

```bash
docker run --rm --network container:<ชื่อ frontend container> -e BASE_URL=http://localhost:5173 \
  -v "$PWD/scripts:/s:ro" node:26-alpine sh -c "apk add -q bash curl; tr -d '\r' < /s/smoke-test.sh > /tmp/t.sh; bash /tmp/t.sh"
```

### ใช้เฉพาะบางส่วนผ่าน Skills

> 🗺 ภาพรวมทุก feature ที่หยิบไปใช้ได้ (ขั้นตอน, กติกาที่ห้ามพลาด, ไฟล์ที่ต้องดู, skill ที่ตรงกัน) อยู่ที่ [docs/features-canvas.html](docs/features-canvas.html) — เปิดออนไลน์ได้ที่ <https://nuttkku.github.io/MFA-example-coding/> หรือเปิดไฟล์ในเครื่องก็ได้ ไม่ต้อง build

ตัวอย่างแต่ละส่วนถูกสกัดเป็น Claude Code skill ที่ [skills/](skills/README.md) — แต่ละโฟลเดอร์มี `SKILL.md`
(กฎการออกแบบ + จุดที่เคยพลาดจริง) และ `reference/` (ไฟล์ source จริงให้ copy ไปปรับ):

| Skill | ใช้เมื่อ |
|---|---|
| `forced-totp-2fa` | บังคับ TOTP 2FA ให้ทุกคน |
| `passkeys-webauthn` | เพิ่ม passkey (passwordless + second factor) |
| `express-rbac-permissions` | สิทธิ์ตาม role + หน้า admin |
| `oidc-sso-login` | SSO ด้วย Keycloak/LINE/Facebook/OIDC |
| `secure-session-cookies` | session ด้วย JWT cookie + refresh rotation |
| `csrf-double-submit-spa` | ป้องกัน CSRF ให้ SPA ที่ใช้ cookie |
| `security-scanning-ci` | CI สแกนความปลอดภัย + วิธี triage finding |
| `svelte5-spa-auth-frontend` | Svelte 5 + Vite 8, guard, หน้า 2FA |
| `docker-compose-dev-stack` | Postgres + Express + Vite + Keycloak ด้วย compose |

clone repo นี้แล้วเปิด Claude Code ในโฟลเดอร์ ทุก skill ใช้ได้ทันที (มีสำเนาอยู่ใน `.claude/skills/`) ถ้าจะใช้ในโปรเจกต์อื่น:

```bash
cp -r skills/forced-totp-2fa ~/.claude/skills/                 # ส่วนตัว (ทุกโปรเจกต์)
cp -r skills/forced-totp-2fa <โปรเจกต์ของคุณ>/.claude/skills/   # เฉพาะโปรเจกต์นั้น (commit ให้ทีมได้)
```

จากนั้นสั่ง Claude Code เช่น "เพิ่ม 2FA แบบบังคับให้ระบบนี้" มันจะโหลด skill ที่ `description` ตรงให้เอง
ไฟล์ใน `reference/` เป็น snapshot ของโค้ด ณ ตอนสกัด — ปรับ import/path ให้เข้ากับโปรเจกต์ปลายทาง
