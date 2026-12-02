# Smashers Arena

Web product for **Smashers** — a table-tennis arena in Wapda Town, Lahore. Two
surfaces, one shared data layer:

- **Customer site** — marketing, a real-time table **booking grid** with live
  pricing, event registration, and a player account area.
- **Staff portal** — dashboard, full booking management + walk-in entry, events,
  customers, flexible pricing, table/maintenance control, and a settings/CMS for
  all customer-facing content.

> **Status:** the **Next.js frontend is being ported** from the imported design.
> Done so far: project scaffold (Next 16 + React 19 + TypeScript + Tailwind v4 +
> React Query) and the pure, unit-tested **domain layer** (`src/lib`, `src/types`).
> The customer/staff UIs are next — see the [port plan](./docs/10-port-plan.md).
> Backend is still out of scope.

## Tech stack
Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind v4 ·
TanStack React Query · Vitest. **Node ≥ 20** (`nvm use` picks up `.nvmrc` → 22).

## Running

```bash
nvm use             # Node 22 from .nvmrc
npm install
npm run dev         # http://localhost:3000  (/ = customer, /staff = portal)
npm test            # domain unit tests (Vitest)
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm run build       # production build
```

## Repository layout

```
src/
  app/
    (customer)/     ← dark-theme customer site (route group → /)
    staff/          ← light-theme staff portal (route group → /staff)
    layout.tsx      ← root: fonts + React Query provider
    globals.css     ← Tailwind v4 + design tokens (brand + per-theme palettes)
  lib/              ← pure domain layer (time, pricing, occupancy, config, format)
    __tests__/      ← Vitest unit tests (reproduce the design's results)
  types/            ← shared entity types (Config, Booking, Event, …)
docs/               ← read this first (architecture, data model, features, plan)
design-reference/   ← the original imported design (read-only source of truth)
  Smashers.dc.html         customer single-page app
  Smashers Staff.dc.html   staff portal single-page app
  smashers-data.js         shared data + pricing/occupancy engine
  support.js               the `dc` design runtime (reference only; do not build on)
public/assets/      ← brand logo (smashers-logo.webp)
```

## Documentation

Full docs in **[`docs/`](./docs/README.md)**. Highlights:

- [Overview](./docs/01-overview.md) — the product and how the surfaces connect
- [Architecture](./docs/02-architecture.md) — design runtime + target Next.js structure
- **[Data model & engine](./docs/03-data-model.md)** — entities, config schema, pricing/occupancy (the core)
- [Customer site](./docs/04-customer-app.md) · [Staff portal](./docs/05-staff-portal.md)
- [User roles](./docs/06-user-roles.md) · [Feature map](./docs/07-feature-map.md)
- [Design system](./docs/08-design-system.md) · [Components](./docs/09-components.md)
- [Port plan](./docs/10-port-plan.md) · [Observations & conflicts](./docs/11-observations.md)

## Demo credentials (from design seed data)
- **Customer:** phone `03001234567` / password `smash`
- **Staff passcode:** `smash123`

## Key conventions
- Times are **day-minutes from midnight**; weekdays `0=Sun..6=Sat`.
- Currency: Pakistani Rupees (`Rs 7,500` / `Rs 7.5k`).
- Identity = **phone number** (no email in the current model).
- The design hard-codes "today" to 2026-06-27 for deterministic screenshots — the
  port must use the real date ([details](./docs/11-observations.md)).

## Viewing the original design
The `.dc.html` files render with Claude Design's `dc` runtime (`support.js`) and
expect to run in that environment; they're kept as the authoritative record of
behavior. Don't extend them — re-implement in the Next.js app per the docs.
