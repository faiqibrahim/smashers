# Smashers Arena — Documentation

Documentation for the Smashers Arena web product: a public **customer site** and
a **staff portal** for a table-tennis arena in Lahore, bound by one shared data
layer. These docs describe the **imported design** (in
[`../design-reference/`](../design-reference/)) and the plan to port it into a
production **Next.js frontend** (backend not yet designed).

Read in order, or jump to what you need:

| Doc | What's in it |
|---|---|
| [01-overview.md](./01-overview.md) | Product overview, the two surfaces, how they connect, demo creds |
| [02-architecture.md](./02-architecture.md) | How the design is built (`dc` runtime) + target Next.js architecture |
| [03-data-model.md](./03-data-model.md) | **Entities, config schema, pricing & occupancy engine** (start here for logic) |
| [04-customer-app.md](./04-customer-app.md) | Customer site sections, features, flows, state |
| [05-staff-portal.md](./05-staff-portal.md) | Staff portal of the original design — **historical**: dropped 2026-12-03, staff work in the sheet |
| [06-user-roles.md](./06-user-roles.md) | Roles (Guest/Customer/Staff) + permission matrix |
| [07-feature-map.md](./07-feature-map.md) | Feature catalog + **cross-surface linkage map** |
| [08-design-system.md](./08-design-system.md) | Colors, typography, tokens, UI patterns |
| [09-components.md](./09-components.md) | Proposed React component inventory |
| [10-port-plan.md](./10-port-plan.md) | Phased migration plan to Next.js |
| [11-observations.md](./11-observations.md) | Quirks, dead code, and conflicts to decide on |
| [12-deploy.md](./12-deploy.md) | Netlify hosting: connect, custom domain, env vars |
| [13-sheets-schema.md](./13-sheets-schema.md) | Google Sheets backend: access, tabs, value formats, init script |
| [14-whatsapp-booking.md](./14-whatsapp-booking.md) | WhatsApp login + booking payment approval, Meta setup ([templates](./whatsapp-templates.md)) |
| [STATUS.md](./STATUS.md) | **Current status + resume checklist** |

## Reference material
- [`../design-reference/`](../design-reference/) — the original imported design
  (`Smashers.dc.html`, `Smashers Staff.dc.html`, `smashers-data.js`, `support.js`
  runtime). **Read-only source of truth** for behavior; not built upon.
- [`../public/assets/smashers-logo.webp`](../public/assets/) — the brand logo.

## Conventions
- Times are **day-minutes from midnight**; weekdays are `0=Sun..6=Sat`.
- Currency is Pakistani Rupees, formatted `Rs 7,500` / `Rs 7.5k`.
- Identity is the **phone number** (no email in the current model).
