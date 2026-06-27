# Architecture

## Part A — how the design is built (the source we're porting)

The imported design ([`design-reference/`](../design-reference/)) is built with
**Claude Design's `dc` runtime** (`support.js`), a small React-rendering engine.
Each screen is one `.dc.html` file containing:

- A `<helmet>` with fonts and global CSS.
- An HTML **template** using `{{ binding }}` interpolation, `<sc-if>` for
  conditionals, and `<sc-for>` for lists.
- A `<script data-dc-script>` defining one `class Component extends DCLogic`
  with React-style `state`, lifecycle methods, event handlers, and a
  `renderVals()` method that returns the flat object of bindings the template
  consumes.

State lives in `this.state`; persistence is `localStorage`; shared domain logic
is the global `window.SmashersData` (loaded from `smashers-data.js`). There is
**no router, no components, no backend** — each surface is a single monolithic
component. This is a *prototype runtime*, not a production framework.

> **Do not build on `support.js`.** It is preserved only as a faithful record of
> behavior. The port re-implements the same behavior in real React/Next.js.

### Design file map

| File | Role |
|---|---|
| `Smashers.dc.html` | Customer single-page app (template + `Component` logic) |
| `Smashers Staff.dc.html` | Staff portal single-page app (template + `Component` logic) |
| `smashers-data.js` | Shared data + pricing/occupancy helpers (`window.SmashersData`) |
| `support.js` | `dc` runtime (do not port; reference only) |
| `public/assets/smashers-logo.webp` | The one real runtime asset (logo) |

## Part B — target architecture for the port (frontend only)

The goal: a **Next.js (App Router) + React + TypeScript** frontend that
reproduces both surfaces as proper components, with a **data-access seam** so the
not-yet-designed backend can attach later without touching UI code.

### Guiding principles

1. **Two surfaces, one design system.** Customer (dark, marketing) and Staff
   (light, dashboard) share tokens, primitives, and — critically — the domain
   layer, but have separate route groups and layouts.
2. **Domain logic is framework-agnostic.** Port `smashers-data.js` into pure,
   unit-tested TypeScript modules (`lib/pricing`, `lib/time`, `lib/occupancy`,
   `lib/config`). No React, no fetch — just functions over types.
3. **One data-access seam.** All reads/writes go through a `lib/data` repository
   interface (`getConfig`, `saveConfig`, `listBookings`, `createBooking`, …).
   Phase 1 backs it with a `localStorage`/in-memory adapter (so the frontend
   runs standalone); Phase 2 swaps in a REST adapter. **UI never imports
   `localStorage` or `fetch` directly.**
4. **Server Components where they help, Client Components for interactivity.**
   The booking grid, modals, and staff editors are inherently interactive
   (Client Components). Marketing shell can be Server Components.
5. **Types first.** The entities in [03-data-model.md](./03-data-model.md) become
   `types/` definitions shared by every layer.

### Proposed structure

```
app/
  (customer)/                 # dark marketing + booking site
    layout.tsx                # customer shell (nav, footer, fonts)
    page.tsx                  # hero, rates, booking, events, visit
  staff/
    layout.tsx                # light dashboard shell (sidebar) + auth gate
    page.tsx | dashboard/     # dashboard
    bookings/ events/ customers/ rates/ tables/ settings/
  layout.tsx                  # root: fonts, global tokens

components/
  ui/                         # design-system primitives (Button, Modal, Field, Badge, Stepper, Toast)
  customer/                   # Hero, RatesCards, BookingGrid, BookingSummary, EventCard, AuthModal, AccountModal
  staff/                      # Sidebar, StatCard, BookingsTable, BookingComposer, EventEditor, PriceRuleRow, ...

lib/
  data/                       # repository interface + adapters (local, rest)
  pricing.ts time.ts occupancy.ts config.ts   # ported domain logic
  format.ts                   # money / labels

types/                        # Config, Event, Booking, User, Registration, Session

styles/ or tailwind.config    # design tokens
```

See [09-components.md](./09-components.md) for the component inventory and
[10-port-plan.md](./10-port-plan.md) for sequencing.

### The data-access seam (why it matters)

```
UI components ──▶ lib/data (interface) ──▶ adapter
                                            ├─ localAdapter   (Phase 1: localStorage, seeded)
                                            └─ restAdapter    (Phase 2: fetch -> backend)
```

Because the design already centralizes persistence in a handful of keys and pure
helpers, this seam is natural: the repository methods map almost 1:1 onto the
current `read`/`write`/`saveConfig`/`saveBookings`/`saveUsers` calls. Keeping the
seam strict means the eventual backend work is an **adapter swap**, not a rewrite.

### State management

- **Domain/data state** (config, bookings, users, regs): fetched through
  `lib/data`; cache + revalidate with React Query (or Next server actions later).
  Reproduce the design's "staff edits → customer updates" with query
  invalidation now, websockets/polling later.
- **UI state** (selected slots, modal open, form drafts): local component state /
  small context. Mirrors the design's `this.state` per surface.
