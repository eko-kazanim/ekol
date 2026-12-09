# Eko-Kazanım Merkezi

Software for the **EKO-KÜLTÜR** project of Muhsin Yazıcıoğlu İlkokulu. Families and students bring
used books, toys and clothes to the school's Eko-Kazanım Merkezi; other students take them home.
Every physical item gets its own record and QR label, students earn points for bringing and taking,
and the school sees the environmental gain (CO₂e, water, energy, waste) of reuse.

> **Core principle:** nobody loses, everyone gains. Points and environmental values are separate and
> never converted into each other. The school's environmental total counts each item once.

It is a single **PWA web app** used on phones (staff at the desk), tablets and computers (management).
There is no native mobile app and no offline data entry.

---

## Contents

- [Status](#status)
- [Quick start](#quick-start)
- [First run: from an empty system to the first item](#first-run-from-an-empty-system-to-the-first-item)
- [Roles](#roles)
- [Testing on a phone](#testing-on-a-phone)
- [Scripts](#scripts)
- [Environment variables](#environment-variables)
- [Tech stack and architecture](#tech-stack-and-architecture)
- [Project structure](#project-structure)
- [Development workflow](#development-workflow)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Status

The MVP follows the four-week plan in the Functional Analysis (FA v2.0).

| Area | State |
|---|---|
| Invitation-only accounts, roles, sign-in, disabling accounts | ✅ Done |
| Role-based menu (phone bottom bar, desktop top bar) | ✅ Done |
| Academic years (one open year at a time) | ✅ Done |
| Student / class / teacher import from Excel with preview | ✅ Done |
| Student QR cards (printable A4) | ✅ Done |
| Environmental catalog upload (draft → active versions) | ✅ Done |
| Point ranges per product type | ✅ Done |
| Item intake: one record per physical item, weekly bring quota, points and eco ledgers | ✅ Done |
| QR labels as PDF (60×40 mm thermal roll and A4 3×7 sheet) | ✅ Done |
| Inventory, pending labels, dropping an item with a reason | ✅ Done |
| Camera scanning: student cards, book barcodes (ISBN), item labels | ✅ Done |
| Optional item photo with EXIF stripped | ✅ Done |
| Item delivery, weekly take quota, "bringer cannot take own item", quota exceptions | ✅ Done |
| Bonus points: proposal, approval by a different person, limits; linking teachers to classes | ✅ Done |
| Goals with 75% threshold lists, yearly student and class rankings (1, 1, 2 on ties) | ✅ Done |
| Phone use: installable PWA, offline page and connection banner, 44 px touch targets, card lists | ✅ Done |
| Public display screen (school TV and class smart board) with device links and masked names | ✅ Done |
| Reports (student report card, class, school, inventory, bonus, goals, audit) as screen, PDF and Excel; raw data export | ✅ Done |
| In-app notifications: bonus, goal thresholds, year closing, invitations, correction requests | ✅ Done |
| Item corrections (FA §6.1, AC-14): direct by the creator while in the centre, otherwise a manager-approved request; delta rows in the ledgers, undo delivery or drop | ✅ Done |
| Guided tours: a short highlighted walkthrough per screen on the first visit, replayable from the ? button | ✅ Done |
| Password reset, backups, hardening, deployment | ⏳ Week 4 |

Screens that are not built yet open with a "coming soon" note.

---

## Quick start

### Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 24 LTS | `node -v` |
| pnpm | 12 (pinned in `package.json`) | Comes with Node through Corepack, see below |
| Docker Desktop | recent | Runs PostgreSQL and the dev mail catcher. On Windows it needs WSL 2. |
| Git | any recent | |

Enable pnpm once (Windows: in a PowerShell **run as administrator**):

```bash
corepack enable
```

If you cannot run it as administrator, prefix every `pnpm` command with `corepack`
(for example `corepack pnpm dev`). It works the same.

### Setup

```bash
git clone https://github.com/eko-kazanim/ekol.git
cd ekol
pnpm install                 # also copies the barcode reader WASM into public/zxing
cp .env.example .env         # Windows PowerShell: Copy-Item .env.example .env
```

Open `.env` and set `BETTER_AUTH_SECRET` to a random value:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Then start the services, create the tables and run the app:

```bash
pnpm services:up             # PostgreSQL 18 + Mailpit in Docker
pnpm db:migrate              # applies everything in drizzle/
pnpm dev                     # http://localhost:3000
```

| Address | What |
|---|---|
| http://localhost:3000 | The app |
| http://localhost:8025 | Mailpit: every email the app sends in development lands here |

---

## First run: from an empty system to the first item

There is **no public sign-up**. Every account is opened by an invitation (FR-AC-01). The very first
account, a system administrator, is invited from the command line.

### 1. Invite yourself as the first administrator

```bash
pnpm admin:invite you@example.com "Your Name"
```

The command prints a one-time link valid for 72 hours:

```
Invitation link (valid 72 hours, single use):
http://localhost:3000/invite/RjNz...
```

Open it, choose your password (at least 8 characters) and sign in at `/login`. No password ever
passes through the terminal.

### 2. Invite the team

**Yönetim → Kullanıcılar ve davetler.** Enter name, email and role. The invitation email goes to
Mailpit in development (http://localhost:8025) and to the real inbox in production. From the same
screen you can resend (the old link stops working), revoke an invitation or disable an account.

### 3. Open the academic year

**Yönetim → Eğitim yılları.** The form is pre-filled with 1 September – 30 June. Only one year can be
open; all daily work is written to it.

### 4. Import students

**Yönetim → Öğrenci içe aktarma → "Boş şablonu indir".** Fill one row per student:

| Column | Required | Example |
|---|---|---|
| `school_number` | yes | `630` (unique; it links the same student across years) |
| `first_name` | yes | `Ayşe` |
| `last_name` | yes | `Yılmaz` |
| `class_code` | yes | `2-A` |
| `teacher_name` | yes | `Fatma Demir` |
| `active` | no | empty or `evet` = enrolled this year, `hayır` = listed but not enrolled |

Upload → the file is checked and previewed → **Onayla ve aktar**. Nothing changes until you confirm;
rows with errors (duplicate numbers, two teachers for one class, empty fields) block the import.
Then print QR cards per class from **Öğrenciler → sınıf seç → QR kartlarını yazdır**.

### 5. Load the environmental catalog

**Yönetim → Çevresel katalog.** Upload the reference table prepared by the environmental team
(FA Ek B.2):

`reference_code, category, reference_name, title, author, publisher, isbn, material, size_group,
electronic, clothing_type, size, co2_kg, water_liter, energy_kwh, waste_kg`

`category` accepts `book/toy/clothing` or `kitap/oyuncak/kıyafet`; decimals may use a comma. The upload
becomes a **draft**; review it and press **Aktifleştir**. Items already entered keep the values they
were entered with. A "Diğer" (other) type is added to each category automatically so intake never
stalls on an unlisted item.

### 6. Set point ranges

**Yönetim → Puan aralıkları.** For each product type set the bring and take point range. At the desk
staff pick a value inside the range; anything outside is rejected. A type without a range cannot be
entered.

### 7. Register the first item

**Ürün Girişi** → scan the student card (or search by name / school number) → category → fields →
find the environmental reference (scan the book barcode for ISBN) → points → optional photo →
**Kaydet**. The student stays selected for the next item. Open the label PDF from the success message
or later from **Ürünler → Etiket bekleyenler**, print, then mark them as printed.

### 8. Hand an item to a student

**Ürün Teslimi** → scan the item label → scan the receiving student's card → check the summary →
**Teslim et**. The desk refuses when the item is no longer in the centre, when the student brought
that item themselves, or when the student's weekly take quota for the category is full
(default 3 per category, week starts Monday 00:00 Turkey time). A manager can then allow one more,
either at the desk with a reason or ahead of time in **Yönetim → Kota istisnaları**.

### 9. Bonus points

First link each class to its teacher's account in **Yönetim → Sınıflar ve öğretmenler**; the Excel
import only knows teacher names, and a teacher can propose bonuses only for a linked class.

**Bonus Puan** → find the student → points and reason → **Öner**. The proposal waits until a school
or OAB manager other than the proposer approves it; only then do the points reach the student and the
class. Rejections need a reason. Managers see the number of proposals waiting for them next to
"Bonus Puan" in the menu. Limits per proposal and per student per year (starting at 10 and 50) are in
**Yönetim → Bonus ayarları**.

### 10. Goals and rankings

**Hedefler → Yeni hedef** (school and system admins): choose whether the goal is per student or per
class, the target points, the dates (whole days, Turkey time, inside the open year) and the
"approaching" threshold (75% by default). Each goal card lists **Hak Kazananlar** (reached the
target) and **Hedefe Yaklaşanlar** (at or above the threshold), from points earned between the goal
dates. The **sıralaması** tab ranks students and classes on the year's total points; equal points
share a place and the next place follows without a gap (1, 1, 2), as decided by the school.

### 11. Public display screen

**Yönetim → Genel gösterim ekranları → Yeni ekran.** Choose "Okul ekranı" for a TV in the centre or a
corridor, or a class for that classroom's smart board. The link is shown **once**; open it on the screen
and leave it open. It needs no login, refreshes every 10 seconds and shows only aggregated numbers and
masked names (initials such as "Ay. Yı." by default, or the "EKO630K" number format). Revoke a screen
there if its link is lost. Everyday equivalents (e.g. "≈ 120 km by car") appear only after the school
enters a factor and its source for each measure; the app never invents them.

### 12. Reports

**Raporlar** (admins, OAB and teachers) lists seven reports. Pick filters, press **Göster**, then
download **PDF** or **Excel**. For a student's cumulative report card choose **Tüm yıllar** in the
student report. The **Denetim raporu** and **Ham veri dışa aktarma** (one Excel sheet per table for a
year) are for school and system admins only. Every download is written to the audit log.

---

## Roles

Parents on duty and teachers have the **same item rights** (FA §3.1). Every authorization decision
lives in one place: [`src/lib/policy/index.ts`](src/lib/policy/index.ts).

| Role | Can do |
|---|---|
| Sistem yöneticisi (`SYSTEM_ADMIN`) | Everything, including inviting other system administrators |
| Okul yöneticisi (`SCHOOL_ADMIN`) | Users and invitations (except system admins), years, imports, classes, catalog, point ranges, quota exceptions, bonus settings, bonus proposals and approvals, item work |
| OAB yöneticisi (`OAB_ADMIN`) | Item work, bonus proposals and approvals, reports |
| Öğretmen (`TEACHER`) | Item work for all students, bonus proposals for the linked class only, reports |
| Veli – görevli (`PARENT`) | Item intake, labels, inventory, delivery |
| Öğrenci | No account; identified by the QR card |

---

## Testing on a phone

Browsers open the camera only on `https://` or `localhost`, so the plain `http://<your-ip>:3000`
address shows no camera. For phone testing on the same Wi-Fi:

1. Stop `pnpm dev` and run `pnpm dev:https`. The first run downloads `mkcert` and may ask Windows to
   trust a local certificate.
2. Put the network address printed by Next, **with https**, into `.env`:
   `TRUSTED_ORIGINS=https://192.168.1.20:3000` (otherwise sign-in from the phone is rejected).
3. Open that address on the phone and accept the certificate warning
   (Advanced → Proceed). The warning is expected for a local certificate.

**Add to home screen.** The app is a PWA: on Android Chrome use the menu → *Uygulamayı yükle / Ana
ekrana ekle*, on iPhone Safari *Paylaş → Ana Ekrana Ekle*. It then opens full screen like an app. The
service worker is registered only in production builds (`pnpm build && pnpm start`) and caches only
static build files; pages and student data are never stored on the phone. Without a connection the app
shows an offline page, and a red banner warns when the connection drops while a page is open.

Android Chrome uses the built-in barcode reader. iPhone Safari uses the bundled ZXing WebAssembly
reader (about 1 MB, served from our own server, loaded only when the scanner opens).

---

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Development server on http://localhost:3000 |
| `pnpm dev:https` | Same over HTTPS, for camera testing on phones |
| `pnpm services:up` | Starts PostgreSQL and Mailpit (Docker) and waits until healthy |
| `pnpm db:migrate` | Applies pending migrations from `drizzle/` |
| `pnpm db:generate` | Creates a migration from schema changes (`--name=...`; add `--custom` for hand-written SQL) |
| `pnpm admin:invite <email> "<Name>"` | Prints an invitation link for a system administrator |
| `pnpm test` | Runs all tests against a throwaway test database |
| `pnpm typecheck` | Generates route types and runs `tsc` |
| `pnpm lint` | ESLint |
| `pnpm build` / `pnpm start` | Production build / server |

---

## Environment variables

Copy `.env.example` to `.env`. Never commit `.env`.

| Variable | Purpose |
|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Used by Docker Compose to create the database |
| `DATABASE_URL` | Connection string the app uses |
| `BETTER_AUTH_SECRET` | Signs sessions; random, at least 32 bytes, different per environment |
| `BETTER_AUTH_URL` | Public base URL of the app; also used in invitation links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Outgoing mail (Mailpit in development) |
| `MAIL_FROM` | Sender of invitation emails |
| `TRUSTED_ORIGINS` | Extra sign-in origins, comma-separated (phone testing only; empty in production) |

---

## Tech stack and architecture

A **modular monolith**: one TypeScript code base, one deployment (AD-01).

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript strict |
| UI | Tailwind CSS 4, shadcn/ui (Base UI) |
| Database | PostgreSQL 18, Drizzle ORM, migrations in `drizzle/` |
| Auth | Better Auth (email + password, sessions, rate limiting); invitations are our own module |
| Validation | Zod |
| Excel | exceljs |
| PDF labels | @react-pdf/renderer with embedded Noto Sans (`assets/fonts`) |
| QR / barcodes | `qrcode` to draw, `barcode-detector` to scan |
| Photos | sharp |
| Tests | Vitest against a real PostgreSQL |

**Read [`AGENTS.md`](AGENTS.md) before writing code.** It holds the rules that must not be broken.
In short:

1. **Ledgers are append-only.** Points, eco values, item history and the audit log only accept
   INSERT; a database trigger rejects UPDATE/DELETE. Corrections are new rows.
2. **Delivery and intake run in one transaction** with the student row locked, so quotas cannot be
   exceeded by two staff at once.
3. **Every write form sends a one-time request id**, so a retried request on a weak GSM connection
   does not create a second record.
4. **Authorization only in the policy module.** A module never writes another module's tables.
5. **A label stays "pending" until staff confirm it was printed.**
6. **Personal data stays off devices and screens.** QR codes carry only opaque codes; photos have no
   EXIF and are served only to signed-in staff.

Requirement IDs used in code and tests (`FR-…`, `BR-…`, `AC-…`, `AD-…`) refer to the Functional
Analysis (FA v2.0) and the Architecture Decision Proposal. Ask the project lead for these documents.

---

## Project structure

```
src/
  app/
    (app)/            screens behind sign-in, with the shared menu
      admin/          users, years, catalog, point ranges
      reports/        report screens and PDF / Excel downloads
      items/          intake, inventory, label PDF, photos
      students/       list, Excel import, QR cards
    login/, invite/   public pages
    api/auth/         Better Auth endpoint
  modules/            business logic, one folder per module
    identity/         invitations, disabling users
    school/           years, students, classes, Excel import
    catalog/          environmental catalog, point ranges, reference matching
    items/            item records, intake, drop, labels, photos
    ledgers/          point and eco ledgers (append-only)
    reports/          report definitions, PDF and Excel exporters, raw data export
  lib/
    policy/           the only place for authorization decisions
    auth/             Better Auth setup and session helpers
    db/               Drizzle client and combined schema
    audit/, idempotency/, storage/, mail/, codes.ts, ...
  components/         shared UI, scanner, form helpers
  test/               test helpers
drizzle/              SQL migrations (generated + hand-written triggers and seeds)
scripts/              invite-admin, copy-zxing-wasm
assets/fonts/         Noto Sans for label and report PDFs (OFL license)
```

---

## Development workflow

- **Branches and PRs.** Work on a branch, open a pull request to `main`.
- **Before a PR:** `pnpm typecheck`, `pnpm lint` and `pnpm test` must pass.
- **Database changes:** edit the schema in `src/modules/*/schema.ts`, run
  `pnpm db:generate --name=short_description`, review the SQL, commit it. Never edit a migration that
  has been applied anywhere. Triggers, seeds and other hand-written SQL go into a `--custom` migration.
- **Tests** run against `eko_kazanim_test`, which is dropped and recreated on every run, so they may
  commit freely. Name tests after the rule they protect, e.g. `test("BR-009 …")`.
- **Language.** UI text is Turkish; code, comments, commits and this README are English.
- **Keep this README current.** When a feature lands, update the [Status](#status) table and any
  setup or first-run step it changes.
- **Sample data.** Never commit real student data. Keep local test files out of git
  (`ornek-excel/` is ignored).

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `pnpm` is not recognized | Run `corepack enable` as administrator, or use `corepack pnpm …` |
| Docker: "WSL is unresponsive" / `REGDB_E_CLASSNOTREG` | In an admin PowerShell run `wsl --install --no-distribution`, restart, start Docker Desktop |
| Docker: "Virtualization not enabled" | Enable Intel VT-x / AMD-V (SVM) in the BIOS |
| `pnpm db:migrate` cannot connect | `pnpm services:up` first; check nothing else uses port 5432 |
| Camera does not open on the phone | Use `pnpm dev:https` and an `https://` address; check camera permission |
| Sign-in from the phone fails | Add the phone's `https://` origin to `TRUSTED_ORIGINS` and restart |
| Invitation email never arrives (dev) | Look in Mailpit at http://localhost:8025 |
| Invitation link says invalid | It was used, revoked, resent or is older than 72 hours; send a new one |
| Label PDF shows wrong characters | The fonts in `assets/fonts` must be present; do not delete them |

---

## License

Not decided yet: **AGPL-3.0** or **Apache-2.0** (FA §13.1). The repository stays private until the
license is chosen and the MVP has passed its security review (FA §11.1).
