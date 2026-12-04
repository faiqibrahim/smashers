# Data Model & Domain Logic

This is the **single most important document** for the port. The design stores
everything in browser `localStorage` and shares pure helper functions through a
global `window.SmashersData` object (see
[`design-reference/smashers-data.js`](../design-reference/smashers-data.js)).
The port will replace `localStorage` with a REST API, but the **entities, the
config schema, and the pricing/occupancy logic should carry over almost
verbatim** — they are well-factored and battle-tested by the design.

## Storage keys (design / `localStorage`)

| Key | Type | Written by | Read by | Notes |
|---|---|---|---|---|
| `smashers_config` | object | Staff | Customer + Staff | Arena content, pricing, tables, events, maintenance, hours, contact, social, staff passcode. The "CMS". |
| `smashers_bookings` | array | Customer + Staff | Customer + Staff | All table bookings, any status. |
| `smashers_users` | array | Customer + Staff | Customer + Staff | Registered players and staff-created walk-ins. |
| `smashers_regs` | array | Customer | Customer + Staff | Event registrations. |
| `smashers_session` | object \| null | Customer | Customer | The logged-in player. Role is always `user`; any other role is wiped on load. |
| `smashers_staff_auth` | boolean | Staff | Staff | Whether the staff passcode gate is unlocked. |

> **Cross-tab sync:** the customer site listens for the `storage` event on
> `smashers_config` and live-reloads when staff change it. The port should
> preserve "staff change → customer sees it" via API + revalidation/websockets.

## Entities

### Config (`smashers_config`)
The CMS object. `loadConfig()` deep-merges saved config over `DEFAULT_CONFIG`,
so new fields added to defaults appear for existing users.

```js
{
  arena: 'Smashers',
  heroEyebrow: 'WAPDA TOWN · LAHORE · OPEN 9AM–11PM DAILY',
  heroSub: 'Eight tournament-grade tables...',     // hero paragraph
  footerBlurb: "Lahore's home for serious...",      // footer paragraph
  tables: 8,                  // table count (staff: 1–16)
  pricing: {
    defaultRate: 600,         // Rs/hour fallback when no rule matches
    membership: 7500,         // Rs/month (flat, marketing)
    coaching: 1800,           // Rs/hour (flat, marketing)
    rules: [                  // ordered price windows; first match wins
      { id: 'pr1', label: 'Peak evenings',
        from: 1020, to: 1500, // day-minutes (1020 = 17:00, 1500 = 25:00/1AM)
        price: 900,
        tables: [],           // [] = all tables, else specific table numbers
        days: [] }            // [] = every day, else weekday nums 0=Sun..6=Sat
    ]
  },
  hoursWeekday: '9AM – 11PM',
  hoursWeekend: '9AM – 12AM',
  openFrom: 9,                // booking-grid start hour (24h)
  openTo: 25,                 // booking-grid end hour (25 = 1 AM next day)
  contactPhone: '+92 300 000 0000',
  contactEmail: 'hello@smashers.pk',
  address: 'Block J3, Wapda Town\nLahore, Pakistan',  // \n -> line break
  social: { ig: '#', fb: '#', wa: '#' },
  staffPass: 'smash123',      // staff portal passcode (plaintext in design!)
  events: [ /* Event[] */ ],
  maintenance: [ /* Maintenance[] */ ]
}
```

### Event (`config.events[]`)
```js
{
  id: 'e1',
  title: 'Friday Night Smash',
  desc: 'Weekly knockout...',
  day: '03', month: 'JUL',    // display badge only (not used for scheduling)
  color: '#ff5e1a',           // accent / banner gradient
  time: 'FRI · 7PM',          // display label
  price: 'Rs 500 entry',      // display label (free text)
  public: true,               // true = open registration, false = invite/teams only
  capacity: 32,               // 0 = no cap
  tables: [1,2,3,4,5,6,7,8],  // tables HELD during the event (block booking grid)
  startMin: 1140, endMin: 1320, // day-minutes the hold applies
  days: [5],                  // weekly recurrence (weekday nums); or
  dateISO: null               // a specific date 'YYYY-MM-DD' (takes priority over days)
}
```
**Scheduling rule** (`eventOn(e, dateISO, dow)`): an event occurs on a date if it
holds tables AND (`dateISO` matches, OR — when no `dateISO` — `dow` is in `days`).
Note `day`/`month`/`time`/`price` are **display-only**; real scheduling uses
`dateISO`/`days` + `startMin`/`endMin` + `tables`.

### Maintenance block / table closure (`config.maintenance[]`)
```js
{ id: 'm1', tables: [1] /* [] = all tables */, dateISO: '2026-07-01' | null,
  startMin: 1080 | null, endMin: 1200 | null, note: 'Net replacement' }
// dateISO null = every day; startMin/endMin null = the whole day.
// A closure blocks a table when its time range overlaps the requested interval.
```
(Design had `table: 3` and whole-day blocks only; the sheet's old `table`
column is still read. Events also carry `fee` — Rs per participant per day —
and registrations carry `dates` + `total`. Bookings may start at any minute;
lengths are whole 30-minute steps.)

### Booking (`smashers_bookings[]`)
```js
{
  id: 'b1719...',             // 'b' + timestamp ('seed*' for seeds)
  phone: '03001234567',       // owner (links to a user)
  firstName: 'Ali', lastName: 'Khan',
  tables: [4],                // one or more table numbers
  dateISO: '2026-06-17',
  startMin: 1140, endMin: 1200, // day-minutes
  durLabel: '1 hr',           // human duration
  players: 2,                 // 1–4
  total: 900,                 // Rs charged
  baseTotal: 900,             // computed price before staff discount (staff-created)
  status: 'confirmed',        // 'confirmed' | 'cancelled' | 'no-show'
  cancelledBy: 'admin',       // 'admin' | 'user'  (present when cancelled)
  source: 'walk-in',          // present for staff-created bookings
  createdAt: '2026-06-15'     // YYYY-MM-DD
}
```

### User (`smashers_users[]`)
```js
{
  firstName: 'Ali', lastName: 'Khan',
  phone: '03001234567',       // unique key / identity
  password: 'smash',          // plaintext in design; null for walk-ins
  walkIn: true                // present when created by staff at the counter
}
```
Identity is the **phone number** (no email, no user id). Walk-ins have
`password: null` and `walkIn: true`; they become "Member" once they set a
password by registering.

### Event registration (`smashers_regs[]`)
```js
{
  id: 'r1719...',
  phone: '03001234567',       // links to user
  name: 'Ali Khan',
  eventName: 'Friday Night Smash', // links to event by TITLE (not id) — see observations
  createdAt: '2026-06-26',
  status: 'confirmed'         // 'confirmed' | 'cancelled'
}
```

### Session (`smashers_session`)
```js
{ role: 'user', phone, firstName, lastName }   // customer only; null when logged out
```

## Time model

- All times are **day-minutes from midnight** (`startMin`, `endMin`, rule
  `from`/`to`, event `startMin`/`endMin`). `1020 = 17:00`, `1320 = 22:00`.
- The booking grid runs `openFrom`→`openTo` in **30-minute slots**:
  `slotCount = (openTo - openFrom) * 2`. With `openFrom:9, openTo:25` that's 32
  slots from 9:00 AM to 1:00 AM.
- `openTo` can exceed 24 (25 = 1 AM next day); display helpers use `% 24`.
- Weekdays are JS `getDay()` numbers: **0 = Sunday … 6 = Saturday**.

## Pricing & occupancy engine (`SmashersData` helpers)

These pure functions are the domain core. **Port them as-is** into a shared
`lib/` module (framework-agnostic, unit-testable).

| Function | Purpose |
|---|---|
| `loadConfig()` / `saveConfig(c)` | Deep-merge load / persist config. |
| `clone(o)` | Structured clone via JSON. |
| `money(n)` → `"Rs 7,500"`, `moneyShort(n)` → `"Rs 7.5k"` | Currency formatting. |
| `hourLabel(h24)`, `minLabel(min)` | Time labels ("5 PM", "10:30 PM"). |
| `eventOn(e, dateISO, dow)` | Does an event occur on this date? |
| `rateAt(cfg, table, min, dow)` | Hourly rate for a table at a moment: first matching rule's price, else `defaultRate`. |
| `computeTotal(cfg, tables, startMin, durSlots, dow)` | Booking total = sum over each 30-min slot and each table of `rateAt/2`, rounded. Handles per-table & per-window pricing automatically. |

**Occupancy** (computed in each app, not in `SmashersData`): a table at a given
slot is unavailable if any of:
1. an **event** holds that table at that time (`eventOn` + table in `event.tables` + time in `[startMin,endMin)`),
2. a **maintenance** block covers that table (matching `dateISO` or `dateISO:null`),
3. a **confirmed booking** overlaps that table+time.

The staff composer uses interval overlap (`startMin < b.endMin && endMin > b.startMin`)
for clash detection; the customer grid checks per-slot. Both should converge on
one shared `isTableAvailable(...)` helper in the port.

### Discounts & memberships (port, 2026-12-05)
`lib/discounts.ts` (pure, tested): `bestDiscount(deals, ctx)` picks the **single
biggest** discount a purchase qualifies for — a Deals-tab deal (promo `code`, or
automatic when blank; conditions: kind, sessions/events, weekdays, start-time
window, date range, phones, plans), the customer's personal `discount` %, or
their active membership `Plan` (`discount` for bookings, `eventDiscount` for
event days). Never stacks, never exceeds the price. Applied **server-side only**
(`service.quote` / `createBooking` / `createRegistration`); the booking stores
`baseTotal` + `deal`. `config.plans` (public) drives the hidden-until-active
Membership section; deals stay server-only. Sheet layout + owner how-to:
`docs/13-sheets-schema.md`.

## Seed data (design bootstrap)

On first load the design seeds: **1 user** (Ali Khan / `03001234567` / `smash`),
**3 bookings** (one confirmed past, one staff-cancelled, one upcoming confirmed),
and the **default config** (8 tables, one "Peak evenings" rule, 4 events, no
maintenance). The port's mock/dev data layer should reproduce this seed so the UI
has something to render before a backend exists.

## A note on "today"

The design **hard-codes the current date** to make screenshots deterministic:
the customer calendar base is `new Date(2026, 5, 27)` (Sat 27 Jun 2026) and the
`TODAY` constant is `'2026-06-27'`; the staff portal uses `TODAY = '2026-06-27'`
and a composer default of `'2026-06-28'`. **The port must replace these with the
real current date.** See [11-observations.md](./11-observations.md).
