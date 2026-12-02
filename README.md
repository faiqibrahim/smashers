# Smashers Arena

Web product for **Smashers**, a table-tennis arena in Wapda Town, Lahore. Two
surfaces, one shared data layer:

- **Customer site**: marketing pages, a real-time table **booking grid** with live
  pricing, event registration, and a player account area.
- **Staff portal**: dashboard, booking management and walk-ins, events,
  customers, pricing, tables/maintenance, and site content.

**Live:** https://smashers-arena.netlify.app (customer site at `/`, staff portal at `/staff`)

> **Status (2026-12-02)**
> - **Customer site:** live, with real bookings, accounts and event registration.
- **WhatsApp booking flow** (login by WhatsApp code, 10-minute hold, bank-transfer
  screenshot, staff Confirm/Deny on WhatsApp): built and testable locally in
  simulated mode. It goes live once the Meta setup in
  [docs/14](./docs/14-whatsapp-booking.md) is done.
> - **Backend:** Google Sheets, via Next.js API routes. The **"Smashers App DB"**
>   spreadsheet is the single source of truth for app data *and* the accounting
>   books.
> - **Staff portal:** still a placeholder (next phase). The staff API endpoints
>   already exist.
>
> See the [port plan](./docs/10-port-plan.md) for what's next.

## Tech stack
- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind v4,
  TanStack React Query.
- **Backend:** Next.js API routes on Netlify, using Google Sheets as the database
  through a service account.
- **Tests:** Vitest.
- **Node:** 22 (`.nvmrc`). Next 16 needs Node ≥ 20.

---

## Getting access (new team member)

Ask the project owner for each of these:

| Access | What for | How it's granted |
|---|---|---|
| **GitHub**: `faiqibrahim/smashers`, write | Code, PRs | Repo → Settings → Collaborators (accept the email invite) |
| **Google Cloud**: project `smashers-arena` | Creating your own service-account key for local dev | IAM → Grant access. Editor + Project IAM Admin + Service Account Key Admin is enough; Owner can only be granted by Console invite |
| **Google Sheets**: "Smashers App DB (dev)" | Local development data | Shared as Editor |
| **Google Sheets**: "Smashers App DB" (production) | Real bookings, customers and the accounting books | Shared as Editor, only for people who manage live data |
| **Netlify**: team `faiqibrahim`, site `smashers-arena` | Viewing deploys and previews | Free plan = 1 full seat; others join as **Reviewer** |

## Local setup

You need Node (via nvm), the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install)
and access to the GCP project and dev sheet (see above).

```bash
git clone git@github.com:faiqibrahim/smashers.git && cd smashers
nvm use                                   # Node 22 from .nvmrc (NOT `nvm use default`)
npm ci
gcloud auth login --configuration=smashers   # once; opens a browser. Uses a separate
                                             # gcloud config so your other setups are untouched
npm run setup:dev                         # creates your personal service-account key,
                                          # writes .env.local (dev sheet) and checks access
npm run dev                               # http://localhost:3000
```

**No Google access?** Skip `gcloud` and `setup:dev`; plain `npm run dev` runs
on **in-browser demo data**. Demo login: WhatsApp number `03001234567`, and the
code is shown on screen. Uploaded payments auto-approve after about 20 s. Staff
passcode `smash123` only works in demo mode.

### Everyday commands
```bash
npm run dev          # dev server (backend = dev sheet if .env.local exists, else demo data)
npm test             # unit tests (domain + server rules)
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
npm run build        # production build
npm run check:sheet  # can my .env.local reach its sheet?
```

### Environment variables (`.env.local`, gitignored; see `.env.example`)
| Var | Meaning |
|---|---|
| `GOOGLE_SHEETS_ID` | Which spreadsheet. **Local = the dev sheet.** Never point local work at production. |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | The app's Google identity, `smashers-sheets@smashers-arena.iam.gserviceaccount.com` |
| `SESSION_SECRET` | Signs login cookies |
| `STAFF_PASSCODE` | Staff portal passcode (dev: `dev-staff-pass`) |
| `NEXT_PUBLIC_DATA_BACKEND` | `sheets` = use the API; unset = demo data in the browser |
| `WHATSAPP_*`, `CRON_SECRET` | WhatsApp booking flow ([docs/14](./docs/14-whatsapp-booking.md)). Locally `DEV_OUTBOX=1` **simulates** WhatsApp: login codes appear on screen, messages go to `/api/dev/outbox`, and `POST /api/dev/outbox/tap {"payload":"confirm:<bookingId>"}` plays a staff tap |

Production values live only in **Netlify → Site configuration → Environment
variables** (production context). **Staging**
(https://staging--smashers-arena.netlify.app, built from the `staging` branch) has
its own values: the dev sheet and real WhatsApp, for testing with real phones.
PR Deploy Previews get none of these, so they run on demo data and can never
touch real data.

## Workflow: how changes ship
1. **Branch → PR.** `main` is protected: no direct pushes, every change goes
   through a PR (no approval needed).
2. **CI** (GitHub Actions) runs lint, typecheck, tests and build on the PR, and
   Netlify builds a **Deploy Preview** link.
3. **Merge**, and Netlify deploys `main` to production automatically.
4. After a backend change, check https://smashers-arena.netlify.app/api/health.
   It should return `{"backend":"sheets","ok":true}`.

UI changes also need a visual check on desktop and mobile; see `CLAUDE.md`
"Visual verification".

## The database (Google Sheets)

Two spreadsheets, same layout:
- **Smashers App DB**: **production** and the single source of truth.
- **Smashers App DB (dev)**: for local development and tests.

| Tabs | Who writes them |
|---|---|
| Bookings · Customers · Registrations | The app (staff may fix rows by hand) |
| Events · Rates · Maintenance · Settings | Staff, by hand for now (the site updates within ~30 s) |
| General Entries (journals) · Chart of Accounts · Stock Log | The accountant |
| Ledger · Trial Balance (live pivots) · Monthly · Income Statement · Balance Sheet | Computed from the journals |

The full schema, value formats, customer-matching rules and limits are in
**[docs/13-sheets-schema.md](./docs/13-sheets-schema.md)**.

Maintenance scripts (run with `node --env-file=.env.local …`; they target the dev sheet
unless you prefix `GOOGLE_SHEETS_ID=<prod id>`, which is in the production sheet's URL):
- `scripts/init-sheet.mts`: create the app tabs in an empty sheet, or `--format-only`
  for schema migrations
- `scripts/import-customers.mts`: import customers from the old accounting workbook
  (dry run by default)
- `scripts/copy-accounts.mts`: copy the accounting books in (already done; see
  the schema doc before re-running)

## Repository layout
```
src/
  app/
    (customer)/        dark-theme customer site (→ /)
    staff/             staff portal (→ /staff), placeholder for now
    api/               backend API routes (thin wrappers over src/server)
  server/              backend: business rules + authz (service.ts), Sheets store,
                       row codecs, password/cookie crypto. Unit-tested.
  lib/
    data/              data-access seam: restAdapter (API) | localAdapter (demo)
    hooks/             React Query hooks over the repository
    …                  pure domain helpers (pricing, occupancy, time, date, grid…)
  components/          ui/ primitives · customer/ site sections, booking, modals
  types/               shared entity types
scripts/               dev setup, sheet init, imports (see above)
docs/                  product + engineering docs (start at docs/README.md)
design-reference/      the original design: source of truth for behaviour (read-only)
```

## Documentation
Full docs in **[`docs/`](./docs/README.md)**:
- **Product:** [Overview](./docs/01-overview.md), [Customer site](./docs/04-customer-app.md),
  [Staff portal](./docs/05-staff-portal.md), [User roles](./docs/06-user-roles.md),
  [Feature map](./docs/07-feature-map.md)
- **Engineering:** [Architecture](./docs/02-architecture.md),
  **[Data model & engine](./docs/03-data-model.md)**,
  **[Sheets schema](./docs/13-sheets-schema.md)**, [Deploy](./docs/12-deploy.md)
- **Design:** [Design system](./docs/08-design-system.md), [Components](./docs/09-components.md)
- **Planning:** [Port plan](./docs/10-port-plan.md),
  [Observations & conflicts](./docs/11-observations.md)

AI agents: read **[CLAUDE.md](./CLAUDE.md)** first.

## Key conventions
- Times are **day-minutes from midnight**; weekdays `0=Sun..6=Sat`.
- "Today" and "now" are **Lahore time** (Asia/Karachi) everywhere, never the device's timezone.
- Currency: Pakistani Rupees (`Rs 7,500` / `Rs 7.5k`).
- Identity = **phone number**. Customers imported from the books match by exact name
  until they sign up.
