# CLAUDE.md — guidance for agents working in this repo

## Start here (new session / new teammate)
- **Live:** https://smashers-arena.netlify.app — health: `/api/health` →
  `{"backend":"sheets","ok":true}`. Human onboarding (access, setup, workflow) is
  in [`README.md`](./README.md); this file is the agent-facing detail.
- **State (2026-12-02):** customer site **live on real data** (bookings,
  accounts, event registration → Google Sheets). Staff portal `/staff` is a
  **placeholder** — Phase 5 is the next big piece (staff API endpoints already
  exist in `src/app/api`). Plan + open items: [`docs/10-port-plan.md`](./docs/10-port-plan.md).
- **Get running:** `nvm use` → `npm ci` → (with GCP access)
  `gcloud auth login --configuration=smashers` once, then `npm run setup:dev`
  (personal service-account key → `.env.local` on the **dev** sheet) →
  `npm run dev`. Without GCP access, `npm run dev` runs on in-browser demo data.
  `npm run check:sheet` verifies sheet access.
- **Open items / known follow-ups:** WhatsApp go-live needs the owner's Meta
  setup (docs/14 checklist) and real-number staging (see docs/14 "Testing with
  real numbers"); the WhatsApp PR stays unmerged until then, because merging
  switches production to code-login. Set `STAFF_PASSCODE` in Netlify (prod has
  none, so the staff gate can't unlock); replace placeholder content in the
  prod Settings/Events tabs (owner's job, in the sheet); accounting cut-over (the
  accountant switches to the App DB; old workbook → archive); `smash123` still
  ships in the client bundle via `DEFAULT_CONFIG` (harmless on prod — server
  only accepts the env passcode — clean up with Phase 5); Sheets latency ~1 s
  per call (bookings take 3–5 s); mobile header/hero layout nits from the
  2026-12-02 review (`docs/11-observations.md`).
- **Environments:** production = `main` → smashers-arena.netlify.app (prod
  sheet). **Staging = `staging` branch → staging--smashers-arena.netlify.app**
  (dev sheet + real WhatsApp; env scoped to `branch:staging`). PR Deploy
  Previews = demo data only. Local = dev sheet + simulated WhatsApp.
- **Safety rules:** never run tests/scripts against the **production** sheet
  (use dev); never commit/print secrets; ship via PR only (main is protected).

## WhatsApp booking flow (built 2026-12-02 — spec [`docs/14-whatsapp-booking.md`](./docs/14-whatsapp-booking.md))
- Login = **WhatsApp one-time code** (no passwords, no guest bookings). Booking
  = `held` (10 min) → upload bank-transfer screenshot → `awaiting` → staff tap
  Confirm/Deny on their **personal WhatsApps** (`WHATSAPP_ADMIN_NUMBERS`,
  first tap wins). Sender = the main number **03707350426 via coexistence**
  (stays in the Business app) → `confirmed`/`denied`; no answer in 15 min
  → auto-confirm. Timers are pure functions in `lib/bookingStatus.ts` (applied
  lazily on read) + a minute sweep (`netlify/functions/sweep.mts` →
  `/api/cron/sweep`). Decisions in `docs/10-port-plan.md`.
- Code: `src/server/whatsapp.ts` (Cloud API + dev outbox + webhook helpers),
  `src/server/storage.ts` (Netlify Blobs / `.data/` for screenshots, codes,
  rate limits — one store per sheet), routes `api/auth/{code,verify,signup}`,
  `api/bookings/[id]/{payment,screenshot}`, `api/whatsapp/webhook`,
  `api/cron/sweep`, `api/dev/outbox[/tap]`. Templates: `docs/whatsapp-templates.md`.
- **Local testing without Meta:** `DEV_OUTBOX=1` (written by `npm run setup:dev`)
  shows login codes on screen, logs messages to `GET /api/dev/outbox`, and
  `POST /api/dev/outbox/tap {"payload":"confirm:<bookingId>"}` plays a staff tap.
  Login codes are rate-limited (3/number/15 min, 10/IP/hour) — clear
  `.data/rate` locally if automated tests hit it. Never set `DEV_OUTBOX` in
  Netlify.
- Security invariants: webhook requires a valid `X-Hub-Signature-256`; only
  taps **from a `WHATSAPP_ADMIN_NUMBERS` number** count; decisions are idempotent (only
  `awaiting` changes); screenshots are private (staff cookie or HMAC-signed link
  in the sheet's `screenshot` column).

## What this project is
Smashers Arena: a two-surface web product (public **customer site** + **staff
portal**) for a table-tennis arena in Lahore, sharing one data layer. The
**Next.js app is ported** from the imported design in `design-reference/`
(behavior source of truth). **Backend = Google Sheets** (decided 2026-12-02,
low-traffic startup) — see "Backend" below; don't re-propose a different
database unless asked.

## Stack & commands
Next 16 (App Router, Turbopack) · React 19 · TS · Tailwind v4 · React Query ·
Vitest. **Requires Node ≥ 20** — run `nvm use` first (reads `.nvmrc` → 22; on
the owner's machine nvm `default` is Node 18, which breaks the build). Then:
`npm run dev` / `npm test` / `npm run typecheck` / `npm run lint` /
`npm run build`. Keep all of them green.

## Git, CI & deploy
- **`main` is protected** by a GitHub ruleset ("Protect main"): no direct
  pushes, no force-push — every change goes through a **PR** (0 approvals
  needed). Workflow: branch → commit → `gh pr create` → wait for checks →
  `gh pr merge --merge --delete-branch`.
- **CI**: `.github/workflows/ci.yml` (lint · typecheck · test · build, Node from
  `.nvmrc`) on every PR + push to `main`. Dependabot weekly (`.github/dependabot.yml`).
- **CD**: Netlify auto-deploys `main` to production and builds a Deploy Preview
  per PR; its build runs `npm test && npm run build` ([`docs/12-deploy.md`](./docs/12-deploy.md)).

## Backend (Google Sheets)
- Spec: [`docs/13-sheets-schema.md`](./docs/13-sheets-schema.md) (tabs, value
  formats, limits). **"Smashers App DB" is the single source of truth**: the
  app's tabs plus the arena's accounting books (journals, chart of accounts,
  stock log, live ledger/trial-balance pivots, statements — copied from the old
  workbook 2026-12-02 by `scripts/copy-accounts.mts`, verified cell-identical).
  App code must **never write the accounting tabs**; the old workbook is an
  archive after cut-over. Never run `copy-accounts --replace` after cut-over
  (it would discard entries made in the App DB).
- **Built (2026-12-02).** Code map: `src/server/` — `codec.ts` (row⇄entity,
  forgiving parsers), `store.ts` (`TableStore`: Sheets impl + in-memory for
  tests), `service.ts` (**all business rules + authz**, unit-tested),
  `crypto.ts` (scrypt hashes, HMAC cookie tokens), `http.ts` (env, caller from
  cookies, errors; `server-only`). Routes in `src/app/api/**` are thin wrappers.
  Browser side: `lib/data/restAdapter.ts`; `lib/data/index.ts` picks it when
  `NEXT_PUBLIC_DATA_BACKEND=sheets` (build-time), else `localAdapter` (demo).
- Shape: browser `restAdapter` (behind `lib/data`) → Next.js API routes
  (`src/app/api/**`, run on Netlify) → Sheets API as a **service account**
  (`smashers-sheets@smashers-arena.iam.gserviceaccount.com`, GCP project
  `smashers-arena`). The service account has no IAM roles; it reaches only
  sheets shared with it as Editor.
- Env: `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`,
  `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, `SESSION_SECRET`, `STAFF_PASSCODE`
  (secrets — `.env.local` (gitignored) and Netlify env; never commit/print them,
  never `NEXT_PUBLIC_`), plus `NEXT_PUBLIC_DATA_BACKEND=sheets` to switch the
  browser to the API. Netlify sets the Google/secret vars for the **production
  context only**, so Deploy Previews run in demo mode and never touch real data.
  Unset → local dev works with zero setup (demo data in the browser).
- Two sheets: **production** "Smashers App DB" (id only in Netlify) and
  **"Smashers App DB (dev)"** for local work/tests — `.env.local` points at dev.
  Never run tests or scripts against production.
- Privacy: list endpoints redact other people's bookings/registrations for
  non-staff (availability fields only); `/api/users` is staff-only and never
  returns credentials.
- Customer matching + time rules: see "Customer identity & matching" and "Time"
  in `docs/13-sheets-schema.md` (exact-name linking of imported customers;
  everything in Asia/Karachi time).
- Server-side rules: re-check slot availability before appending a booking;
  passwords stored hashed; session = signed httpOnly cookie; staff passcode in
  env, never in the sheet or client bundle.
- Customer import from the accounting workbook (read-only, Viewer access):
  `scripts/import-customers.mts` — dry run by default, idempotent; see the
  schema doc. Production was seeded with 881 customers on 2026-12-02.
- Local env: `npm run setup:dev` (`scripts/dev-setup.sh`) creates a personal
  key for the service account with the developer's own gcloud login and writes
  `.env.local` for the dev sheet. Keys accumulate (GCP limit: 10 per service
  account) — list/delete stale ones with
  `gcloud --configuration=smashers iam service-accounts keys list --iam-account smashers-sheets@smashers-arena.iam.gserviceaccount.com`.
- A brand-new sheet (e.g. a personal sandbox): share it with the service
  account (Editor), set its id in `.env.local`, run
  `node --env-file=.env.local scripts/init-sheet.mts` (`--force` overwrites).
- gcloud: always `gcloud --configuration=smashers` for this project (a
  dedicated config, so people's other gcloud accounts — e.g. a work account on
  the owner's machine — are never used for Smashers resources).
- Access model: GCP project members (owner + teammates with Editor / Project
  IAM Admin / Service Account Key Admin; Owner itself needs a Console invite);
  sheets are shared per person; Netlify free plan = 1 seat (owner), others are
  Reviewers; production env vars are visible only to the Netlify owner.

## Read these before doing anything substantial
Authoritative docs live in **[`docs/`](./docs/README.md)**. Most-used:
- [`docs/03-data-model.md`](./docs/03-data-model.md) — entities, config schema,
  **pricing & occupancy engine**. The domain core. Read first for any logic work.
- [`docs/02-architecture.md`](./docs/02-architecture.md) — design runtime vs the
  target Next.js architecture and the **data-access seam**.
- [`docs/07-feature-map.md`](./docs/07-feature-map.md) — how the two surfaces are
  linked through shared state (check ripple effects here).
- [`docs/06-user-roles.md`](./docs/06-user-roles.md) — Guest/Customer/Staff
  permissions (the authz spec).
- [`docs/10-port-plan.md`](./docs/10-port-plan.md) — phased build sequence.
- [`docs/STATUS.md`](./docs/STATUS.md) — **current status + resume checklist** (read first when resuming).
- [`docs/11-observations.md`](./docs/11-observations.md) — known quirks/conflicts;
  check before "fixing" something that looks odd.

## Source of truth
- **Behavior** is defined by the design in [`design-reference/`](./design-reference/)
  (`Smashers.dc.html`, `Smashers Staff.dc.html`, `smashers-data.js`). When porting,
  match this behavior. **`support.js` is the design runtime — reference only, never
  build on it.**
- The brand logo is `public/assets/smashers-logo.webp`.

## Working agreements
- **Keep the data-access seam strict.** UI must never import `localStorage` or
  `fetch` directly — go through `lib/data` (see architecture doc). This is what
  lets the future backend attach as an adapter swap.
- **Port the domain helpers as pure, unit-tested TS** (`lib/pricing`, `lib/time`,
  `lib/occupancy`, `lib/config`, `lib/format`) before building UI on top.
- **Don't re-introduce the design's known issues** — real current date (not the
  hard-coded 2026-06-27), link event registrations by **id** not title, no
  client-side plaintext credentials. Full list in `docs/11-observations.md`.
- **Match the design system** ([`docs/08-design-system.md`](./docs/08-design-system.md)):
  customer = dark theme, staff = light theme, shared orange `#ff5e1a` brand accent,
  fonts Anton / Space Grotesk / Space Mono.
- **Two route groups**: `(customer)` (dark marketing + booking) and `staff`
  (light dashboard). Component inventory in
  [`docs/09-components.md`](./docs/09-components.md).

## Visual verification (mandatory after any UI/design change)
Passing `test` + `typecheck` + `build` does **not** prove a screen looks right —
they miss broken styling, undefined CSS vars, distorted images, and hydration
mismatches. So after **any** change that affects rendered output:
1. **Capture and actually look at screenshots** — both **desktop** and **mobile**.
   Don't just confirm HTTP 200; open the images and evaluate layout, color,
   spacing, and fidelity to [`design-reference/`](./design-reference/).
2. **Desktop**: `1440×900` (also sanity-check a narrow `≤820` for the nav
   collapse). **Mobile**: emulate these real devices (logical CSS px):

   | Device | Viewport | DPR |
   |---|---|---|
   | iPhone 16 | `393×852` | 3 |
   | iPhone 17 Pro Max | `440×956` | 3 |
   | Samsung Galaxy S25 | `360×800` | 3 |
   | Samsung Galaxy S25 Ultra | `412×883` | 3.5 |

3. **Tooling**: Playwright + system Chrome is available —
   `npx playwright screenshot --channel=chrome --viewport-size=W,H --full-page
   --wait-for-timeout=1200 http://localhost:3000/ out.png` (or `--device="iPhone
   15 Pro"` for registry presets). Also scan the dev-server log for `[browser]`
   **hydration / console warnings** — a clean console is part of "done".
4. **Drive interaction scenarios, not just static shots.** For anything
   stateful (the booking grid, steppers, modals, multi-select), script real
   click flows and assert the visible result — e.g. pick cells → multi-select
   tables → change duration → watch the live total → confirm → toast. Use
   `playwright-core` (devDep) + system Chrome (`channel: "chrome"`); key
   controls carry `data-testid`s (`day-*`, `thead-*`, `cell-<table>-<slot>`,
   `confirm-booking`, `summary-total`). **Add a settle delay (~300ms) after each
   click before screenshotting** — CSS transitions (~150ms) lag instant DOM
   state, or you'll misread a half-finished frame as a bug.
5. **Delegate to a sub-agent** (Task tool) to capture + evaluate + report back a
   short text findings list. Screenshots cost a lot of context tokens; keep them
   out of the main thread and only surface the conclusions here. (You can script
   the interactions yourself and have the sub-agent only *read* the resulting
   shots — that keeps precise control of the flow while sparing your context.)

## Domain quick-reference
- Times = **day-minutes from midnight** (1020 = 17:00); booking grid is 30-min
  slots from `config.openFrom` to `config.openTo` (can exceed 24, e.g. 25 = 1 AM).
- Weekdays: `0=Sun..6=Sat`. Currency: PKR (`Rs 7,500` / `Rs 7.5k`).
- Identity = **phone number**. Booking status: `confirmed | cancelled | no-show`.
- A table slot is unavailable if an event holds it, a maintenance block covers it,
  or a confirmed booking overlaps it.

## When unsure
Prefer asking over guessing on product decisions (the open questions in
`docs/10-port-plan.md` and `docs/11-observations.md`). Keep docs in sync when you
change behavior or make a decision an agent would otherwise re-litigate.
