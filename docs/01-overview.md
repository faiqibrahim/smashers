# Smashers Arena — Product Overview

> **Smashers** is a table-tennis arena in Wapda Town, Lahore. The product is a
> two-surface web application: a **public customer site** for discovering the
> arena and booking tables, and a **staff portal** for running day-to-day
> operations. The two surfaces are bound together by a single shared data layer.

This repository currently contains the **imported design** (see
[`design-reference/`](../design-reference/)) and the documentation needed to
port it into a production Next.js frontend. The backend is **not yet designed** —
all docs describe the domain and the design as-is, and propose a frontend
architecture with a clean seam where a REST API will later attach. See
[10-port-plan.md](./10-port-plan.md).

## The two surfaces

| Surface | Audience | Entry (design) | Purpose |
|---|---|---|---|
| **Customer site** | Public / players | `Smashers.dc.html` | Marketing, live table booking, event registration, "my bookings" account area |
| **Staff portal** | Arena staff | `Smashers Staff.dc.html` | Dashboard, booking management, walk-in entry, events, customers, pricing, tables/maintenance, site content settings |

Both are **single-page apps** in the design. The customer footer links to the
staff portal (`Staff` link); there is no link the other way.

## What makes them one product

Everything a staff member changes in the portal is **immediately reflected on
the customer site**, because both read and write the same browser
`localStorage` keys (in the design) — the same config object, the same bookings
list, the same users list. This shared-state model is the heart of the product
and the thing the port must preserve (with a real API replacing `localStorage`).

```
        ┌─────────────────────┐         ┌─────────────────────┐
        │   Customer site     │         │    Staff portal     │
        │  (book, register)   │         │  (manage, configure)│
        └──────────┬──────────┘         └──────────┬──────────┘
                   │      writes/reads   reads/writes│
                   ▼                                 ▼
            ┌──────────────────────────────────────────────┐
            │   Shared data layer  (smashers-data.js)       │
            │   config · bookings · users · registrations   │
            └──────────────────────────────────────────────┘
```

## Core capabilities at a glance

- **Live booking grid** — pick a day, start time, duration, and one or more of
  the arena's tables; price is computed from a flexible pricing-rules engine.
- **Flexible pricing** — a default hourly rate plus any number of time/table/day
  -scoped price windows (e.g. "Peak evenings"), monthly membership, and coaching.
- **Events** — tournaments, leagues and social nights with optional table holds,
  weekly recurrence or a fixed date, capacity limits, and public vs invite-only.
- **Accounts** — players register (phone + password), see upcoming/past bookings
  and event registrations, and can cancel upcoming bookings.
- **Staff operations** — walk-in bookings, full booking lifecycle
  (confirm/cancel/no-show/restore), customer records, maintenance blocks, and
  editing all customer-facing site content.

## Demo credentials (from the design seed data)

- **Customer:** phone `03001234567`, password `smash`
- **Staff passcode:** `smash123` (stored as `config.staffPass`, editable in
  Settings)

## Where to go next

- [02-architecture.md](./02-architecture.md) — how the design is built and how the port should be structured
- [03-data-model.md](./03-data-model.md) — entities, the config schema, and the pricing engine
- [04-customer-app.md](./04-customer-app.md) — customer site features and flows
- [05-staff-portal.md](./05-staff-portal.md) — staff portal features and flows
- [06-user-roles.md](./06-user-roles.md) — roles and permissions
- [07-feature-map.md](./07-feature-map.md) — feature catalog and how the surfaces link
- [08-design-system.md](./08-design-system.md) — colors, type, tokens, UI patterns
- [09-components.md](./09-components.md) — proposed React component breakdown
- [10-port-plan.md](./10-port-plan.md) — the migration plan to Next.js
- [11-observations.md](./11-observations.md) — quirks, dead code, and conflicts found in the design
