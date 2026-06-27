# Customer Site

Source: [`design-reference/Smashers.dc.html`](../design-reference/Smashers.dc.html).
Dark theme. A single scrolling page with three modals.

## Page sections (top to bottom)

1. **Sticky nav** — logo, anchor links (Rates / Booking / Events / Visit),
   live **open/closed status pill** (driven by an `openNow` prop), and a
   context-aware right side:
   - logged out → **Log in** button + **Book a table** CTA
   - logged in → **"{firstName} · My bookings"** button (opens account) + CTA
   - Links collapse on narrow viewports (`vw < 820`).
2. **Hero** — eyebrow (`config.heroEyebrow`), headline "Where Lahore comes to
   smash.", sub-paragraph (`config.heroSub`), two CTAs, and a stat strip:
   tables count, open hours/day, **"2K+ members"** and **"4.9★"** (the last two
   are hard-coded marketing numbers, not data).
3. **Marquee** — scrolling tags (Live Booking · Tournaments · Coaching Academy …).
4. **`#rates` — Rates** — four cards: **Off-peak** (`pricing.defaultRate`),
   **Peak** (first price-window's price + its start time), **Membership**
   (`pricing.membership`/mo), **Coaching** (`pricing.coaching`/hr). The Peak card
   is a *simplified marketing view* of the flexible rules engine — see
   [11-observations.md](./11-observations.md).
5. **`#booking` — Live booking** — the core interactive feature (below).
6. **`#events` — What's on** — a card grid of `config.events` with registration
   (below).
7. **CTA band** — "Your table is one tap away."
8. **`#visit` — Footer** — logo + `footerBlurb`, social links, address/contact,
   hours, status pill, explore links, and the **Staff** portal link.

## Feature: Live booking grid

The centerpiece. Lets anyone build a booking interactively and see live pricing.

**Controls**
- **Day picker** — 7 days starting "today" (design base = Sat 27 Jun 2026).
- **Events-today strip** — events scheduled that day, with time range and which
  tables they hold (or "No events scheduled — all 8 tables open all day").
- **Start time** — −/+ steppers over 30-min slots within opening hours.
- **Duration** — −/+ steppers plus quick-set **1h / 2h / 3h** buttons.
- **The grid** — rows = 30-min time slots, columns = tables. Tap a cell to set
  the start slot and select that table; tap table headers to add/remove tables.
  Cell legend: **in slot** (translucent), **picked** (orange), **booked** (grey),
  **event** (event color). Booked/event/maintenance cells are not selectable.

**Summary panel** (sticky on desktop)
- Tables, day, time range, duration, **players** (1–4 stepper), the applicable
  rate label + rate, and a live **total** from `computeTotal`.
- **Warnings**: prompts to tap highlighted tables, or — if nothing is free for
  the full duration — suggests a shorter session/another time.
- **Confirm booking** → opens the booking modal. Disabled until ≥1 table picked.
- After booking: success note + (if logged in) a **"View my bookings →"** link.
  Footer note: **"No card needed · pay at the arena."**

**Availability** combines real bookings + event holds + maintenance blocks (see
[03-data-model.md](./03-data-model.md) → occupancy).

## Feature: Events & registration

Each event card shows the date badge, a banner tinted by `event.color`, title,
description, time, price, a registration button, and a capacity note:
- **Public, has capacity** → "N of M spots left" / "Sold out" when full.
- **Public, no capacity** → "Open registration".
- **Invite-only** (`public:false`) → tag "INVITE ONLY", button "Teams only".

Button states: **Register** → **Registered ✓** (once joined) → **Sold out** when
full. Clicking *Register* **while logged out** opens the auth modal ("Log in to
register for events"). Registrations link to the event **by title**.

## Feature: Accounts (3 modals)

### Auth modal
Tabbed **Log in** / **Sign up**.
- **Log in**: phone + password, validated against `smashers_users`.
- **Sign up**: first/last name, phone, password. Rejects an already-registered
  phone. On success, creates the user, logs them in, toasts a welcome.
- Footer hint: **"DEMO PLAYER · 03001234567 / smash"**.

### Booking modal
Confirms the booking built in the grid.
- **Logged in** → name/phone pre-filled from session; one tap to place.
- **Guest** → enter first/last/phone (+ optional password to create an account).
  Rejects a phone that already has an account (asks to log in). Offers a
  "log in instead" link.
- Places the booking (`status: 'confirmed'`), closes, toasts "N table(s) booked!".

### Account modal ("My bookings")
- **Upcoming** and **Past** booking lists (each: tables, date, time range,
  duration, players, total, status badge). Upcoming, non-cancelled bookings show
  a **Cancel** action.
- **My event registrations** list.
- **Sign out**.
- Empty-state messages when a list is empty.

## Responsive behavior
Breakpoints (from `vw`): nav links hide `< 820`; booking summary becomes static
`< 900`; card grids go 4→2→1 columns at `920`/`560`; padding tightens `< 560`.

## State & handlers (for the port)
Customer `Component` state: `dateIndex, startSlot, durSlots, selectedTables,
players, confirmed, users, bookings, regs, session, authOpen/authTab, bookOpen,
accountOpen, af (auth form), bf (booking form), config, vw`. Key actions:
`doLogin, doRegister, logout, toggleTable, pickCell, startStep, durStep, durSet,
openBooking, placeBooking, cancelBooking, registerEvent`. These map directly onto
the components and hooks proposed in [09-components.md](./09-components.md).
