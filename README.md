# Smashers Arena

Web product for **Smashers** — a table-tennis arena in Wapda Town, Lahore. Two
surfaces, one shared data layer:

- **Customer site** — marketing, a real-time table **booking grid** with live
  pricing, event registration, and a player account area.
- **Staff portal** — dashboard, full booking management + walk-in entry, events,
  customers, flexible pricing, table/maintenance control, and a settings/CMS for
  all customer-facing content.

> **Status:** this repo currently holds the **imported design** and its
> documentation. The production app (a **Next.js frontend**, backend TBD) has not
> been built yet — see the [port plan](./docs/10-port-plan.md). Work here should
> follow the docs below.

## Repository layout

```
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
