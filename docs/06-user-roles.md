# User Roles & Permissions

The design has **three effective roles**. There is no granular staff
role system — staff access is a single shared passcode.

| Role | How you become it | Auth artifact (design) | Surface |
|---|---|---|---|
| **Guest** | Default (not logged in) | none | Customer site |
| **Customer** (player) | Register or log in with phone + password | `smashers_session = { role: 'user', ... }` | Customer site |
| **Staff** (admin) | Enter the staff passcode (`config.staffPass`) | `smashers_staff_auth = true` | Staff portal |

> The customer session role is **always `user`** — on load, any session whose
> role isn't `user` is discarded. Staff is a separate boolean gate on a separate
> surface; the staff portal has no concept of individual staff identities.
> Booking actions taken in the portal are attributed to `'admin'`
> (`cancelledBy: 'admin'`, `source: 'walk-in'`).

## Capability matrix

| Capability | Guest | Customer | Staff |
|---|:--:|:--:|:--:|
| View marketing site (hero, rates, events, visit) | ✅ | ✅ | ✅ |
| View live booking grid & prices | ✅ | ✅ | ✅ |
| See **who** booked a slot on the grid (names on the bars)⁴ | ✅ | ✅ (own = "You") | ✅ + phone |
| Discounts (deals, promo codes, personal %, membership) | — | ✅ (server-applied) | sets them in the sheet |
| Create a booking | ❌¹ | ✅ | ✅ (walk-in, any customer) |
| See **my** bookings — Upcoming / History tabs, with details & totals | ❌ | ✅ | — |
| Stay logged in ("Keep me logged in")⁵ | — | ✅ | — |
| Cancel **my own** upcoming booking | ❌ | ✅² | — |
| Register for a public event | ❌³ | ✅ | — |
| See **my** event registrations | ❌ | ✅ | — |
| Log in / register / log out | ✅ | ✅ | — |
| **Staff portal: dashboard & stats** | ❌ | ❌ | ✅ |
| Edit / cancel / no-show / restore **any** booking | ❌ | ❌ | ✅ |
| Create/edit/delete events; toggle public | ❌ | ❌ | ✅ |
| View/edit customer records | ❌ | ❌ | ✅ |
| Edit pricing (default rate, membership, coaching, price windows) | ❌ | ❌ | ✅ |
| Set table count; add/remove maintenance blocks | ❌ | ❌ | ✅ |
| Edit site content (hero, footer, hours, contact, social) | ❌ | ❌ | ✅ |
| Change the staff passcode | ❌ | ❌ | ✅ |

¹ **Accounts are mandatory (2026-12-04):** a logged-out visitor can build a
booking on the grid, but confirming opens log in / sign up (name, phone,
**email**, password); the selection is kept and the confirm step reopens after
login. The API refuses non-staff bookings without a customer session (401
`login-required`). Forgotten passwords are reset with a 6-digit WhatsApp code
(docs/13-sheets-schema.md).

² **Customer cancel rule (2026-12-05):** a customer can cancel their own
confirmed booking online until **1 hour before it starts** (Settings
`cancelCutoff`, minutes; enforced by the server, shown in the account panel).
After that they contact the club; staff can cancel any time in the sheet.

**Names on the booking chart (2026-12-05, client request):** everyone sees the
full name of who booked a slot, with the time; the API sends other people's
bookings with the name only (no phone, no amount). The booking's own customer
sees "You"; staff (passcode) also see the session and phone in the tooltip.

⁴ **Booking chart names (2026-12-05):** every booking shows as a coloured bar
over its full time with the booker's name + the time (client request); a
customer sees their own as "You"; staff unlock the session and phone on a
device with the footer "Staff" link (passcode in env, 12-hour httpOnly cookie).

⁵ **Staying logged in (2026-12-05):** the session is a signed httpOnly cookie
(never the password). "Keep me logged in" makes it last 10 days on that device;
unticked, it's a browser-session cookie that ends when the browser closes (and
within a day). Log out from the account panel at any time.

³ **Event register requires login:** clicking *Register* while logged out opens
the auth modal with a prompt to log in.

## Notes for the port

- Model roles explicitly in `types/` (`Session` with a discriminated role, plus a
  separate `StaffSession`). Even though the design uses a passcode, the port
  should keep the **authorization checks in one place** (e.g. `lib/auth`) so a
  real auth system (and possibly multiple staff users/roles) can slot in.
- The capability matrix above is the **authoritative spec** for guarding actions
  in the UI and (later) the API.
- Plaintext passwords and a plaintext shared passcode are **design-only
  shortcuts**. The port's data seam should treat credentials as opaque and never
  store them client-side; real hashing/sessions belong to the future backend.
