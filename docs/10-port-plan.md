# Port Plan — Design → Next.js (frontend only)

Sequenced plan to turn the imported design into a production frontend. **Backend
is out of scope** for now; every step keeps the data-access seam
([02-architecture.md](./02-architecture.md)) clean so a REST API attaches later
as an adapter swap. Nothing here is built yet — this is the roadmap.

## Phase 0 — Scaffold
- Init Next.js (App Router) + TypeScript + the styling choice (Tailwind
  recommended, tokens from [08-design-system.md](./08-design-system.md)).
- Add fonts (Anton, Space Grotesk, Space Mono).
- Drop the logo (`public/assets/smashers-logo.webp`) in place.
- Set up route groups: `(customer)` and `staff`.

## Phase 1 — Domain layer (no UI)
Port `smashers-data.js` into pure, **unit-tested** TS:
- `types/` — Config, Event, Booking, User, Registration, Session.
- `lib/time.ts` — day-minute helpers, slot math, labels (`hourLabel`, `minLabel`).
- `lib/pricing.ts` — `rateAt`, `computeTotal`.
- `lib/occupancy.ts` — `eventOn` + one `isTableAvailable(...)` unifying the
  customer/staff occupancy checks.
- `lib/config.ts` — `DEFAULT_CONFIG`, deep-merge `loadConfig`.
- `lib/format.ts` — `money`, `moneyShort`.
- ✅ *Gate:* tests reproduce the design's pricing/occupancy results exactly.

## Phase 2 — Data-access seam
- `lib/data` repository interface (config/bookings/users/regs CRUD + auth).
- `localAdapter` backed by `localStorage` + the **seed data**
  ([03-data-model.md](./03-data-model.md)) so the app runs with no backend.
- React Query hooks ([09-components.md](./09-components.md)) over the repository.
- ✅ *Gate:* swapping adapters requires zero UI changes.

## Phase 3 — Design system primitives
Build `components/ui/` and wire tokens/themes (dark for customer, light for
staff). Storybook or a `/kitchen-sink` route to verify each primitive.

## Phase 4 — Customer site
Build sections in order: shell → Hero/Marquee/Rates → **Booking** (grid +
summary, the hardest) → Events → Footer → the three modals. Wire to hooks.
- ✅ *Gate:* a guest and a logged-in user can complete the full booking + event
  registration flows; "my bookings" cancel works.

## Phase 5 — Staff portal
Passcode gate → shell/sidebar → Dashboard → Bookings (+ composer) → Events
(+ editor) → Customers → Rates → Tables → Settings.
- ✅ *Gate:* a staff edit (price/event/maintenance/content) is reflected on the
  customer site (via query invalidation).

## Phase 6 — Real "today" & polish
- Replace the hard-coded dates ([11-observations.md](./11-observations.md)) with
  the real current date.
- Responsive passes per the breakpoints in the surface docs.
- Animations/motion from [08-design-system.md](./08-design-system.md).
- Accessibility: keyboard nav for the grid, focus traps in modals, labels.

## Phase 7 — Backend handoff (later)
When the API is designed: implement `restAdapter`, move credential handling and
authz server-side, replace the passcode gate with real staff auth, switch event
registrations to link by **id**, and add realtime for cross-surface sync.

## Decisions to confirm with the product owner
- Styling: **Tailwind** vs CSS Modules vs other. *(recommend Tailwind)*
- Data fetching: **React Query** now vs waiting for server actions. *(recommend React Query for the standalone frontend)*
- Whether the standalone (no-backend) build ships to anyone, or is dev-only.
- Multi-staff roles in future (affects how strict `lib/auth` should be now).
