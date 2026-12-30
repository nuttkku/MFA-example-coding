# CI/CD Pipeline

เอกสารนี้อธิบาย**กระบวนการพัฒนา** (dev workflow) ของโปรเจกต์นี้ตั้งแต่แก้โค้ดจนถึง publish image —
ทั้ง CI (ตรวจสอบคุณภาพ/ความปลอดภัยอัตโนมัติทุกครั้งที่แก้โค้ด) และ CD (build/publish image ตอน release)

> **กฎสำคัญ:** [CLAUDE.md](CLAUDE.md) กำหนดให้อ่านไฟล์นี้ทุกครั้งก่อนเริ่มแก้ไข/เพิ่ม feature ใหม่
> เพื่อให้ขั้นตอนการพัฒนาสอดคล้องกับที่ pipeline บังคับไว้ ไม่ใช่มาพังตอน CI รันทีหลัง

## ภาพรวม

```mermaid
flowchart TD
    Dev["นักพัฒนาแก้โค้ด local"] --> Local["รัน local checks ก่อน push<br/>(ดูหัวข้อ 'รันเหมือน CI บนเครื่องตัวเอง')"]
    Local --> Push["git push / เปิด Pull Request"]

    Push --> CI{"CI (.github/workflows/ci.yml)"}
    CI --> Audit["npm audit<br/>(backend + frontend)"]
    CI --> Scan["Semgrep security scan<br/>(ทั้ง repo)"]
    CI --> Build["docker compose build<br/>(ทั้ง 2 image)"]
    Build --> ImageScan["Trivy image scan<br/>(backend + frontend image ที่ build เสร็จ)"]
    Build --> Smoke["Smoke test แบบ end-to-end<br/>(scripts/smoke-test.sh ผ่าน docker compose)"]
    Build --> UI["Browser UI test<br/>(e2e/ui-test.mjs ด้วย Playwright)"]

    Audit --> Gate{"ทุก job ผ่านหรือไม่?"}
    Scan --> Gate
    ImageScan --> Gate
    Smoke --> Gate
    UI --> Gate

    Gate -->|ผ่าน| Merge["Merge เข้า main"]
    Gate -->|ไม่ผ่าน| Fix["แก้ไขแล้ว push ใหม่"]
    Fix --> CI

    Merge --> Tag["สร้าง git tag vX.Y.Z ตอนพร้อม release"]
    Tag --> CD{"CD (.github/workflows/cd.yml)"}
    CD --> Publish["Build + push image ขึ้น GHCR<br/>ghcr.io/&lt;owner&gt;/mfa-example-backend:X.Y.Z<br/>ghcr.io/&lt;owner&gt;/mfa-example-frontend:X.Y.Z"]
    Publish --> Deploy["Deploy (นอก scope ของ repo นี้ - ดูหัวข้อ CD)"]
```

## CI — ตรวจสอบอัตโนมัติทุก push/PR

Implementation จริงอยู่ที่ [.github/workflows/ci.yml](.github/workflows/ci.yml) รันทุกครั้งที่ push เข้า
`main` หรือเปิด Pull Request มี 11 job ใน `ci.yml` (บวก CodeQL แยกอีก workflow) ที่ต้องผ่านทั้งหมด:

| Job | ทำอะไร | ทำไมต้องมี |
|---|---|---|
| `quality` | `npm run lint` (ESLint) + `prettier --check` + `npm test` (unit test ของ backend ด้วย `node:test`, ไม่ต้องใช้ DB) แยก matrix backend/frontend (`prettier --check` ตรวจทั้ง repo จึงรันแค่ใน matrix backend) | เร็วที่สุดในทุก job (ไม่ต้อง build image) จับ bug ระดับฟังก์ชันและรูปแบบโค้ดก่อนถึง smoke test |
| `audit` | `npm audit --audit-level=high` ทั้ง `backend/`, `frontend/` และ `e2e/` (แยก job ด้วย matrix, `fail-fast: false` ให้เห็นผลครบทุกตัว) | จับ dependency ที่มีช่องโหว่รู้จักแล้วก่อนที่จะหลุดเข้า image |
| `security-scan` | รัน [Semgrep](https://semgrep.dev) (ผ่าน Docker image `semgrep/semgrep`) ด้วย ruleset `p/security-audit`, `p/secrets`, `p/javascript`, `p/nodejsscan` แล้ว `--error` (fail ถ้าเจอ finding) | จับ pattern ที่เป็นช่องโหว่จริง เช่น GCM ที่ไม่ pin auth tag length, secret ที่ hardcode ในโค้ด — วิธีเดียวกับที่ใช้ตรวจโปรเจกต์นี้จริงตอนพัฒนา (ดู [CLAUDE.md](CLAUDE.md#ผลการสแกนความปลอดภัย)) |
| `osv-scan` | [OSV-Scanner](https://google.github.io/osv-scanner/) สแกน lockfile ทั้ง 3 โฟลเดอร์กับฐานข้อมูล OSV | เป็นแหล่งข้อมูลช่องโหว่คนละฐานกับ `npm audit` (ทดแทน `snyk test` ตอนโควตา Snyk หมด) — advisory ที่ยังไม่มีเวอร์ชันแก้และตรวจแล้วว่าไม่กระทบ ignore ได้ใน `osv-scanner.toml` ข้าง lockfile (ต้องมี `reason` + `ignoreUntil`) |
| `secret-scan` | [Gitleaks](https://github.com/gitleaks/gitleaks) สแกน git history ทั้งหมด (`fetch-depth: 0`) ตั้งค่าที่ [.gitleaks.toml](.gitleaks.toml) | จับ secret ที่เคย commit แม้ลบออกจากไฟล์ล่าสุดแล้ว |
| `build` | `docker compose build` — build ทั้ง backend และ frontend image (target `dev`; target `prod` ถูก build ใน `image-scan`) | กัน Dockerfile พังแบบไม่มีใครรู้จนกว่าจะ deploy จริง |
| `image-scan` | รัน [Trivy](https://trivy.dev) (ผ่าน [aquasecurity/trivy-action](https://github.com/aquasecurity/trivy-action)) สแกน image target `prod` (ตัวเดียวกับที่ CD publish) ของทั้ง backend/frontend หา CRITICAL/HIGH ที่มี fix แล้ว | `audit`/`security-scan` ดูแค่ source กับ `package.json` — ไม่เห็นช่องโหว่ที่มาจาก OS package ของ base image (เช่น `libssl`/`libcrypto` ของ Alpine) หรือ dependency ที่ resolve จริงตอน build เท่านั้นที่ image scan เห็น |
| `smoke-test` | `docker compose up -d --build` แล้วรัน [scripts/smoke-test.sh](scripts/smoke-test.sh) ยิง API จริงทั้ง flow: login บังคับ 2FA setup → ยืนยันโค้ด TOTP → ได้ backup codes → เปลี่ยนรหัสผ่าน (session เก่าถูก revoke) → refresh token ที่ rotate แล้วใช้ซ้ำถูกปฏิเสธและ revoke ทั้ง family → โค้ด TOTP ที่ใช้แล้วใช้ซ้ำไม่ได้ → backup code ใช้ได้ครั้งเดียว → endpoint ของ passkey (เพิ่ม passkey ต้อง step-up ด้วย TOTP, challenge ใช้ได้ครั้งเดียว, verify โดยไม่เริ่ม ceremony ถูกปฏิเสธ) → admin สร้าง user → RBAC ปฏิเสธ user ธรรมดาที่เรียก `/admin/users` (403) → logout แล้ว `/me` เป็น 401 → ใส่โค้ด 2FA ผิด 5 ครั้งแล้วบัญชีถูกล็อก 2FA (403) | Unit test ไม่พอสำหรับระบบที่หัวใจคือ "สถานะไหลผ่าน service หลายตัว" (login → 2FA → session → RBAC) — smoke test นี้คือชุดเดียวกับที่ยืนยัน flow ทั้งหมดด้วยมือตอนพัฒนาฟีเจอร์ 2FA/RBAC/SSO ครั้งแรก แปลงเป็น script ที่รันซ้ำได้ |
| `ui-test` | `docker compose up -d --build` แยกอีกชุด แล้วรัน [e2e/ui-test.mjs](e2e/ui-test.mjs) ด้วย Playwright (Chromium) กดหน้าเว็บจริงผ่าน Vite proxy: guard, forced 2FA setup/เปลี่ยนรหัส, หน้า admin (modal/สร้าง/ค้นหา/เปลี่ยน role/disable/reset), audit log, step-up regenerate backup codes, verify ด้วย backup code, passkey ผ่าน virtual authenticator ของ Chromium (ลงทะเบียนพร้อม step-up, login แบบไม่ใช้รหัสผ่าน, ใช้แทนโค้ด TOTP, ลบแล้ว login ไม่ได้, บัญชีที่ถูก disable หรือ admin reset 2FA แล้วใช้ passkey ไม่ได้), RBAC ของ user ธรรมดา และไม่มี browser error | smoke test ยิงแค่ API — มองไม่เห็น bug ฝั่ง frontend (routing, form, modal, การคุยกับ backend จริงของหน้าเว็บ) ใช้ stack แยกเพราะต้องทำ first login ของ bootstrap admin บนฐานข้อมูลใหม่ |
| `skills-sync` | `diff -r` ระหว่าง `skills/` กับ `.claude/skills/` แล้วรัน [scripts/check-skill-references.sh](scripts/check-skill-references.sh) | กันสำเนาใน skill ล้าหลังโค้ดจริง |
| `keycloak-test` | รัน stack คู่กับ `docker-compose.keycloak.yml` แล้วใช้ [e2e/keycloak-test.mjs](e2e/keycloak-test.mjs) login ผ่านฟอร์ม Keycloak จริง | ทดสอบ SSO ทั้ง redirect chain ซึ่ง smoke test ทำไม่ได้ |

ทุก job รันพร้อมกัน (ไม่ block กันเอง) ยกเว้น `image-scan`/`smoke-test`/`ui-test`/`keycloak-test` ที่รอ `build` ผ่านก่อน (ไม่มี
ประโยชน์จะสแกน/รันสแตกที่ build ไม่ผ่าน) PR จะ merge ได้ก็ต่อเมื่อทุก job เขียวหมด — ไม่มี job ไหนเป็น
"optional"

**เวอร์ชันของ Semgrep, OSV-Scanner และ Gitleaks ถูก pin** ใน `ci.yml` เพื่อไม่ให้ CI แดงเองเมื่อเครื่องมือออกเวอร์ชันใหม่ (rule และฐานข้อมูลช่องโหว่ยังโหลดล่าสุดทุกครั้ง)
Dependabot อัปเดต image ใน `docker run` ให้ไม่ได้ ต้องอัปเองทั้งใน `ci.yml` และคำสั่งในไฟล์นี้

**CodeQL** อยู่ใน [.github/workflows/codeql.yml](.github/workflows/codeql.yml) (query suite `security-extended`, รันทุก push/PR และทุกวันจันทร์) ผลขึ้นที่ tab Security → Code scanning ของ GitHub — repo เป็น public จึงใช้ฟรี (ถ้าเปลี่ยนเป็น private ต้องมี GitHub Advanced Security) เป็นตัวแทน `snyk code test` ที่ใกล้ที่สุด (data-flow analysis)

`.gitleaks.toml` allowlist เฉพาะ rule `generic-api-key` กับ `smoke-test.sh` สองไฟล์ (entropy heuristic เข้าใจผิดว่าโค้ด TOTP ที่สร้างตอนรันเป็น key) ไม่ใช่ปิดทั้ง rule

### Trivy เจอ noise จาก base image เยอะ — จัดการยังไง

Scan image ทั้งใบเจอช่องโหว่ที่ไม่เกี่ยวกับแอปเราเลยด้วย 2 กลุ่ม (verify แล้วจริงตอนพัฒนา ไม่ใช่เดา):

1. **npm CLI เองมี dependency ของตัวเอง** (`tar`, `glob`, `minimatch`, ...) อยู่ใต้
   `/usr/local/lib/node_modules/npm/node_modules/` — เป็น dependency ของ npm ตอนติดตั้ง package
   ไม่ใช่ของแอปเรา (แอปเราอยู่ที่ `/app/node_modules`) และไม่ถูกเรียกใช้ตอน container รันจริงเลย
   → ใช้ `skip-dirs` (เฉพาะ image backend — frontend prod เป็น nginx ไม่มี npm) ตัด path นี้ออกจากการสแกนไปเลย (ไม่ไล่ ignore เป็นราย CVE เพราะจะโผล่ CVE ใหม่
   เรื่อย ๆ ทุกครั้งที่ base image อัปเดต)

(เดิมมีอีก 2 กลุ่ม: binary Go ของ `esbuild` ที่ต้อง `skip-files` และ CVE ของ `vite` ที่ต้องอยู่ใน
`frontend/.trivyignore` — ทั้งคู่หมดไปแล้วตั้งแต่ย้ายเป็น Svelte 5 + Vite 8 ซึ่งใช้ rolldown แทน esbuild
และแก้ CVE นั้นแล้ว จึงลบ exclusion ทั้งสองออก ดู [CLAUDE.md](CLAUDE.md#ผลการสแกนความปลอดภัย) รอบ 4)

ส่วนที่ Trivy จับได้จริงและแก้แล้ว: **OpenSSL (`libssl`/`libcrypto`) ของ Alpine base image เก่ากว่า
patch ล่าสุด** — เพิ่ม `RUN apk update && apk upgrade --no-cache` ในทั้ง 2 Dockerfile ให้ดึง OS package
security patch ล่าสุดตอน build เสมอ ไม่พึ่งแค่เวอร์ชันที่ฝังมากับ base image ตอนนั้น

### ทดสอบ docker-compose.keycloak.yml ด้วยหรือไม่?

**ทดสอบแล้ว** — job `keycloak-test` รัน stack ด้วยทั้ง 2 compose file แล้วใช้ Playwright
([e2e/keycloak-test.mjs](e2e/keycloak-test.mjs)) ขับ redirect chain จริงไปที่ฟอร์ม login ของ Keycloak แล้วกลับมา: user ใหม่ตกไป
2FA setup โดยยังไม่มี session (`/auth/me` = 401) → ตั้ง TOTP → dashboard (role `user`, ไม่มีรหัสผ่าน local) → logout →
login ซ้ำได้ stage `verify` ไม่ใช่ `setup` → โค้ดที่ใช้ตอน setup ใช้ซ้ำไม่ได้ → โค้ดใหม่เข้าได้ เดิมเคยข้ามไว้เพราะคิดว่าต้อง mock
ฟอร์มของ Keycloak แต่ Playwright กรอกฟอร์มจริงได้ตรง ๆ (`#username`/`#password`/`#kc-login`) job นี้ช้าที่สุดเพราะต้องรอ
Keycloak import realm จนพร้อม

รันในเครื่อง: `docker compose -f docker-compose.yml -f docker-compose.keycloak.yml up -d --build` แล้ว
`(cd e2e && npm run test:keycloak)` (ต้องใช้ฐานข้อมูลใหม่)

## รันเหมือน CI บนเครื่องตัวเอง (ก่อน push)

```bash
# 0) lint + unit test (เร็ว ไม่ต้องมี Docker)
(cd backend && npm ci && npm run lint && npm test)
(cd frontend && npm ci && npm run lint)
npx prettier@3.9.10 --check .

# 1) audit dependency
cd backend && npm ci && npm audit --audit-level=high && cd ..
cd frontend && npm ci && npm audit --audit-level=high && cd ..

# 2) security scan (ใช้ Docker, ไม่ต้องติดตั้ง semgrep เอง)
docker run --rm -v "$PWD:/src" semgrep/semgrep:1.190.0 \
  semgrep scan --config p/security-audit --config p/secrets --config p/javascript --config p/nodejsscan \
  --exclude node_modules --exclude "*.md" --error /src

# 2b) OSV + secrets
docker run --rm -v "$PWD:/src" ghcr.io/google/osv-scanner:v2.8.1 scan source -r /src
docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:v8.30.1 detect --source /repo --no-banner --redact

# 3) build
docker compose build

# 4) image scan (ใช้ Docker, ไม่ต้องติดตั้ง trivy เอง)
docker build -t mfa-example-backend:scan ./backend
docker build -t mfa-example-frontend:scan ./frontend
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:latest image \
  --severity CRITICAL,HIGH --ignore-unfixed \
  --skip-dirs /usr/local/lib/node_modules/npm mfa-example-backend:scan
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:latest image \
  --severity CRITICAL,HIGH --ignore-unfixed mfa-example-frontend:scan

# 5) smoke test แบบเต็ม
bash scripts/generate-secrets.sh   # ถ้ายังไม่มี .env
docker compose up -d --build
bash scripts/smoke-test.sh
docker compose down -v

# 6) UI test ผ่าน browser (ต้องใช้ฐานข้อมูลใหม่อีกรอบ)
docker compose up -d --build
(cd e2e && npm ci && npx playwright install chromium && node ui-test.mjs)
docker compose down -v
```

ถ้า 6 ขั้นตอนนี้ผ่านบนเครื่องตัวเอง CI แทบไม่มีทางไม่ผ่าน (เป็น environment เดียวกัน คือ Docker)

## CD — publish image ตอน release

Implementation อยู่ที่ [.github/workflows/cd.yml](.github/workflows/cd.yml) trigger ด้วย git tag รูปแบบ
`vX.Y.Z` (semantic versioning) เท่านั้น — ไม่ trigger จาก push ปกติเข้า `main`

ทำงานต่อ service (backend, frontend):
0. ตรวจว่า tag เป็น `vX.Y.Z` ตรงรูปแบบ (`v1.2.3-rc1` ไม่ publish เพราะจะทับ `:latest`)
1. Build image target `prod` จาก `Dockerfile` ของ service นั้น
2. Push ขึ้น [GitHub Container Registry](https://ghcr.io) เป็น 2 tag: เลขเวอร์ชันที่ tag ไว้ (เช่น
   `ghcr.io/<owner>/mfa-example-backend:1.2.0`) และ `:latest`

### ทำไมไม่ deploy ต่อให้เลย

โปรเจกต์นี้เป็นตัวอย่างเพื่อการเรียนรู้ ไม่มี server/target จริงที่ตายตัว (ไม่รู้ว่าผู้ใช้จะ deploy ไป
VM, Kubernetes, หรือ platform ไหน) — การ publish image ที่ผ่านการทดสอบแล้วคือจุดที่ "ปลอดภัยและมีประโยชน์
กับทุกคน" ที่สุดที่จะหยุดไว้ ส่วนขั้นตอน deploy จริงปล่อยให้เป็นจุดต่อยอด (pluggable) ตามหัวข้อ
[แนวทางต่อยอด](README.th.md#-แนวทางต่อยอด) ของ README — ถ้าจะต่อ ให้เพิ่ม job ใหม่ใน `cd.yml` ที่ทำงาน
หลัง publish สำเร็จ เช่น `ssh` ไป pull image ใหม่บน VM, หรือ trigger webhook ของ platform ที่ใช้

### Rollback

เพราะทุก image ถูก tag ด้วยเลขเวอร์ชันที่ immutable (ไม่ใช่แค่ `latest`) การ rollback คือสั่ง deploy
ด้วย tag เวอร์ชันก่อนหน้าตรง ๆ (`docker pull ghcr.io/<owner>/mfa-example-backend:1.1.0`) ไม่ต้อง build
ใหม่ ไม่ต้อง revert commit ก่อน deploy — เก็บ image เวอร์ชันเก่าไว้เสมอ (ไม่ลบ tag ที่เคย release)

## Snyk (นอก pipeline นี้)

Repo นี้เชื่อมกับ [Snyk](https://snyk.io) ผ่าน GitHub integration (ตั้งค่าที่ฝั่ง Snyk ไม่ใช่ใน `ci.yml`) —
Snyk สแกน `package.json`/`package-lock.json` แล้วเปิด PR แก้ dependency ให้เอง (`[Snyk] Upgrade ...` /
`[Snyk] Security upgrade ...`) PR เหล่านั้นต้องผ่าน CI ชุดเดียวกับ PR ปกติทุกอย่าง **อย่า merge PR ที่ Snyk
ประเมินว่า Merge Risk: High (เช่น major upgrade) โดยไม่อ่านก่อน** — บ่อยครั้งมี non-breaking patch ที่แก้ CVE
เดียวกันได้ (ดูตัวอย่างรอบ 4 ใน [CLAUDE.md](CLAUDE.md#ผลการสแกนความปลอดภัย): Snyk เสนอ Express 5 เพื่อแก้
`qs` แต่ Express 4.22.3 ดึง `qs` ที่แก้แล้วมาให้เหมือนกัน)

### รัน Snyk จาก CLI บนเครื่อง

```bash
snyk auth                              # เปิดเบราว์เซอร์ให้ login ครั้งเดียว
(cd backend && snyk test)              # dependency (ทำแยกทีละโฟลเดอร์: backend / frontend / e2e)
snyk code test                         # static analysis ของโค้ดเรา (ใช้ --json เพื่อดู ruleId/บรรทัด)
```

free tier มีโควตา test ต่อเดือนจำกัด — รวมการรันให้น้อยครั้ง ผล `snyk code` ที่ rule จับจากชื่อแพ็กเกจ
(เช่น `UseCsurfForExpress`) ดู [CLAUDE.md](CLAUDE.md#ผลการสแกนความปลอดภัย) รอบ 5

### กดทับ (suppress) finding ของ Semgrep

ใช้ `// nosemgrep` ใส่**บรรทัดก่อนหน้า**บรรทัดที่โดนเท่านั้น (กดทับเฉพาะบรรทัดนั้น ไม่ใช่ทั้งไฟล์/ทั้ง rule)
พร้อม comment อธิบายว่าทำไมเป็น false positive — ห้ามแก้ CI ด้วยการถอด `--error` หรือ `--exclude-rule`
ทั้ง rule ทิ้ง

## Branching และ versioning

- **Branch protection บน `main` เปิดแล้ว**: push ตรงไม่ได้ ต้องผ่าน PR และ check ใน CI + CodeQL ต้องเขียวครบ 17 ตัว (ยกเว้น Snyk เพราะติดโควตา private test) ห้าม force-push/ลบ branch ไม่บังคับ reviewer เพราะผู้ดูแลคนเดียว (admin ข้ามได้ในกรณีฉุกเฉิน) — **เพิ่ม/เปลี่ยนชื่อ job ใน CI ต้องอัปเดตรายชื่อ required checks ใน Settings → Branches ด้วย** ไม่งั้น PR จะค้างรอ check ที่ไม่มีวันมา และ PR ที่แก้ `.github/workflows/` ต้อง merge ด้วย token ที่มี scope `workflow`
- Branch เดียว: `main` — PR ทุกอันต้องผ่าน CI ครบก่อน merge ไม่มี long-lived branch อื่น (repo เดี่ยว
  ขนาดเล็ก ยังไม่จำเป็นต้องมี `develop`/`release/*` branch)
- Versioning ตาม [Semantic Versioning](https://semver.org): `vMAJOR.MINOR.PATCH`
  - MAJOR: breaking change ที่ผู้ใช้เดิมต้องแก้ตาม (เช่น เปลี่ยนรูปแบบ migration ที่ไม่ backward compatible)
  - MINOR: เพิ่มฟีเจอร์ใหม่แบบไม่ breaking (เช่น เพิ่ม SSO provider ใหม่)
  - PATCH: bug fix / security fix ที่ไม่เพิ่มฟีเจอร์
- Tag สร้างจาก `main` เท่านั้น หลังจากที่ commit นั้นผ่าน CI บน `main` แล้ว (ไม่ tag branch อื่น)

## Secrets/permissions ที่ workflow ต้องใช้

| Workflow | ต้องการ | หมายเหตุ |
|---|---|---|
| `ci.yml` | ไม่ต้องตั้งค่าอะไรเพิ่ม | `scripts/generate-secrets.sh` สร้าง secret แบบสุ่มใช้ครั้งเดียวสำหรับรัน smoke test เท่านั้น ไม่ใช่ secret จริง |
| `cd.yml` | `permissions: packages: write` (ประกาศในไฟล์แล้ว) + `secrets.GITHUB_TOKEN` (GitHub ให้มาอัตโนมัติ) | ไม่ต้องสร้าง PAT หรือ secret เพิ่มเองเพื่อ push ขึ้น GHCR ของ repo ตัวเอง |

## เพิ่มเติม: ทำไมต้องมี CLAUDE.md ชี้มาที่ไฟล์นี้

Requirement ของโปรเจกต์นี้ระบุไว้ชัดว่าทุกครั้งที่แก้ไข feature ต้องทำตามกระบวนการ CI/CD ที่ออกแบบไว้ —
[CLAUDE.md](CLAUDE.md) จึงมีคำสั่งให้อ่านไฟล์นี้ก่อนเริ่มงานทุกครั้ง เพื่อให้ (1) รู้ว่าต้องรัน check อะไร
ก่อน push (หัวข้อ "รันเหมือน CI บนเครื่องตัวเอง" ด้านบน) และ (2) รู้ว่าถ้าเพิ่ม dependency ใหม่/แก้
Dockerfile/เปลี่ยน endpoint/เปลี่ยนหน้าเว็บ ต้องอัปเดต `scripts/smoke-test.sh` หรือ `e2e/ui-test.mjs` ให้ครอบคลุม flow ใหม่ด้วยหรือไม่ ไม่ใช่แค่
เขียนโค้ดเสร็จแล้วจบ

## แนวทางต่อยอด CI/CD

- ~~เพิ่ม Dependabot~~ — เพิ่มแล้ว ([.github/dependabot.yml](.github/dependabot.yml)): npm ทั้ง 3 โฟลเดอร์ + GitHub Actions + Dockerfile รายสัปดาห์ จัดกลุ่ม minor/patch เป็น PR เดียว ทุก PR ผ่าน `ci.yml` เหมือน PR ปกติ (ไม่พึ่งโควตา Snyk) major upgrade จะมาเป็น PR แยก ต้องอ่านก่อน merge
- ~~ทดสอบ Keycloak flow แบบ headless~~ — เพิ่มแล้ว (job `keycloak-test`)
- เพิ่ม staging environment: deploy image ที่ build จาก `main` ไปที่ staging อัตโนมัติทุกครั้งที่ merge
  ก่อนจะ tag เป็น release จริง
