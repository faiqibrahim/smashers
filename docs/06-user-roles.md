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
| See **who** booked a slot on the grid (names on the bars)⁴ | ❌ | own only | ✅ |
| Discounts (deals, promo codes, personal %, membership) | — | ✅ (server-applied) | sets them in the sheet |
| Create a booking | ❌¹ | ✅ | ✅ (walk-in, any customer) |
| See **my** bookings (upcoming/past) | ❌ | ✅ | — |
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

² **Customer cancel rule:** only bookings with `status !== 'cancelled'` **and**
`dateISO >= today` can be cancelled by the customer.

⁴ **Booking chart names (2026-12-05):** every booking shows as a coloured bar
over its full time. Guests and other customers see "Booked" + the time (the
API redacts names for non-staff); a customer sees their own as "You"; staff
unlock names on a device with the footer "Staff" link (passcode in env,
12-hour httpOnly cookie).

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
