# Staff Portal

Source: [`design-reference/Smashers Staff.dc.html`](../design-reference/Smashers%20Staff.dc.html).
Light dashboard theme with a left sidebar (top tab bar on mobile).

## Auth gate
Before anything renders, a **passcode screen** asks for `config.staffPass`
(demo: `smash123`). Success sets `smashers_staff_auth = true` (persisted, so it
sticks across reloads). **Sign out** clears it. There are no individual staff
accounts — it's one shared passcode.

## Navigation
Sidebar sections: **Dashboard · Bookings · Events · Customers · Rates & pricing ·
Tables & maintenance · Settings**. A **"New booking"** (walk-in) button is always
available. Header shows the section title and the (hard-coded) date
"SAT 27 JUN 2026".

---

## 1. Dashboard
- **Stat cards**: Bookings today (count), Revenue today (sum of confirmed
  totals), Revenue this week, Players today (sum of players on confirmed),
  Tables online (`tables − blockedToday`, with "N blocked"/"all available").
- **Today's schedule** — all of today's bookings sorted by start time, each with
  time, customer, tables, duration, players, and status badge (cancelled dimmed).
- **Upcoming events** — quick list of events with public/private badge.

## 2. Bookings
- **Filters**: Today / Upcoming / Past / All.
- **List**: customer + phone, tables, date, start–end, duration, players, total,
  status badge. Cancelled rows are dimmed.
- **Per-booking actions**: **Edit** (opens composer), **Cancel**, **No-show**,
  **Restore** (back to confirmed). Status changes are attributed to `'admin'`.
- Empty state: "No bookings match this filter."

### Booking composer (modal — new & edit)
Used for **walk-in** creation and editing any booking.
- **Customer**: first/last name, phone. Typing a phone that matches an existing
  user **autofills** their name.
- **When/what**: date, start-time select, duration select, players, and a
  **table multi-select** where occupied tables (booking clash or maintenance) are
  disabled.
- **Pricing**: shows computed base (`computeTotal`) and the start rate; a
  **final price** field lets staff override (e.g. a discount). Saved booking
  records both `total` (charged) and `baseTotal` (computed).
- **Validation**: requires name + phone + ≥1 table; rejects table clashes with a
  specific "Table NN is busy then" message.
- **New** walk-in: if the phone isn't a known user, a walk-in user is created
  (`walkIn:true, password:null`); booking gets `source:'walk-in'`,
  `status:'confirmed'`.
- **Edit**: updates the booking in place. A **Delete** action removes it.

## 3. Events
- **Manage list**: each event with public/private badge, capacity label
  (e.g. "12 / 32 joined", or "N joined · no cap", or "Not public"), and a
  schedule label (tables held + time window, or "No table hold").
- **Per-event actions**: Edit, Delete, Toggle public/private.
- **New event** button.

### Event editor (modal)
Fields: title, description, day/month badge text, **color** (5 presets), time
label, price label, **public** toggle, **capacity** (0 = none), **table hold**
multi-select, **time window** (start/end selects), and **day recurrence**
(Su–Sa toggles). Maps directly to the [Event entity](./03-data-model.md#event-configevents).
Requires a title to save.

## 4. Customers
- **List**: avatar initials, name, phone, **total spend** (sum of non-cancelled
  booking totals), **visits** (count), and a tag — **Member** (registered) or
  **Walk-in** (staff-created).
- **Edit** modal: first/last name, phone.
- Empty state: "No customers yet."

## 5. Rates & pricing
- **Standard pricing**: default hourly rate, membership/mo, coaching/hr (number
  inputs, saved live to config).
- **Price windows** (`pricing.rules[]`): add/delete rows. Each row edits label,
  price, from/to (time selects), a **table scope** (toggle specific tables or
  "all tables"), and a **day scope** (Su–Sa toggles or "every day"). This is the
  flexible engine behind `rateAt`/`computeTotal`.

## 6. Tables & maintenance
- **Tables**: stepper for the arena's table count (clamped **1–16**). Changing it
  reshapes the booking grid everywhere.
- **Maintenance / blocked tables**: pick a table, an optional date (blank = every
  day), and a note (e.g. "net replacement"); add to block it. List shows each
  block ("Table 0N · Sat 1 Jul / Every day · note") with a remove action. Blocked
  tables are unavailable in both the customer grid and the staff composer.

## 7. Settings (site content / CMS)
Everything here is customer-facing copy stored in `config`:
- **Arena content**: hero eyebrow, hero sub-paragraph, footer blurb.
- **Hours & contact**: weekday hours, weekend hours, phone, email, address.
- **Staff passcode**: change `config.staffPass`.

> Changing settings updates `smashers_config`; the customer site re-renders from
> it live (via the `storage` event in the design; via API revalidation in the port).

---

## State & handlers (for the port)
Staff `Component` state: `authed, passInput, section, bkFilter, config, bookings,
users, regs, vw`, plus modal sub-states `comp` (booking composer), `ev`/`eventOpen`
(event editor), `cust`/`custOpen` (customer editor), and `blockTable/blockDate/
blockNote`. Key actions: `login, signOut, cfgSet, priceSet, addRule/delRule/
ruleSet/ruleToggleTable/ruleToggleDay, tablesStep, setStatus, openComposer/
compSet/compToggleTable/saveComposer/delComposer, newEvent/openEvent/evSet/
saveEvent/deleteEvent/togglePublic, openCust/saveCust, addBlock/removeBlock`. See
[09-components.md](./09-components.md) for the component mapping.
