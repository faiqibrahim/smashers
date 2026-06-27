# Feature Map — Catalog & Linkage

A consolidated index of every feature and, crucially, **how the customer site
and staff portal are linked** through shared data. Use this to reason about ripple
effects ("if staff change X, what does the customer see?").

## Feature catalog

| # | Feature | Customer | Staff | Backed by |
|---|---|:--:|:--:|---|
| F1 | Marketing site content (hero, footer, hours, contact, social) | reads | **edits** (Settings) | `config.*` |
| F2 | Live booking grid | ✅ build & book | ✅ via composer | `bookings`, `config` |
| F3 | Pricing (default rate, windows, membership, coaching) | reads (rates cards + live total) | **edits** (Rates) | `config.pricing` |
| F4 | Table inventory | reads (grid columns) | **edits** count (Tables) | `config.tables` |
| F5 | Maintenance blocks | reads (blocked cells) | **edits** (Tables) | `config.maintenance` |
| F6 | Events (catalog + holds) | reads/register | **CRUD** (Events) | `config.events` |
| F7 | Event registrations | **creates** | reads (capacity counts) | `regs` |
| F8 | Bookings lifecycle | create + cancel own | full CRUD + status | `bookings` |
| F9 | Accounts / identity | register, login, profile | create walk-ins, edit | `users`, `session` |
| F10 | Staff access | — | passcode gate | `config.staffPass`, `staff_auth` |
| F11 | Dashboard analytics | — | revenue/players/tables | derived from `bookings`+`config` |

## Linkage map (shared state is the contract)

```
 config.heroEyebrow/heroSub/footerBlurb/hours/contact/social
     Staff ▸ Settings ───────────────▶ Customer ▸ Hero & Footer            (F1)

 config.pricing.{defaultRate,rules,membership,coaching}
     Staff ▸ Rates ──────────────────▶ Customer ▸ Rates cards
                                     └▶ Customer ▸ Booking total (computeTotal)  (F3)

 config.tables
     Staff ▸ Tables ─────────────────▶ Customer & Staff ▸ booking grid columns   (F4)

 config.maintenance[]
     Staff ▸ Tables ─────────────────▶ both grids ▸ blocked cells                (F5)

 config.events[]  (tables/startMin/endMin/days/dateISO = the HOLD)
     Staff ▸ Events ─────────────────▶ Customer ▸ Events cards + "events today"
                                     └▶ both grids ▸ event-held cells            (F6)

 regs[]
     Customer ▸ Register ────────────▶ Staff ▸ Events ▸ "N / M joined"           (F7)

 bookings[]
     Customer ▸ Book / Cancel ──────▶ Staff ▸ Bookings, Dashboard, Customers
     Staff ▸ Composer / status ─────▶ Customer ▸ My bookings, grid availability  (F8)

 users[]
     Customer ▸ Register ───────────▶ Staff ▸ Customers (tag: Member)
     Staff ▸ Walk-in / Edit ────────▶ Customer ▸ login identity (tag: Walk-in)   (F9)
```

### Key cross-surface invariants the port must keep
1. **A staff config change is visible on the customer site without a manual
   refresh.** (Design: `storage` event. Port: query invalidation / realtime.)
2. **Booking availability is computed from the same three sources** (bookings,
   event holds, maintenance) on both surfaces — share one `occupancy` helper.
3. **Pricing shown to customers and charged at booking is the same engine** staff
   configure — share `rateAt`/`computeTotal`.
4. **Identity is the phone number** across users, bookings, and registrations.
5. **Event registrations link by event _title_**, not id (design quirk — see
   [11-observations.md](./11-observations.md)); renaming an event orphans its
   registrations. The port should switch this to event **id**.

## Feature → doc index
- F1, F3–F7, F10–F11 detail → [05-staff-portal.md](./05-staff-portal.md)
- F2, F6–F9 customer detail → [04-customer-app.md](./04-customer-app.md)
- Entities & engine → [03-data-model.md](./03-data-model.md)
- Permissions → [06-user-roles.md](./06-user-roles.md)
