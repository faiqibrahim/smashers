# Observations, Quirks & Conflicts

Things found while analyzing the design that the port should consciously decide
about. None are blockers; several are easy wins. Grouped by severity.

## Must fix in the port

1. **Hard-coded "today".** The design freezes the date for deterministic
   screenshots:
   - Customer calendar base `new Date(2026, 5, 27)` (Sat 27 Jun 2026); `TODAY = '2026-06-27'`.
   - Staff `TODAY = '2026-06-27'`; booking composer defaults to `'2026-06-28'`;
     header reads "SAT 27 JUN 2026"; walk-in `createdAt` hard-coded `'2026-06-28'`.
   → Replace all with the real current date. This affects day pickers,
   upcoming/past filtering, cancel-eligibility, dashboard "today/this week".

2. **Event registrations link by title, not id.** `regs[].eventName` matches
   `event.title`. Renaming an event silently orphans its registrations and breaks
   capacity counts. → Link by `event.id` in the port.
   ✅ **Resolved (Phase 4):** the customer surface stores `event.id` in
   `Registration.eventName`; capacity counts key on id and the account modal
   resolves display titles from config. Staff portal (Phase 5) must do the same.

3. **Plaintext credentials.** `user.password` and `config.staffPass` are stored
   in plaintext in `localStorage`. Acceptable for a design prototype only.
   → Credentials move server-side; never persist them client-side.

## Should reconcile

4. **Two occupancy implementations.** The customer grid checks availability
   per-30-min-slot (`realBooked`/`occAt`); the staff composer uses interval
   overlap (`_occupied`). They agree in practice but are duplicated. → One shared
   `isTableAvailable` helper ([10-port-plan.md](./10-port-plan.md) Phase 1).

5. **Rates cards vs the pricing engine.** The customer "Rates" section shows a
   fixed 4-card layout (Off-peak / Peak / Membership / Coaching). "Off-peak" =
   `pricing.defaultRate` and "Peak" = **the first price window only**
   (`rules[0].price` + `rules[0].from`). But the engine supports *many* windows
   scoped by table/day. So a staff member who adds a second window, or a
   table/day-specific window, won't see it reflected in the marketing cards (only
   in the live booking total). → Decide: keep cards as a curated summary, or
   derive them from the rules. Document whichever you pick.

6. **Dead code: `privAt`.** The customer component computes a pseudo-random
   "private/occupied" function `privAt(table, r)` that is **never used** by
   `occAt` (occupancy comes from real bookings + events + maintenance). → Drop it.

7. **Hard-coded hero stats.** "2K+ MEMBERS" and "4.9★ PLAYER RATED" in the hero
   are literals, not data. → Either make them config-driven or accept them as
   static marketing copy (and say so).

## Minor / cosmetic

8. **`day`/`month`/`time`/`price` on events are display-only.** Real scheduling
   uses `dateISO`/`days` + `startMin`/`endMin`. A staff member could set the badge
   "03 JUL" while the recurrence says Fridays — they won't agree. → Consider
   deriving the badge from the schedule, or validate consistency.

9. **`openTo` can exceed 24** (25 = 1 AM). Handled via `% 24` in labels. Keep
   this convention; just don't assume `endMin <= 1440` anywhere.

10. **Tables clamp 1–16** in staff but the marketing/hero copy says "Eight pro
    tables". Hero tables count *is* config-driven (`heroTables`), but surrounding
    prose ("Eight tournament-grade tables", marquee) is static. → Mind static
    copy when the table count changes.

11. **No email anywhere.** Identity is the phone number only. Fine, but note it
    for any future notifications/auth design.

12. **`baseTotal` only set by staff-created/edited bookings.** Customer-created
    bookings store `total` but not `baseTotal`. → Normalize (always record both)
    so discount reporting is consistent.

13. **Confirmation message re-reads live state.** The design's booking success
    text (`confirmMsg`) is computed from the *current* selection, which has reset
    by the time it shows (the just-booked table is now occupied → "Select tables
    booked for…", Rs 0). ✅ The port snapshots the booking at confirm time and
    renders the success block from that snapshot. Apply the same pattern to the
    staff `BookingComposer` confirm (Phase 5).

## Open product questions (surfaced, not decided)
- Should guests really be able to book without an account? (Design allows it.)
- Should the customer site ever show *other* people's bookings as "booked" cells?
  (It does — availability is global, which is correct for a booking system.)
- Cancellation policy / windows (design lets a customer cancel any own upcoming
  booking with no cutoff).

## Port review findings (2026-12-02) — open
From the visual/interaction review of the live customer site (not yet fixed):
- **Mobile header (360–440px):** logo renders tiny (~40px); "LOG IN" and the
  "Book a table" CTA wrap to two lines.
- **Hero stats (360/393px):** the 4 stats wrap unevenly (stray indent, loose
  dividers; at 360 one stat lands on a third row). Expected a clean 2×2.
- **Day picker (360px):** wraps 3+3+1; consider a horizontal scroll row.
- **Nav breakpoint:** links use `min-[820px]:flex`, so they still show at exactly
  820px; spec says collapse at ≤820.
- **Account modal labels** aren't uppercase like the design (YOUR ACCOUNT,
  UPCOMING, PAST VISITS, EVENT REGISTRATIONS).
- **Grid after cancel:** the cancelled booking's cells re-select themselves
  (draft selection survives); probably inherited from the design — decide.
- **Past slots today** are still offered on the grid (server refuses past
  *dates* only). Needs a product decision, incl. the after-midnight slots.
- **Toast vs summary warning** overlap slightly at 1440px after a booking.

## Deliberate deviations from the design (2026-12-02)
- Booking modal no longer says "we'll text your confirmation" — nothing sends
  SMS. It now says the booking is under *My bookings*.
- The auth modal's demo-credentials hint (`03001234567 / smash`) only shows in
  demo mode (`NEXT_PUBLIC_DATA_BACKEND` unset); that account doesn't exist on
  production.
- **Booking is prepaid and approved on WhatsApp** (docs/14): login by
  WhatsApp code (no passwords, no guest bookings), 10-min hold, bank-transfer
  screenshot, staff Confirm/Deny, auto-confirm after 15 min. The design's
  "pay at the arena" / instant-confirm flow is gone.
