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
| Create a booking | ✅¹ | ✅ | ✅ (walk-in, any customer) |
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

¹ **Guest booking:** a guest can complete a booking by entering name + phone in
the booking modal. If they also supply a password an account is created and they
are logged in. If the phone already has an account, they're told to log in first.

² **Customer cancel rule:** only bookings with `status !== 'cancelled'` **and**
`dateISO >= today` can be cancelled by the customer.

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
