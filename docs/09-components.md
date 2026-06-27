# Proposed React Component Inventory

A target breakdown for the port. The design is two monolithic components; this
decomposes them into reusable primitives + feature components, so the team can
"make lots of changes and add more features" cleanly. Names are suggestions.

## Shared primitives — `components/ui/`
Driven by [design tokens](./08-design-system.md). Theme-aware (dark/light) via
CSS variables or a `theme` prop / route-group class.

| Component | Notes |
|---|---|
| `Button` | variants: `primary` (orange), `ghost`, `subtle`; sizes; loading. |
| `Modal` | backdrop blur, close ×, click-outside, scroll-lock. |
| `Field` / `Input` / `Select` / `Textarea` | labelled inputs, focus ring `#ff7a33`. |
| `Stepper` | − / value / + with min/max clamp. |
| `SegmentedTabs` | login/signup, booking filters, etc. |
| `Badge` / `StatusPill` | status + tag colors; dot variant. |
| `Card` | surface + hairline + optional hover-lift. |
| `Toast` / `ToastProvider` | intent-colored transient messages. |
| `ChipToggleGroup` | tables & weekday multi-selects. |
| `Eyebrow`, `StatBlock` | typographic primitives. |

## Customer — `components/customer/`

| Component | Wraps |
|---|---|
| `CustomerLayout` | nav + footer + fonts + noise overlay. |
| `SiteNav` | logo, anchors, status pill, auth/account buttons, CTA. |
| `Hero` | eyebrow, headline, sub, CTAs, `StatStrip`. |
| `Marquee` | scrolling tag band. |
| `RatesSection` → `RateCard` ×4 | off-peak/peak/membership/coaching. |
| `BookingSection` | orchestrates the grid + summary (the big one). |
| ↳ `DayPicker` | 7-day selector. |
| ↳ `EventsTodayStrip` | events scheduled on the selected day. |
| ↳ `TimeControls` | start `Stepper` + duration `Stepper`/quick-sets. |
| ↳ `BookingGrid` | rows×tables; cell + header selection; legend. |
| ↳ `BookingSummary` | totals, players stepper, warnings, confirm. |
| `EventsSection` → `EventCard` | catalog + register button states. |
| `CTABand`, `SiteFooter` | closing CTA + footer/visit. |
| `AuthModal` | login/signup tabs. |
| `BookingModal` | guest vs logged-in confirm. |
| `AccountModal` | my upcoming/past bookings + registrations + sign out. |

## Staff — `components/staff/`

| Component | Wraps |
|---|---|
| `StaffLayout` | sidebar + header + auth gate. |
| `PasscodeGate` | the staff login screen. |
| `Sidebar` / `SidebarNav` | section nav (tabs on mobile). |
| `DashboardView` | `StatCard` grid + `TodaySchedule` + `EventsMini`. |
| `BookingsView` | filter tabs + `BookingsTable` (row actions). |
| `BookingComposer` | new/edit modal: customer, when/what, `TableMultiSelect`, pricing override. |
| `EventsView` → `EventManageCard` | manage list + actions. |
| `EventEditor` | event modal: fields, color picker, holds, recurrence. |
| `CustomersView` → `CustomerRow` | spend/visits/tag list. |
| `CustomerEditor` | edit-customer modal. |
| `RatesView` | standard rates + `PriceRuleRow` list (`AddRule`). |
| `TablesView` | table-count stepper + `MaintenanceForm` + `MaintenanceList`. |
| `SettingsView` | arena content + hours/contact + passcode forms. |

## Hooks & domain layer
- `useConfig()`, `useBookings()`, `useUsers()`, `useRegistrations()` — wrap
  `lib/data` (React Query). Reads + mutations with invalidation so staff edits
  propagate to the customer view (mirrors the design's live sync).
- `useSession()` (customer), `useStaffAuth()` (portal).
- `useBookingDraft()` — local state for the grid (selected day/slot/duration/
  tables/players), pricing preview via `computeTotal`.
- Pure modules (no React): `lib/pricing`, `lib/time`, `lib/occupancy`,
  `lib/format`, `lib/config` — ported from `smashers-data.js`.

## Mapping design handlers → components
The design's `renderVals()` returns a flat bag of bindings/handlers; each
clustered group becomes a component's props. E.g. customer `tableHeads`, `rows`,
`dates`, `eventsToday`, `*Step`, `confirm` → `BookingGrid`/`TimeControls`/
`DayPicker`/`BookingSummary`. Staff `rulesView`, `addRule` → `RatesView`;
`compTables`, `saveComposer` → `BookingComposer`; etc. The handler lists in
[04-customer-app.md](./04-customer-app.md) and [05-staff-portal.md](./05-staff-portal.md)
are the source of truth for behavior.
