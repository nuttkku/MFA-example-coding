# 🔐 MFA Example — Login + RBAC + mandatory 2FA (TOTP) + Passkeys (WebAuthn) + SSO (OIDC/Facebook/LINE/Keycloak)

**English** | [ภาษาไทย](README.th.md)

> **ภาษาไทย:** โปรเจกต์ตัวอย่างสำหรับเรียนรู้ระบบ Login ที่บังคับ 2FA กับผู้ใช้ทุกคน พร้อม RBAC, Passkey และ SSO —
> อ่านฉบับภาษาไทยเต็มได้ที่ **[README.th.md](README.th.md)**

A learning project that shows **how to build a login system where every user must pass 2FA**, together with
**RBAC (role-based access control)**, user administration, **passkeys (WebAuthn/FIDO2)** and **single sign-on**
through Facebook, LINE, Keycloak or any OpenID Connect provider. The code is written to be read: it shows how TOTP,
JWT sessions, OAuth 2.0/OIDC, hashing, encryption and RBAC actually work.

> ⚠️ **This is an educational project.** Do not put it into production without a further security review
> (see [Intentional limitations](#-intentional-limitations) and the
> [known gaps against the standards](docs/STANDARDS.md#known-gaps--จุดที่ยังไม่ตรง)).

## Contents

- [Technology](#-technology)
- [Architecture](#-architecture)
- [Quick start](#-quick-start)
- [How 2FA works](#-how-2fa-works) — the heart of the project
- [Passkeys (WebAuthn / FIDO2)](#-passkeys-webauthn--fido2)
- [SSO / OIDC (Facebook, LINE, Keycloak)](#-sso--oidc-facebook-line-keycloak)
- [How RBAC works](#-how-rbac-works)
- [Storing secrets: hash or encrypt](#-storing-secrets-hash-or-encrypt)
- [Sessions and tokens](#-sessions-and-tokens)
- [Standards and references](#-standards-and-references)
- [Project structure](#-project-structure)
- [Environment variables](#-environment-variables)
- [API reference](#-api-reference)
- [Security scanning and CI/CD](#-security-scanning-and-cicd)
- [Intentional limitations](#-intentional-limitations)
- [Ideas for extending it](#-ideas-for-extending-it)
- [Reusing the repo and its skills](#-reusing-the-repo-and-its-skills)
- [Credits](#-credits) · [Report a vulnerability (SECURITY.md)](SECURITY.md)

[CLAUDE.md](CLAUDE.md) (design decisions) and [CI-CD.md](CI-CD.md) (pipeline) are in Thai.

## 🛠 Technology

| Part | Technology |
|---|---|
| Frontend | [Svelte 5](https://svelte.dev) + [Vite 8](https://vitejs.dev) + [svelte-spa-router](https://github.com/ItalyPaleAle/svelte-spa-router) |
| Backend | [Node.js 26](https://nodejs.org) + [Express 5](https://expressjs.com) |
| Database | [PostgreSQL 16](https://www.postgresql.org) through the `pg` driver, raw SQL with no ORM so the queries are visible |
| 2FA | [otplib](https://github.com/yeojz/otplib) (TOTP) + [qrcode](https://github.com/soldair/node-qrcode) |
| Passkeys | [SimpleWebAuthn](https://simplewebauthn.dev) (`@simplewebauthn/server` + `@simplewebauthn/browser`) |
| SSO / OIDC | [openid-client](https://github.com/panva/openid-client) v6 (Keycloak/LINE/generic OIDC) + hand-written Facebook OAuth 2.0 |
| Auth | [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken) (JWT in httpOnly cookies), [bcryptjs](https://github.com/dcodeIO/bcrypt.js) |
| Identity provider (optional) | [Keycloak](https://www.keycloak.org), as an addon container in `docker-compose.keycloak.yml` |
| Infrastructure | Docker + Docker Compose, GitHub Actions (CI/CD) |

## 🏗 Architecture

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

The browser only ever talks to one origin, `localhost:5173`. The Vite dev server proxies requests starting with
`/api` to the `backend` container (see [frontend/vite.config.js](frontend/vite.config.js)), so the backend's cookies
are **always same-origin**. That avoids the CORS and `SameSite=None` problems that SPA + API logins often run into.

**There are two ways to run Compose:**

| Variant | Command | Good for |
|---|---|---|
| Without Keycloak (default) | `docker compose up -d --build` | Learning 2FA/RBAC, or using real Facebook/LINE/OIDC credentials |
| With Keycloak | `docker compose -f docker-compose.yml -f docker-compose.keycloak.yml up -d --build` | Trying SSO end to end without registering anywhere; a realm and demo user are imported for you |

`docker-compose.keycloak.yml` is an **addon file**. It adds the `keycloak` service and points `backend` at it, and does
not replace `docker-compose.yml`, so always pass both `-f` options, including for `down`.

## 🚀 Quick start

### Requirements

- [Docker](https://www.docker.com/) with Docker Compose (included in Docker Desktop)
- [OpenSSL](https://www.openssl.org/) to generate secrets (already on macOS/Linux; included in Git Bash on Windows)

### Steps

**1. Create the .env files with random secrets**

```bash
bash scripts/generate-secrets.sh
```

The script copies `.env.example` to `.env` in the root, `backend/` and `frontend/`, then fills in
`ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`, `PRE_AUTH_TOKEN_SECRET`, `SSO_STATE_SECRET` and `TOTP_ENCRYPTION_KEY`
using `openssl rand`. It can be run again safely and never overwrites an existing file. To do it by hand, copy the files
yourself and use `openssl rand -hex 64` for the four token secrets and `openssl rand -hex 32` for `TOTP_ENCRYPTION_KEY`.

**2. Change the database and initial admin passwords (recommended)**

Set `POSTGRES_PASSWORD` in the root `.env`, and `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env`. The database password
is only needed in the root file; [docker-compose.yml](docker-compose.yml) passes it on to the backend.

**3. Build and run**

```bash
docker compose up -d --build
```

Or, to try SSO with Keycloak straight away (details under [SSO / OIDC](#-sso--oidc-facebook-line-keycloak)):

```bash
docker compose -f docker-compose.yml -f docker-compose.keycloak.yml up -d --build
```

On startup the backend runs the database migrations and creates the initial admin account. Follow along with
`docker compose logs -f backend`.

**4. Open the site**

Go to <http://localhost:5173>. Two accounts are created on the first start, with values from `backend/.env`:

| Role | Email | Password | Notes |
|---|---|---|---|
| `admin` | `ADMIN_EMAIL` (default `admin@example.com`) | `ADMIN_PASSWORD` (default `change_me_immediately!1`) | Asked to set up 2FA and change the password at first login |
| `user` | `TEST_USER_EMAIL` (default `user@example.com`) | `TEST_USER_PASSWORD` (default `UserTest123`) | No password change, but 2FA setup is still required. Use it to check that admin-only pages and endpoints are refused |

Both accounts must complete 2FA setup before they can do anything, even though one is a test account.

> ⚠️ The `TEST_USER_*` account exists only for trying out RBAC. It is **never created when `NODE_ENV=production`**.
> The `ADMIN_*` account is created in every environment because the system cannot be used without it, so change its
> default password.

### Other useful commands

```bash
docker compose logs -f backend    # API logs
docker compose down               # stop everything, keep the database
docker compose down -v            # stop and delete the database (accounts are seeded again next time)
(cd backend && npm ci && npm test) # unit tests (no database or Docker needed)
bash scripts/smoke-test.sh        # automated API test of the main flows (stack must be running)
(cd e2e && npm ci && npx playwright install chromium && node ui-test.mjs)  # test through the real UI (needs a fresh database)
```

> When running with Keycloak, add `-f docker-compose.yml -f docker-compose.keycloak.yml` to every `docker compose`
> command, not only `up`.

### Production images

Each Dockerfile has two targets. Compose builds `dev`. `docker build` builds the default, `prod`, which is also what CI scans
and what a `vX.Y.Z` tag publishes to GHCR:

```bash
docker build -t mfa-example-backend ./backend      # node, production dependencies only, port 4000
docker build -t mfa-example-frontend ./frontend    # static files behind non-root nginx, port 8080
```

| Setting | Container | Value |
|---|---|---|
| `API_PROXY_TARGET` | frontend | Where nginx sends `/api`, as `http://host:port` without a path (default `http://backend:4000`) |
| `FRONTEND_ORIGIN` | backend | The address users type in the browser |
| `TRUST_PROXY` | backend | `1`, or one more for each further proxy (such as an HTTPS load balancer); otherwise all users share one rate limit |
| `COOKIE_SECURE` | backend | `true` once the site is on HTTPS |

The backend also needs the database settings and secrets from [`backend/.env.example`](backend/.env.example). It runs with
`NODE_ENV=production`, so the test account is not created. Do not publish the backend's port: with `TRUST_PROXY` set, anyone
who reaches it directly could fake their IP address.

### Migrating from the old name (2fa-example)

This project used to be called **2FA Example** (`2FA-example-coding`). The Compose project name changed from
`2fa-example` to `mfa-example`, so the Postgres volume name changed too. The first `up` after updating therefore starts
with an **empty database**; the old data is still in the old volume. To keep using it, run this once:

```bash
docker compose -p 2fa-example down          # stop the old containers (keeps the volume)
docker volume create mfa-example_postgres_data
docker run --rm -v 2fa-example_postgres_data:/from -v mfa-example_postgres_data:/to alpine:3 \
  sh -c 'cp -a /from/. /to/'
docker compose up -d --build                # new name, old data
```

Existing `.env` files keep working. The new database defaults in `.env.example` (`mfa_app`/`mfa_example`) only apply to
newly created files. GHCR images are now named `ghcr.io/<owner>/mfa-example-backend|frontend`. Authenticator apps that are
already set up still show the old issuer name, and their codes still work.

## 🔑 How 2FA works

This is the most important part of the project.

**Principle:** an email and password alone **never produce a session that can call other APIs**, whatever the role. A
correct password only yields a short-lived (5 minutes) **pre-auth token** that is good for completing 2FA and nothing else.

### Case 1: the user has not set up 2FA yet (setup is forced)

```mermaid
sequenceDiagram
    actor U as User
    participant FE as Frontend
    participant BE as Backend API
    participant DB as PostgreSQL

    U->>FE: Enter email + password
    FE->>BE: POST /api/auth/login
    BE->>DB: Check password (bcrypt.compare)
    DB-->>BE: Correct, totp_enabled = false
    BE-->>FE: 200 { stage: "setup_required" }<br/>+ cookie pre_auth_token (stage=setup, 5 min)

    FE->>BE: POST /api/auth/2fa/setup
    BE->>BE: Generate a new TOTP secret<br/>store it encrypted with AES-256-GCM (not enabled yet)
    BE-->>FE: { qrCodeDataUrl, secret }
    FE->>U: Show the QR code for an authenticator app

    U->>FE: Enter the 6-digit code
    FE->>BE: POST /api/auth/2fa/setup/confirm { code }
    BE->>BE: Decrypt the secret, check the code with otplib
    BE->>DB: totp_enabled = true<br/>create 10 backup codes (stored as bcrypt hashes)
    BE-->>FE: 200 { backupCodes: [...] }<br/>+ cookies access_token, refresh_token<br/>+ clear pre_auth_token
    FE->>U: Show the backup codes (only once!)
```

### Case 2: the user already has 2FA (normal login)

```mermaid
sequenceDiagram
    actor U as User
    participant FE as Frontend
    participant BE as Backend API
    participant DB as PostgreSQL

    U->>FE: Enter email + password
    FE->>BE: POST /api/auth/login
    BE->>DB: Check password, totp_enabled = true
    BE-->>FE: 200 { stage: "verify_required" }<br/>+ cookie pre_auth_token (stage=verify, 5 min)

    U->>FE: Enter the 6-digit code (or a backup code)
    FE->>BE: POST /api/auth/2fa/verify { code }
    BE->>BE: Decrypt the stored secret, check the code with otplib<br/>(or compare backup code hashes for XXXX-XXXX)
    BE-->>FE: 200 { stage: "complete" }<br/>+ cookies access_token (15 min), refresh_token (7 days)<br/>+ clear pre_auth_token
    FE->>U: Open the dashboard
```

### What makes 2FA really mandatory

1. **No branch of the `login` controller can issue a full session.** In
   [auth.controller.js](backend/src/controllers/auth.controller.js), every successful path through `login` ends with a
   pre-auth token, whether or not `totp_enabled` is set.
2. **An admin cannot turn 2FA off for anyone.** The only option is a reset (`POST /api/admin/users/:id/reset-2fa`), which
   deletes the old secret and puts the user back in case 1 at the next login.
3. **Pre-auth tokens are signed with their own secret** (`PRE_AUTH_TOKEN_SECRET`). Even if a bug passed one to the access
   token check, verification would fail.
4. **A TOTP code works only once (replay protection).** The last accepted time step is stored in
   `users.totp_last_used_step`, so a code that was observed or phished after use is refused even before it expires.
5. **Codes cannot be guessed forever (per-account lockout).** After `TWOFA_MAX_ATTEMPTS` wrong codes (default 5), 2FA is
   locked for that account for `TWOFA_LOCK_MINUTES`. This counter is separate from the password lockout and is not reset
   by logging in with the password again, so someone who knows the password cannot get around it by changing IP address.
   An admin password or 2FA reset unlocks the account.

### Backup codes

When 2FA setup succeeds, or when the user regenerates codes on the Profile page (which needs a current TOTP code), the
system creates 10 codes in the form `XXXX-XXXX`. They are shown **once**, and only their bcrypt hashes are stored in
`backup_codes`. The dash is optional when typing one. Each works once in place of a TOTP code. A conditional
`UPDATE ... WHERE used_at IS NULL` ensures that only one of several simultaneous requests with the same code succeeds.

## 🗝 Passkeys (WebAuthn / FIDO2)

A passkey is a public-key credential. The private key is held by the user's authenticator (Touch ID/Face ID, Windows
Hello, Android, a security key such as a YubiKey, or a syncing password manager) and is **never sent to the server**, which
stores only the public key. A leaked database therefore cannot be used to log in. Passkeys also resist phishing, because
the browser ties each one to a domain (the RP ID) and will not sign for a different one.

### Standards involved

Passkeys are defined mainly by the **W3C and the FIDO Alliance**. No single RFC defines them, but several IETF RFCs supply parts:

| Standard | Used for |
|---|---|
| [W3C Web Authentication Level 3](https://www.w3.org/TR/webauthn-3/) | Browser API (`navigator.credentials.create/get`) and server-side checks (§7.1 registration, §7.2 authentication) |
| [FIDO2 CTAP 2.x](https://fidoalliance.org/specifications/) | Protocol between browser and authenticator (handled by the browser) |
| [RFC 9052](https://www.rfc-editor.org/rfc/rfc9052) / [RFC 9053](https://www.rfc-editor.org/rfc/rfc9053) (COSE) | Stored public key format (`COSE_Key`) and algorithm ids (ES256 = -7, EdDSA = -8) |
| [RFC 8812](https://www.rfc-editor.org/rfc/rfc8812) | COSE algorithm RS256 (-257), used by Windows Hello |
| [RFC 8949](https://www.rfc-editor.org/rfc/rfc8949) (CBOR) | Encoding of attestation objects and authenticator data |
| [RFC 8809](https://www.rfc-editor.org/rfc/rfc8809) | IANA registries for WebAuthn attestation formats and extensions |
| [RFC 4648 §5](https://www.rfc-editor.org/rfc/rfc4648#section-5) (base64url) | Encoding of credential ids and challenges in JSON |

[SimpleWebAuthn](https://simplewebauthn.dev) does all the cryptography, CBOR and COSE work, for the same reason that
`openid-client` validates OIDC tokens here: a small mistake in hand-written code could let signatures be forged.

### Two ways to use a passkey

1. **Passwordless login.** "Sign in with a passkey" on the login page needs no email or password (it uses a *discoverable
   credential*) and opens a full session. **This does not skip 2FA:** the server requires `userVerification: required` and
   checks the UV flag inside the signed authenticator data, which shows that the authenticator really checked a
   fingerprint, face or PIN. One passkey login therefore covers two factors: something you have (the private key) and
   something you are or know. NIST SP 800-63B-4 §3.1.7 classes this as
   [multi-factor cryptographic authentication](https://pages.nist.gov/800-63-4/sp800-63b.html#mfc).
2. **Instead of a TOTP code.** After a password or SSO login, `/2fa/verify` offers "Use a passkey instead" to accounts that
   have one. The first factor has already passed, so user verification is only `preferred` here.

```mermaid
sequenceDiagram
    actor U as User
    participant FE as Frontend
    participant BE as Backend
    participant A as Authenticator<br/>(Touch ID / Windows Hello / security key)

    U->>FE: Click "Sign in with a passkey"
    FE->>BE: POST /api/auth/passkeys/login/options
    BE->>BE: Create a random challenge in webauthn_challenges
    BE-->>FE: options (challenge, rpId, userVerification: required)<br/>+ cookie webauthn_challenge (id of the challenge row)
    FE->>A: navigator.credentials.get(options)
    A->>U: Ask for fingerprint / face / PIN
    A-->>FE: assertion (authenticatorData + clientDataJSON + signature)
    FE->>BE: POST /api/auth/passkeys/login/verify { credential }
    BE->>BE: DELETE the challenge (single use), then check origin, rpIdHash,<br/>UP+UV flags, signature against the stored public key, signature counter
    BE->>BE: Check that the account is not disabled and has TOTP set up
    BE-->>FE: 200 { stage: "complete" } + access/refresh cookies
```

### Registering a passkey

Passkeys are added under **Profile → Passkeys** after logging in, and a **current TOTP code is required first (step-up)**.
A passkey can log in without a password or code, so if a session were enough to add one, a stolen session cookie could be
turned into permanent access. Regenerating backup codes needs a code for the same reason. Registration asks for
`residentKey: required` (so login works without an email) and `userVerification: required`. It does not ask for
attestation, so any brand of authenticator is accepted.

### Deliberate design choices

- **TOTP always comes first.** Passkeys can only be added after the forced 2FA setup, so TOTP and backup codes remain the
  way back in if a device is lost. An admin **2FA reset also deletes all of the user's passkeys**, because they may be on
  the lost device.
- **Challenges are single-use.** They live on the server for 5 minutes (`webauthn_challenges`), and the browser holds only
  an id in an httpOnly cookie. Checking uses `DELETE ... RETURNING`, so a challenge is gone whether or not the check
  passes. Each is tied to a purpose (`register`/`login`/`2fa`) and, where known, a user.
- **RP ID and origin come from configuration, not the request** (`WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGIN`, defaulting to
  `FRONTEND_ORIGIN`), because the Vite proxy rewrites the Host header.
- **Disabled accounts cannot log in with a passkey.** Password lockout is not applied, because anyone who knows an email
  address could trigger it.
- **The user handle** stored in the authenticator is the account's UUID, not the email address
  ([WebAuthn §14.6.1](https://www.w3.org/TR/webauthn-3/#sctn-user-handle-privacy) forbids personal information there).
- Browsers allow WebAuthn only on `https://` or `http://localhost`, so a real deployment needs HTTPS. Passkeys are tied to
  the RP ID: changing the domain later makes every registered passkey unusable.

## 🔗 SSO / OIDC (Facebook, LINE, Keycloak)

Besides email and password, users can sign in through:

- **Facebook Login** (OAuth 2.0)
- **LINE Login** (OpenID Connect)
- **Keycloak** (OpenID Connect, self-hosted)
- **Any other OpenID Connect provider**, such as Google, Auth0, Okta, Azure AD or another Keycloak realm

All are **optional** and off by default. Each is switched on in `.env`, and the login page shows buttons only for enabled
providers (it asks `GET /api/auth/sso/providers`).

### The key rule: SSO does not bypass 2FA

**A successful SSO login does not give you a session.** The identity provider only says who the person is. The user then
goes through the same forced setup or verification as everyone else (see [How 2FA works](#-how-2fa-works)), because the SSO
callback issues the **same pre-auth token** as a password login. No separate path leads to a full session.

```mermaid
sequenceDiagram
    actor U as User
    participant FE as Frontend
    participant BE as Backend API
    participant IdP as Identity Provider<br/>(Facebook/LINE/Keycloak/OIDC)
    participant DB as PostgreSQL

    U->>FE: Click "Continue with Keycloak"
    FE->>BE: GET /api/auth/sso/keycloak/start
    BE->>BE: Create state/nonce/PKCE code_verifier<br/>store in cookie sso_state (signed with SSO_STATE_SECRET)
    BE-->>FE: 302 redirect to the IdP's authorization endpoint
    FE->>IdP: (browser follows the redirect)
    U->>IdP: Log in on the IdP's own page
    IdP-->>FE: 302 redirect to /api/auth/sso/keycloak/callback?code=...&state=...

    FE->>BE: GET /api/auth/sso/keycloak/callback
    BE->>BE: Check state against the sso_state cookie (CSRF)
    BE->>IdP: Exchange code for tokens (server to server, client secret)
    IdP-->>BE: access_token + id_token
    BE->>IdP: Fetch userinfo (if available)
    BE->>DB: Find the user linked to this identity, or create one<br/>(rules in the next section)
    DB-->>BE: user row (role, totp_enabled, status)
    BE->>BE: Refuse if user.status is disabled

    Note over BE,FE: From here on it is identical to a password login
    BE-->>FE: 302 redirect to #/2fa/setup or #/2fa/verify<br/>+ cookie pre_auth_token
    FE->>U: Forced 2FA setup/verification, as for every user
```

### Matching an external identity to a local user

After the IdP confirms a login, the backend decides which local user it belongs to, in this order (see
`findOrCreateUserFromIdentity` in [sso.service.js](backend/src/services/sso.service.js)):

1. The identity has been used before (a row in `oauth_identities` matches the provider and its user id): use that user.
2. The IdP reports a **verified** email that matches an existing user: link the identity to that user. An unverified email
   is **never** linked, because it may belong to someone else and linking it would allow account takeover.
3. Otherwise a new user is created with role `user` and **no local password** (`password_hash = NULL`). If the unverified
   email is already in use, the new account gets a placeholder address. It must still set up 2FA.

Accounts created through SSO do not see "change password" on the Profile page. An admin can still use "Reset password",
which gives the account a local password as a second way to sign in.

### Enabling each provider

The redirect URI to register is always `http://localhost:5173/api/auth/sso/<provider>/callback`, where `<provider>` is
`facebook`, `line`, `keycloak` or `oidc`.

<details>
<summary><strong>Facebook Login</strong></summary>

1. Create an app at [Facebook for Developers](https://developers.facebook.com/), add the "Facebook Login" product and
   choose "Web".
2. In the Facebook Login settings, add the **Valid OAuth Redirect URI**
   `http://localhost:5173/api/auth/sso/facebook/callback`.
3. Copy the App ID and App Secret into `backend/.env`:
   ```
   FACEBOOK_ENABLED=true
   FACEBOOK_CLIENT_ID=<App ID>
   FACEBOOK_CLIENT_SECRET=<App Secret>
   ```
4. Run `docker compose up -d --build` again.

</details>

<details>
<summary><strong>LINE Login</strong></summary>

1. Create a "LINE Login" channel in the [LINE Developers Console](https://developers.line.biz/console/).
2. Enable "OpenID Connect" in the channel settings and add the **Callback URL**
   `http://localhost:5173/api/auth/sso/line/callback`.
3. Copy the Channel ID and Channel secret into `backend/.env`:
   ```
   LINE_ENABLED=true
   LINE_CLIENT_ID=<Channel ID>
   LINE_CLIENT_SECRET=<Channel secret>
   ```
4. LINE approves access to email addresses separately. Without it, accounts are created with a placeholder email and work
   normally.

</details>

<details>
<summary><strong>Any OpenID Connect provider (Google, Auth0, Okta, ...)</strong></summary>

The `OIDC_*` settings work with any IdP that publishes an OpenID Connect discovery document
(`/.well-known/openid-configuration`). Example for Google:

```
OIDC_ENABLED=true
OIDC_DISPLAY_NAME=Google
OIDC_ISSUER_URL=https://accounts.google.com
OIDC_CLIENT_ID=<client id from Google Cloud Console>
OIDC_CLIENT_SECRET=<client secret>
```

Redirect URI to register: `http://localhost:5173/api/auth/sso/oidc/callback`

</details>

<details>
<summary><strong>Keycloak (self-hosted)</strong></summary>

**Option 1: the bundled instance (recommended for learning)**

```bash
docker compose -f docker-compose.yml -f docker-compose.keycloak.yml up -d --build
```

This starts Keycloak with the `twofa-example` realm, a `twofa-backend` client and its redirect URI already configured from
[keycloak/realm-export.json](keycloak/realm-export.json). Demo user: **demo@example.com / DemoPass123**

The admin console is at <http://localhost:8080> (`admin`/`admin` by default; change it with `KEYCLOAK_ADMIN_USER` and
`KEYCLOAK_ADMIN_PASSWORD` in the root `.env`).

> ⚠️ The client secret (`twofa-backend-secret-change-me`) is committed to git. That is acceptable only because this
> Keycloak is a local sandbox. **Never do this with a Keycloak that has real users.**

**Option 2: your own Keycloak**

```
KEYCLOAK_ENABLED=true
KEYCLOAK_ISSUER_URL=https://your-keycloak.example.com/realms/your-realm
KEYCLOAK_CLIENT_ID=<client id>
KEYCLOAK_CLIENT_SECRET=<client secret>
```

If the browser reaches Keycloak at a different host than the backend does, as in option 1, also set
`KEYCLOAK_PUBLIC_ISSUER_URL`. The reasons are explained in
[CLAUDE.md](CLAUDE.md#sso--oidc-facebook-line-keycloak-generic-oidc) (Thai).

</details>

## 🛂 How RBAC works

There are three roles: `admin`, `manager` and `user`. All permissions are defined in one place,
[backend/src/config/permissions.js](backend/src/config/permissions.js):

```js
export const PERMISSIONS = {
  'users:read':  ['admin', 'manager'],  // managers can list users but not change them
  'users:write': ['admin'],             // create, change role, reset: admin only
  'audit:read':  ['admin'],             // read the audit log: admin only
};
```

The `requirePermission('users:write')` middleware checks `req.user.role` against this map before the controller runs (see
[rbac.middleware.js](backend/src/middleware/rbac.middleware.js)). Adding a role or permission means editing that one file.

For example, a `user` calling `GET /api/admin/users` gets `403 Forbidden` even with a valid access token: being logged in is
not the same as being allowed to do everything.

## 🔒 Storing secrets: hash or encrypt

Credentials live in `.env` files, never in the code, and secrets in the database are never stored in plain text. Whether
to hash or encrypt depends on whether the original value is needed again:

| Data | Stored as | Why |
|---|---|---|
| User passwords | **bcrypt hash** (one-way) | The system only needs to compare, never to know the password |
| Backup codes | **bcrypt hash** (one-way) | Single-use random secrets that are never shown again |
| TOTP secrets | **AES-256-GCM encryption** (two-way) | The real value is needed at every login to compute the expected code |
| Refresh tokens | **SHA-256 hash** | The token is a signed value nobody could guess, so a deliberately slow hash such as bcrypt adds nothing |
| Passkey public keys | As is | A public key cannot be used to log in |

A common misunderstanding is that TOTP secrets should be hashed. TOTP computes an HMAC-SHA-1 from the real secret each time
a code is checked, so a hashed secret could never verify a code again. The encryption key is `TOTP_ENCRYPTION_KEY` in `.env`.

## 🍪 Sessions and tokens

| Cookie | Lifetime | Secret (env var) |
|---|---|---|
| `pre_auth_token` | 5 minutes | `PRE_AUTH_TOKEN_SECRET` |
| `access_token` | 15 minutes | `ACCESS_TOKEN_SECRET` |
| `refresh_token` | 7 days | `REFRESH_TOKEN_SECRET` |
| `sso_state` | 10 minutes | `SSO_STATE_SECRET` (CSRF state, OIDC nonce and PKCE during the trip to the IdP) |
| `webauthn_challenge` | 5 minutes | None: it holds only the id of a challenge stored on the server |

All are **httpOnly** (page JavaScript cannot read them, so XSS cannot steal the tokens) and `SameSite=Lax`. `Secure`
follows `COOKIE_SECURE` in `.env`; turn it on when serving over HTTPS.

**Refresh tokens are rotated on every use.** `POST /api/auth/refresh` revokes the old token and issues a new one. If a token
that was already rotated is presented again, it has probably been stolen, so **all** of that user's sessions are revoked.
Tokens revoked for ordinary reasons (logout, password change, admin action) just stop working and do not affect other
sessions.

**The frontend refreshes by itself.** When a request gets a `401` tagged `code: "session"`, `api.js` refreshes once and
repeats it, so users stay logged in until the refresh token expires. Other `401`s are real answers, such as a wrong current
password, and are not retried. Simultaneous refreshes are merged into one, and tabs take turns using Web Locks, because
using the same refresh token twice would look like theft.

**Changing the password revokes every other session** of the account and issues a new one to the current device.

**A temporary password only lets you set a new one.** While `must_change_password` is set (first admin login, accounts created
or reset by an admin), every API call except `/auth/me` and `/auth/change-password` gets a `403` with
`code: "password_change_required"`, and the frontend keeps leading back to the change-password page. New passwords must be
10 characters or more and at most 72 bytes (UTF-8), because bcrypt ignores anything longer.

### CSRF protection

On top of `SameSite=Lax`, state-changing requests (POST/PATCH/DELETE) are protected by a **double-submit token**
([csrf-csrf](https://github.com/Psifi-Solutions/csrf-csrf)) and an `Origin` check against `FRONTEND_ORIGIN`
([csrf.middleware.js](backend/src/middleware/csrf.middleware.js)):

- The frontend gets a token from `GET /api/csrf-token`, which also sets the `csrf_token` cookie, and sends it as
  `X-CSRF-Token` on every non-GET request. `frontend/src/lib/api.js` does this, and fetches a new token and retries once if
  the backend answers `{ code: 'csrf' }`.
- Requests **without an `Origin` header** (curl, scripts, the smoke test) skip the token check. They do not come from a
  browser, so there are no cookies for an attacker to exploit.
- Requests with a foreign `Origin` get `403`.
- The token secret is derived from `SSO_STATE_SECRET` with HMAC, so no extra variable is needed.
- Snyk Code and CodeQL may report missing CSRF protection in `app.js`. This is a false positive: their rules do not
  recognise `csrf-csrf`.

## 📚 Standards and references

[docs/STANDARDS.md](docs/STANDARDS.md) lists the standard behind each step (NIST SP 800-63B-4, WebAuthn Level 3, OpenID
Connect, IETF RFCs, OWASP), the section and the file that implements it. It also lists the
[places where the code does not meet them yet](docs/STANDARDS.md#known-gaps--จุดที่ยังไม่ตรง), such as the missing password
blocklist. Software used is credited in [CREDIT.md](CREDIT.md).

## 📁 Project structure

```
MFA-example-coding/
├── README.md / README.th.md     # this document in English / Thai (keep both in step)
├── docker-compose.yml
├── docker-compose.keycloak.yml  # addon: Keycloak, with the backend pointed at it
├── docker-compose.redis.yml     # addon: shared rate-limit counters in Redis
├── keycloak/realm-export.json   # realm, client and demo user imported by Keycloak
├── .env.example                 # infrastructure settings (database credentials, ports)
├── docs/STANDARDS.md            # standards and references, with known gaps
├── scripts/
│   ├── generate-secrets.sh      # creates the .env files with random secrets
│   └── smoke-test.sh            # end-to-end API test (also run in CI)
├── e2e/                         # Playwright tests through the real UI (also run in CI)
├── .github/workflows/           # ci.yml (every PR), codeql.yml, cd.yml (publishes images on a tag)
├── skills/                      # Claude Code skills extracted from this repo
├── CLAUDE.md                    # design decisions (Thai)
├── CI-CD.md                     # pipeline documentation (Thai)
├── CREDIT.md                    # open-source software and services used
├── backend/src/
│   ├── config/                  # env.js (zod validation), db.js, permissions.js, identityProviders.js (SSO)
│   ├── db/                      # migrations/, migrate.js, seed.js
│   ├── middleware/              # auth, rbac, rateLimit, csrf, error
│   ├── validators/              # zod schemas for every request
│   ├── services/                # business logic (user/token/twofa/passkey/audit/oidcClient/facebook/sso)
│   ├── controllers/             # auth, admin, sso, passkey
│   └── routes/
└── frontend/src/
    ├── lib/                     # api.js, passkeys.js (WebAuthn ceremonies), guards.js, stores/
    ├── pages/                   # one file per page
    ├── components/Navbar.svelte
    └── App.svelte               # route table
```

## ⚙️ Environment variables

### Root `.env` (used by Docker Compose)

| Variable | Description |
|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Database credentials, passed on to the backend container |
| `POSTGRES_PORT`, `BACKEND_PORT`, `FRONTEND_PORT` | Host ports mapped to the containers |

### `backend/.env`

| Variable | Description |
|---|---|
| `ACCESS_TOKEN_SECRET` / `REFRESH_TOKEN_SECRET` / `PRE_AUTH_TOKEN_SECRET` / `SSO_STATE_SECRET` | Four different long random values (`openssl rand -hex 64`), or let `scripts/generate-secrets.sh` create them |
| `TOTP_ENCRYPTION_KEY` | 64 hex characters (`openssl rand -hex 32`); encrypts TOTP secrets in the database |
| `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL` / `PRE_AUTH_TOKEN_TTL` | Token lifetimes (defaults `15m` / `7d` / `5m`) |
| `REDIS_URL` | Optional, for example `redis://redis:6379`. Shares rate-limit counters between instances; without it they are kept in memory |
| `TRUST_PROXY` | Leave as `false` unless a real reverse proxy sits in front of the backend |
| `COOKIE_SECURE` | Set to `true` only when serving over HTTPS |
| `LOGIN_MAX_ATTEMPTS` / `LOGIN_LOCK_MINUTES` | Password lockout policy (defaults `5` / `15`) |
| `TWOFA_MAX_ATTEMPTS` / `TWOFA_LOCK_MINUTES` | 2FA lockout policy (defaults `5` / `15`) |
| `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN` / `WEBAUTHN_RP_NAME` | Optional: the domain passkeys are tied to, the origin the browser must report, and the name shown in the passkey dialog. Defaults: hostname of `FRONTEND_ORIGIN` / `FRONTEND_ORIGIN` / `TWOFA_ISSUER` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_FULL_NAME` | Admin account created on the first start |
| `TEST_USER_EMAIL` / `TEST_USER_PASSWORD` / `TEST_USER_FULL_NAME` | Test account with role `user`; not created when `NODE_ENV=production` |
| `FACEBOOK_ENABLED` / `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET` | Facebook Login |
| `LINE_ENABLED` / `LINE_CLIENT_ID` / `LINE_CLIENT_SECRET` | LINE Login |
| `KEYCLOAK_ENABLED` / `KEYCLOAK_ISSUER_URL` / `KEYCLOAK_CLIENT_ID` / `KEYCLOAK_CLIENT_SECRET` | Keycloak (plus `KEYCLOAK_PUBLIC_ISSUER_URL` and `KEYCLOAK_ALLOW_INSECURE` for local Compose setups) |
| `OIDC_ENABLED` / `OIDC_DISPLAY_NAME` / `OIDC_ISSUER_URL` / `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | Any other OpenID Connect provider |

If an SSO provider is enabled but not fully configured, the backend logs a warning and disables that provider instead of
refusing to start.

### `frontend/.env`

| Variable | Description |
|---|---|
| `VITE_API_BASE_URL` | Normally `/api`, handled by the Vite proxy |

Each `.env.example` file documents the defaults in full.

## 📡 API reference

> **CSRF:** `GET /api/csrf-token` returns `{ csrfToken }`. Non-GET requests from a browser must send it as `X-CSRF-Token`
> (see [CSRF protection](#csrf-protection)). Clients that send no `Origin`, such as curl, do not need it.

### Auth (`/api/auth`)

| Method | Path | Login needed? | Description |
|---|---|---|---|
| POST | `/login` | ❌ | Checks email/password; returns only `setup_required` or `verify_required` |
| POST | `/2fa/setup` | pre-auth (stage `setup`) | Creates a TOTP secret; returns the QR code and secret |
| POST | `/2fa/setup/confirm` | pre-auth (stage `setup`) | Checks the first code, enables 2FA, opens a session, returns backup codes |
| POST | `/2fa/verify` | pre-auth (stage `verify`) | Checks a TOTP or backup code and opens a session |
| POST | `/refresh` | refresh cookie | New access token; rotates the refresh token |
| POST | `/logout` | ❌ (uses the refresh cookie if present) | Revokes the refresh token, clears all login cookies, and is recorded in the audit log |
| GET | `/me` | ✅ | The current user |
| POST | `/change-password` | ✅ | Needs the current password; revokes all other sessions. Allowed with a temporary password |
| POST | `/2fa/backup-codes/regenerate` | ✅ + TOTP code | Replaces the backup codes; send `{ code }` |

### Passkeys (`/api/auth/passkeys`)

| Method | Path | Login needed? | Description |
|---|---|---|---|
| POST | `/login/options` | ❌ | Starts passwordless login; returns options and the `webauthn_challenge` cookie |
| POST | `/login/verify` | ❌ (needs the `webauthn_challenge` cookie) | Checks `{ credential }` and opens a full session |
| GET | `/2fa/methods` | pre-auth (stage `verify`) | `{ totp, passkey }`: whether this account can use a passkey here |
| POST | `/2fa/options` | pre-auth (stage `verify`) | Starts using a passkey instead of a TOTP code |
| POST | `/2fa/verify` | pre-auth (stage `verify`) | Checks the passkey and opens a session; failures count toward the 2FA lockout |
| GET | `/` | ✅ | Your own passkeys |
| POST | `/register/options` | ✅ + TOTP code | Starts registration; send `{ code }` |
| POST | `/register/verify` | ✅ | Checks `{ name, credential }` and stores the public key |
| DELETE | `/:id` | ✅ | Deletes one of your own passkeys |

### SSO (`/api/auth/sso`)

| Method | Path | Login needed? | Description |
|---|---|---|---|
| GET | `/providers` | ❌ | Enabled providers, used to draw the login buttons |
| GET | `/:provider/start` | ❌ | Redirects to the provider (`facebook`/`line`/`keycloak`/`oidc`) |
| GET | `/:provider/callback` | ❌ (needs a valid `sso_state` cookie) | The provider returns here; continues to 2FA setup/verify |

### Admin (`/api/admin`) — login always required, plus the permission shown

| Method | Path | Permission | Description |
|---|---|---|---|
| GET | `/users` | `users:read` | List users (search with `?search=`) |
| POST | `/users` | `users:write` | Create a user, who must set up 2FA at first login |
| PATCH | `/users/:id` | `users:write` | Change role or status |
| POST | `/users/:id/reset-password` | `users:write` | Set a temporary password, require a change, unlock the account |
| POST | `/users/:id/reset-2fa` | `users:write` | Remove 2FA so it must be set up again at the next login |
| GET | `/audit-logs` | `audit:read` | Login, 2FA and admin activity |

## 🛡 Security scanning and CI/CD

The code is scanned with `npm audit`, [Semgrep](https://semgrep.dev), [Trivy](https://trivy.dev),
[OSV-Scanner](https://google.github.io/osv-scanner/), [Gitleaks](https://github.com/gitleaks/gitleaks),
[CodeQL](https://codeql.github.com) and [Snyk](https://snyk.io), and has been reviewed by hand several times. Every finding
and its fix is recorded in [CLAUDE.md](CLAUDE.md#ผลการสแกนความปลอดภัย) (Thai).

Every pull request must pass these scans, the Docker build, the API test
([scripts/smoke-test.sh](scripts/smoke-test.sh)) and the browser tests ([e2e/ui-test.mjs](e2e/ui-test.mjs)) before it can
be merged. Images are published when a version tag is pushed. See [CI-CD.md](CI-CD.md) (Thai).

## 🧱 Intentional limitations

Some things are left out to keep the code readable and focused on 2FA, RBAC and SSO:

- **No public sign-up with a password.** Admins create password accounts. SSO is the exception: an account is created on
  first login because the IdP has confirmed who the person is. 2FA is still required.
- **No "remember this device".** 2FA is required at every login, including SSO.
- **No SMS or email codes** as a fallback, only backup codes.
- **Rate-limit counters are kept in memory by default.** When running several instances, set `REDIS_URL` or add
  `docker-compose.redis.yml`.
- **Passkeys need TOTP first**, so there is always a way to recover the account. Passkey autofill (conditional UI) is not
  supported.
- **Account lockout does not apply to SSO**, so that knowing someone's email is not enough to lock them out.
- **Docker Compose runs the development images** (nodemon and the Vite dev server). For a real deployment use the
  [production images](#production-images).
- CI tests SSO only with Keycloak. Facebook and LINE need real accounts and are tested by hand.

## 🌱 Ideas for extending it

- Close the [known gaps against the standards](docs/STANDARDS.md#known-gaps--จุดที่ยังไม่ตรง), for example by adding a
  password blocklist.
- Add passkey autofill (`autocomplete="username webauthn"` + `useBrowserAutofill`) and the Signal API
  (`PublicKeyCredential.signalUnknownCredential`), so authenticators forget passkeys deleted on the server.
- Add an "active sessions" page where users can revoke individual refresh tokens.
- Deploy the [production images](#production-images) somewhere, with HTTPS in front.
- Add Google, Microsoft or another OIDC provider using only the existing `OIDC_*` settings.
- Ask for a TOTP code before a password change too. Today this step-up covers backup codes and adding passkeys.

## 🙏 Credits

All open-source software and services used here are listed in [CREDIT.md](CREDIT.md).

## License

See [LICENSE](LICENSE).

## 🧰 Reusing the repo and its skills

### As a starting point for your own project

```bash
git clone https://github.com/nuttkku/MFA-example-coding.git my-app && cd my-app
bash scripts/generate-secrets.sh      # creates all .env files with random secrets (never commit them)
# change ADMIN_EMAIL / ADMIN_PASSWORD in backend/.env, then:
docker compose up -d --build          # http://localhost:5173
```

Before building on it, change the project name (`name` in `docker-compose.yml`, the three `package.json` files,
`TWOFA_ISSUER`/`WEBAUTHN_RP_NAME`), set `WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGIN` to your real domain, set `COOKIE_SECURE=true`
for HTTPS, and set `TRUST_PROXY` if there is a reverse proxy. See [Environment variables](#-environment-variables).

Run the smoke and UI tests before pushing (details in [CI-CD.md](CI-CD.md)). **On Windows**, curl in Git Bash does not
clear expired cookies properly, so the logout step of the smoke test fails even though the system is correct. Run it in a
Linux container, as CI does:

```bash
docker run --rm --network container:<frontend container name> -e BASE_URL=http://localhost:5173 \
  -v "$PWD/scripts:/s:ro" node:26-alpine sh -c "apk add -q bash curl; tr -d '\r' < /s/smoke-test.sh > /tmp/t.sh; bash /tmp/t.sh"
```

### Just the parts you need, as skills

> 🗺 [docs/features-canvas.html](docs/features-canvas.html) gives an overview of every reusable feature, in Thai. It is also
> online at <https://nuttkku.github.io/MFA-example-coding/>.

Each part of the project is available as a Claude Code skill in [skills/](skills/README.md). Each folder has a `SKILL.md`
(design rules and mistakes made along the way) and a `reference/` folder with the real source files:

| Skill | Use it to |
|---|---|
| `forced-totp-2fa` | Require TOTP 2FA for everyone |
| `passkeys-webauthn` | Add passkeys (passwordless and as a second factor) |
| `express-rbac-permissions` | Add role-based permissions and an admin page |
| `oidc-sso-login` | Add SSO with Keycloak/LINE/Facebook/OIDC |
| `secure-session-cookies` | Build JWT cookie sessions with refresh rotation |
| `csrf-double-submit-spa` | Protect a cookie-based SPA from CSRF |
| `security-scanning-ci` | Set up security scanning in CI and triage findings |
| `svelte5-spa-auth-frontend` | Build login and 2FA pages with Svelte 5 + Vite 8 |
| `docker-compose-dev-stack` | Run Postgres + Express + Vite + Keycloak with Compose |

After cloning, open Claude Code in this folder and every skill is available (copies are in `.claude/skills/`). To use one
elsewhere:

```bash
cp -r skills/forced-totp-2fa ~/.claude/skills/               # for yourself, in every project
cp -r skills/forced-totp-2fa <your project>/.claude/skills/  # for one project (commit it to share with the team)
```

Then ask Claude Code for something like "add mandatory 2FA to this system" and it loads the matching skill. The files in
`reference/` are snapshots, so adjust imports and paths to fit your project.
