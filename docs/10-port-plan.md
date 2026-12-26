# Port Plan — Design → Next.js (frontend only)

Sequenced plan to turn the imported design into a production frontend. **Backend
is out of scope** for now; every step keeps the data-access seam
([02-architecture.md](./02-architecture.md)) clean so a REST API attaches later
as an adapter swap. Nothing here is built yet — this is the roadmap.

## Phase 0 — Scaffold ✅ done
- Init Next.js (App Router) + TypeScript + the styling choice (Tailwind
  recommended, tokens from [08-design-system.md](./08-design-system.md)).
- Add fonts (Anton, Space Grotesk, Space Mono).
- Drop the logo (`public/assets/smashers-logo.webp`) in place.
- Set up route groups: `(customer)` and `staff`.

> **Built:** Next.js 16 (App Router, Turbopack) + React 19 + TypeScript +
> **Tailwind v4** + **React Query**. Tokens live in `src/app/globals.css` as a
> shared brand `@theme` plus `.theme-customer` (dark) / `.theme-staff` (light)
> token sets applied by each route-group layout. Fonts wired via `next/font`.
> Placeholder pages render at `/` (customer) and `/staff`. Run with Node ≥ 20
> (`nvm use`, reads `.nvmrc`); scripts: `dev`, `build`, `lint`, `typecheck`, `test`.

## Phase 1 — Domain layer (no UI) ✅ done
Port `smashers-data.js` into pure, **unit-tested** TS:
- `types/` — Config, Event, Booking, User, Registration, Session.
- `lib/time.ts` — day-minute helpers, slot math, labels (`hourLabel`, `minLabel`).
- `lib/pricing.ts` — `rateAt`, `computeTotal`.
- `lib/occupancy.ts` — `eventOn` + one `isTableAvailable(...)` unifying the
  customer/staff occupancy checks.
- `lib/config.ts` — `DEFAULT_CONFIG`, deep-merge `loadConfig`.
- `lib/format.ts` — `money`, `moneyShort`.
- ✅ *Gate:* tests reproduce the design's pricing/occupancy results exactly.

> **Built:** `src/types/index.ts` + `src/lib/{time,pricing,occupancy,config,format}.ts`,
> **35 passing tests** in `src/lib/__tests__/`. The deep-merge lives in
> `mergeConfig` (pure); the `localStorage` read it used to wrap moves to the
> data-access seam in Phase 2. Occupancy is unified behind
> `unavailabilityReason` / `isTableAvailable` (interval overlap; a 30-min slot is
> just `[slotMin, slotMin+30)`). One design quirk surfaced and is covered by a
> test: the legacy `pricing.offPeak` backfill never fires because defaults always
> supply `defaultRate` ([11-observations.md](./11-observations.md)).

## Phase 2 — Data-access seam ✅ done
- `lib/data` repository interface (config/bookings/users/regs CRUD + auth).
- `localAdapter` backed by `localStorage` + the **seed data**
  ([03-data-model.md](./03-data-model.md)) so the app runs with no backend.
- React Query hooks ([09-components.md](./09-components.md)) over the repository.
- ✅ *Gate:* swapping adapters requires zero UI changes.

> **Built:** `src/lib/data/` — `SmashersRepository` interface + `STORAGE_KEYS`
> (`types.ts`), `createLocalAdapter` (storage + clock injected, SSR-safe via an
> in-memory fallback), `buildSeed` (the 1-user / 3-booking trio, dated relative
> to **real today**), and `getRepository()` as the single adapter-selection seam.
> React Query hooks in `src/lib/hooks/` (`useConfig`/`useBookings`/`useUsers`/
> `useRegistrations`/`useSession`/`useStaffAuth` + mutations) with invalidation so
> staff edits propagate to the customer view. **+15 tests** (seed + adapter:
> seeding, CRUD, login/register/walk-in-upgrade, session role-wipe, staff gate),
> 50 total. Credentials stay plaintext in this adapter **only** — they move
> server-side in the REST adapter (Phase 7).

## Phase 3 — Design system primitives ✅ done
Build `components/ui/` and wire tokens/themes (dark for customer, light for
staff). Storybook or a `/kitchen-sink` route to verify each primitive.

> **Built:** `src/components/ui/` — `Button` (primary/ghost/subtle + loading),
> `Card`, `Eyebrow`, `StatBlock`, `Badge`, `StatusPill` + `LiveDot` (pulsing dot),
> `Field`/`Input`/`Textarea`/`Select`/`LabeledInput`, `Stepper`, `SegmentedTabs`,
> `ChipToggleGroup`, `Modal` (portal, backdrop blur, click-outside/Escape,
> scroll-lock), `ToastProvider`/`useToast` (intent-colored). All token-driven and
> theme-aware via the CSS-var palettes; brand keyframes (`sm-pulse`, `sm-marquee`,
> `sm-rise`) + reduced-motion guard in `globals.css`. Verify at **`/kitchen-sink`**
> (renders every primitive in both themes; dev-only, not a product surface).

## Phase 4 — Customer site ✅ done
Build sections in order: shell → Hero/Marquee/Rates → **Booking** (grid +
summary, the hardest) → Events → Footer → the three modals. Wire to hooks.
- ✅ *Gate:* a guest and a logged-in user can complete the full booking + event
  registration flows; "my bookings" cancel works.

> **Built** (3 checkpoints): (1) shell + static sections — `SiteNav`, `Hero`,
> `Marquee`, `RatesSection`, `CTABand`, `SiteFooter`, `NoiseOverlay`, theme
> system. (2) live booking — pure `lib/grid` view-model + `useBookingDraft`,
> `DayPicker`/`EventsTodayStrip`/`TimeControls`/`BookingGrid`/`BookingSummary`
> under `BookingSection`. (3) `lib/events` view-model + `EventsSection`/`EventCard`
> and the three modals (`ModalShell` + `AuthModal`/`BookingModal`/`AccountModal`),
> wired to `useLogin`/`useRegister`/`useCreateBooking`/`useUpdateBooking`/
> `useCreateRegistration`/`useLogout`. **Decisions:** registrations link by
> **`event.id`** (obs #2 resolved — `Registration.eventName` holds the id, titles
> resolved from config); the booking success block reads a **confirm-time
> snapshot**, not the live summary, so it doesn't inherit the design's
> reset-selection message bug. Verified across desktop + 4 device viewports with
> scripted interaction flows; clean console.

## Phase 5 — Staff portal ❌ dropped (2026-12-03)
The client decided staff will manage everything directly in the Google Sheet
(hours, session prices, tables, events, maintenance, bookings), so no staff UI
is built. The `/staff` placeholder and the `/kitchen-sink` dev page were
removed; the staff API endpoints (`/api/staff/session`, staff-only writes) stay
but are unused. Edits staff make in the sheet reach the site within ~30 s
(server config cache).

## Client update (2026-12-03) ✅
Session-type pricing (Singles / Doubles / Mix, per table, 30-min steps), two
named tables with court sizes, per-day opening hours with dated overrides and a
30-min closing buffer, weekend Ranking League + Group Training replacing the
design's sample events, membership removed, and a public "Live schedule"
section (now playing + coming up, no personal data). New sheet tabs **Hours**
and **Tables**; **Rates** now holds session types; Bookings gained `session`.
Existing sheets are upgraded with `scripts/migrate-sheet.mts` (dry run first).

## Phase 6 — Real "today" & polish
- Replace the hard-coded dates ([11-observations.md](./11-observations.md)) with
  the real current date.
- Responsive passes per the breakpoints in the surface docs.
- Animations/motion from [08-design-system.md](./08-design-system.md).
- Accessibility: keyboard nav for the grid, focus traps in modals, labels.

## Phase 7 — Backend ✅ customer flows live on Google Sheets (2026-12-02)
Built: API routes + `restAdapter` + server-side authz, hashed passwords, cookie
sessions, clash re-check, arena-time rules (see [13-sheets-schema.md](./13-sheets-schema.md)).
Customers imported from the accounting workbook (881, 2026-12-02,
`scripts/import-customers.mts`). Still to do: realtime/cross-tab sync (the
site polls bookings every minute), faster Sheets calls (~1 s each).

### Original note
When the API is designed: implement `restAdapter`, move credential handling and
authz server-side, replace the passcode gate with real staff auth, and add
realtime for cross-surface sync. (Event registrations already link by **id** in
the port — see Phase 4.)

## Decisions
- Styling: **Tailwind v4** — ✅ confirmed.
- Data fetching: **React Query** now — ✅ confirmed.
- Backend (Phase 7): **Google Sheets as the database** — ✅ confirmed (2026-12-02;
  low-traffic startup, existing data already lives in a sheet). Shape: a
  `restAdapter` in the browser → Next.js API routes on Netlify → Sheets API via a
  service account (key server-side only). Server-side: booking clash re-check
  before append, hashed passwords, httpOnly session cookie, staff passcode in env,
  short config cache. Data lives in the **"Smashers App DB" sheet**, which is
  also the single source of truth for the accounting books (copied in
  2026-12-02; the old workbook becomes an archive) — see [13-sheets-schema.md](./13-sheets-schema.md). Revisit (real DB, sheet as mirror) if traffic or
  double-booking becomes a problem.

- **Booking via WhatsApp payment approval** — ✅ decided 2026-12-02, updated
  2026-12-05 (spec: [14-whatsapp-booking.md](./14-whatsapp-booking.md)):
  1. **Login = WhatsApp one-time code** (no passwords, no reset — the owner
     overrode the interim password accounts on 2026-12-05; email still required
     at sign-up). "Keep me logged in" defaults on (30 days): every login is a
     paid code.
  2. A slot is **held for 10 min** while the customer uploads a bank-transfer
     screenshot; unpaid holds expire.
  3. **Sender = the main number 03707350426 via coexistence** (stays in the
     WhatsApp Business app; owner declined a new SIM). Confirm / Deny go to
     **staff personal numbers** (`WHATSAPP_ADMIN_NUMBERS`, first tap wins);
     Deny → manual refund.
  4. **No admin response in 15 min → auto-confirm.**
  5. Accounting: a booking is a sale only once confirmed.
  6. Ownership: teammates own UI/experience; auth + payment follow docs/14.
- **Staging** = dedicated `staging` branch (dev sheet + real WhatsApp); PR
  previews stay demo-only — ✅ decided 2026-12-02.

### Still open with the product owner
- Whether the standalone (no-backend) build ships to anyone, or is dev-only.
- Multi-staff roles in future (affects how strict `lib/auth` should be now).
