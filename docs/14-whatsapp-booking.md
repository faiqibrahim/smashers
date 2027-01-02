# WhatsApp booking & payment approval

Decided 2026-12-02 (see [10-port-plan.md](./10-port-plan.md) "Decisions").
Bookings are **prepaid by bank transfer** and approved on **WhatsApp**.

**Update 2026-12-06 (client change list):** login is back to **phone +
password**; WhatsApp codes are used only to **verify the number at sign-up**
and for **forgot password**. League / Group Training registrations use the same
payment approval (without a hold). Customers can cancel confirmed bookings up to
**1 h 30 min** before the start and registrations until **the day before the
event** (2026-12-25; was 24 h), with a WhatsApp notice. Registration itself stays
open on the event day until the event starts. Details below.

## Flow

```
customer                      site / server                          staff phones (WHATSAPP_ADMIN_NUMBERS)
────────                      ─────────────                          ──────────────────────────────────
log in: phone + password ──▶ session (sign-up / reset: WhatsApp code)
pick slot, "Hold"        ──▶ booking status=held (10 min)  ← slot blocked for everyone
upload transfer screenshot ─▶ store screenshot, status=awaiting ──▶ 03707350426 sends image + details
                                                                      [Confirm] [Deny]
                              ◀── button tap (webhook) ────────────── tap
                              confirmed → WhatsApp to customer ✅
                              denied    → WhatsApp to customer (refund by staff, manually)
no tap within 15 min ──────▶ auto-confirm (decidedBy=auto) → WhatsApp to customer
no screenshot within 10 min ▶ status=expired, slot released
```

### Booking statuses
| Status | Meaning | Blocks the slot? |
|---|---|---|
| `held` | Slot reserved, waiting for the screenshot (`holdExpiresAt` = +10 min) | yes, until it expires |
| `awaiting` | Screenshot received, waiting for staff (`submittedAt`; auto-confirm at +15 min) | yes |
| `confirmed` | Paid and approved (`decidedBy`: `admin` / `auto` / `staff`) | yes |
| `denied` | Staff rejected the payment; refund by hand | no |
| `expired` | No screenshot in 10 min | no |
| `cancelled` / `no-show` | As before | no |

Expiry and auto-confirm are applied **lazily on every read** (so the grid is
always right) and **persisted by a sweep every minute** (Netlify scheduled
function → `/api/cron/sweep`), which also sends the WhatsApp notifications.

### Identity & login (since 2026-12-06)
- **Log in = phone number + password** (scrypt hash in Customers
  `passwordHash`). No WhatsApp message is sent for a normal login.
- **Sign up** = the production form (first name, last name, phone, email,
  password + **confirm password**, ≥ 6 characters) → a 6-digit code is sent to
  that number on WhatsApp → enter it → account created and logged in. A number
  that already has an account can't register again (the form warns as soon as
  the phone field loses focus; the server refuses too). Walk-ins and imported
  customers aren't accounts, so their numbers can sign up (exact-name matching
  against imported customers still applies, docs/13).
- **Forgot password** = registered phone → code on WhatsApp → verify → new
  password + confirm → logged in. (A signed 15-minute cookie links the verified
  code to the new-password step.)
- Accounts created during the WhatsApp-code-only period have no password: login
  tells them to use Forgot password.
- **Profile** (account window → Profile tab): customers edit their first/last
  name and email; the phone is read-only (it's the login and WhatsApp number —
  staff change it in the sheet). Change password needs the current password; a
  "Forgot your current password?" link opens the reset flow. Past bookings keep
  the name they were made with.
- Codes (`login_code` template) are valid 10 minutes, single use, 5 attempts, and
  separate per purpose (a sign-up code can't reset a password). Sends are
  rate-limited per number (3 per 15 min) and per IP, because every message costs money.
- Only Pakistani mobile numbers (`03XXXXXXXXX` / `+92 3…`) are accepted.

### IP protection (since 2026-12-07)
Every paid WhatsApp message costs money, so actions that send one are counted
per connection (IP, from Netlify's `x-nf-client-connection-ip`). Going over a
limit **blocks that IP from all of them for 1 hour** (`IP_LIMITS`,
`IP_BLOCK_MS` in `service.ts`; counters in storage under `rate/ip/…`, blocks
under `block/ip/…`):

| Action | Per IP | Window |
|---|---|---|
| Send a sign-up / reset code | 5 | 15 min (plus 3 per phone per 15 min) |
| Upload a booking payment screenshot | 10 | 1 hour |
| League / Group Training registration | 10 | 1 hour |
| Wrong password at login | 10 | 15 min (correct logins don't count) |
| Change a booking (sends `booking_changed`) | 10 | 1 hour |

A blocked IP sees "Too many requests from your network. Please try again in
about N minutes." Staff actions aren't limited.

**Club-wide daily cap on codes (client, 2026-12-25).** The per-IP and per-phone
limits don't stop a bot that uses many networks and many numbers at once, and
the code is the only message a stranger can trigger without an account. So the
whole site sends at most Settings `dailyCodeLimit` (default **200**) sign-up /
reset codes per arena day, counted in storage under `rate/global/codes/<date>`.
After that, everyone gets "Sign-up codes are busy right now — please try again
later, or WhatsApp us." (`busy`, HTTP 429) until the next day, and the Netlify
function log records the moment it was hit (once). Worst case ≈ 200 × ~$0.015
a day.

**Club-wide daily cap on all messages + per-customer payments (client,
2026-12-25).** A bot that made accounts could still flood staff with fake
payment screenshots (each review = one message per staff number). So:
- Settings `dailyMessageLimit` (default **1,000**) caps every WhatsApp message
  per arena day (`rate/global/messages/<date>`; the sender is wrapped in
  `service.ts`, a review costs `staffCount`). New codes and new payment
  screenshots (bookings and registrations) are refused with `busy` (429)
  before anything is stored once the budget can't cover them; any other
  message over the budget is skipped and logged once.
- Settings `dailyPaymentsPerCustomer` (default **3**): payment screenshots per
  customer per arena day, bookings + registrations together
  (`too-many-payments`, 429). Staff aren't limited.

Recommended backstop: a monthly spending limit in Meta Business billing.

### Cancellation (since 2026-12-06)
- **Bookings:** a confirmed booking can be cancelled online until Settings
  `cancelCutoff` minutes before the start (default **90** = 1 h 30 min). Inside
  that window the Cancel button opens a "Cancellation not allowed" popup. A
  cancellation sends `booking_cancelled` (refund within up to 3 days; staff
  refund by hand). An unpaid hold can be released any time (no message); a
  payment awaiting approval goes through staff.
- **Registrations (client, 2026-12-25):** customers can **register** for an
  event day any time until it starts — on the day itself too. Pending or
  confirmed registrations can be **cancelled until the day before** the first
  registered day (Pakistan calendar date); on the event day the Cancel button
  explains it's too late. Applies to the Ranking League, Group Training and every
  other event. The customer gets `registration_cancelled`.
- **Which WhatsApp texts:** the club's own League / Group Training / Cup
  templates for the regular weekend sessions; any other event — including a
  dated one-off league — gets the general `registration_*` texts with its own
  name, days and time (Events `whatsapp` column overrides; docs/13).

### Changing a booking (since 2026-12-21)
My bookings → **Change** on a **confirmed** upcoming booking, until the same
`cancelCutoff` (1 h 30 min) before its current start. The customer picks a new
day (next 14 days), a half-hour start time and table(s). The booking keeps its
**length, session type and number of tables**, so the price and the payment
stay exactly the same (`changeBooking` in `service.ts`; choices from
`lib/changeBooking.ts`; UI `ChangeBookingDialog.tsx`). The row is updated in
place with `changedAt` + `changedFrom` (what it was before) and the customer
gets `booking_changed`. A longer/shorter booking or another session type =
cancel and book again. Held / awaiting bookings can't be changed.

### Two people booking the same slot at once (since 2026-12-21)
The sheet has no locks, so two customers can pass the "is it free?" check in
the same second. After writing, the server reads the Bookings tab again; if an
**earlier row** now takes the same table at that time, the later booking gives
way (its row is marked `expired`, the customer sees "someone booked that slot a
moment before you"). A change that loses the same race is put back where it
was. This happens before anyone pays (`lostRace` in `service.ts`).

### League / Group Training registrations (since 2026-12-06)
Pick days → transfer the total → attach the screenshot → submit → `awaiting`
(holds the place; **no 10-minute hold, no auto-confirm**) → staff get
`registration_review` (image + Confirm/Deny; button payload `confirm:r…`) →
`confirmed` (`registration_confirmed`, 24-hour cancellation note; the sale is
posted to the books now) or `denied` (`registration_denied`, place released).
Free days (fee 0) and registrations staff enter are confirmed straight away.

### Booking grid
Other customers' unpaid holds show as an amber **On hold** bar with a live
"frees in MM:SS" countdown (the slot frees itself when it reaches zero);
payments awaiting approval show **Pending**; confirmed bookings show the name.
The list API exposes `holdExpiresAt` for holds (no phone, no amount).

### Screenshots
Stored privately in **Netlify Blobs** (filesystem folder `.data/` in local dev).
Max 5 MB, images only (JPEG/PNG/WebP/HEIC). Staff open them via a signed link
in the Bookings row (`screenshot` column). They're never public.

## WhatsApp (Meta Cloud API)

**Sender = the main Smashers number 03707350426 via "coexistence"**: it stays in
the WhatsApp Business app on the phone *and* is connected to the Cloud API, so
customers hear from the number they know, and API messages also appear in the
app. (Decided 2026-12-02 instead of buying a SIM for a separate bot number.)
Because a number can't message itself, payment reviews go to **staff personal
WhatsApp numbers** (`WHATSAPP_ADMIN_NUMBERS`). It sends:

| Template (category) | To | Content |
|---|---|---|
| `login_code` (authentication) | customer | sign-up / forgot-password code: "{{1}} is your verification code." + copy-code button |
| `payment_review` (utility) | each staff approver number | header **image** (screenshot); body: name, WhatsApp no., table(s), date/time, amount, ref; quick-reply buttons **Confirm** / **Deny** |
| `booking_confirmed` (utility) | customer | table(s), date/time, ref — "see you at the arena" |
| `booking_denied` (utility) | customer | ref — "we couldn't verify your payment; we'll contact you about the refund" |
| `booking_cancelled` (utility) | customer | table(s), date/time, ref — refund within up to 3 days |
| `registration_review` (utility) | each staff approver number | image + name, WhatsApp no., event, days/time, amount, ref; **Confirm** / **Deny** |
| `registration_confirmed` / `registration_denied` / `registration_cancelled` (utility) | customer | event, days/time, ref (confirmed carries the 24-hour note) |

`booking_confirmed`'s text now carries the cancellation note (a text-only edit
in Meta). Templates 5–9 are new: create them before go-live
(`docs/whatsapp-templates.md`).

Button taps arrive at `POST /api/whatsapp/webhook` (signature-checked with the
app secret). Each button carries the booking or registration id (`b…` / `r…`),
and a tap on an already-decided one does nothing, so it's idempotent. Staff
review messages are sent **after** the customer's upload request has answered
(the image upload to WhatsApp can take seconds; keeping the request open hit the
host's time limit and showed "Something went wrong"). Screenshots are shrunk in
the browser before upload (≤ 1800 px JPEG).

**Dev mode:** without WhatsApp credentials, messages go to a local **outbox**
(server log + `GET /api/dev/outbox`). Button taps can be simulated with
`POST /api/dev/outbox/tap`, and login codes are printed instead of sent. Dev mode
is disabled in production.

### Env vars
| Var | What |
|---|---|
| `WHATSAPP_TOKEN` | Permanent System User access token (Meta Business settings) |
| `WHATSAPP_PHONE_NUMBER_ID` | The id of 03707350426 on the Cloud API (WhatsApp Manager → API setup) |
| `WHATSAPP_APP_SECRET` | Meta app secret (verifies webhook signatures) |
| `WHATSAPP_VERIFY_TOKEN` | Any random string; entered when registering the webhook |
| `WHATSAPP_ADMIN_NUMBERS` | Staff **personal** WhatsApp numbers (comma-separated) that receive Confirm/Deny; first tap wins |
| `CRON_SECRET` | Protects `/api/cron/sweep` |

## Owner setup checklist (Meta) — one-time
1. **No new SIM.** The main number 03707350426 is connected by *coexistence*
   (step 4); keep the WhatsApp Business app on that phone up to date.
2. **Meta Business account**: https://business.facebook.com. Use the Smashers
   business details; business verification raises limits later.
3. **Developer app**: https://developers.facebook.com → Create app → type
   *Business* → add the **WhatsApp** product → link the business account.
4. **Connect 03707350426 by coexistence:** in the app's WhatsApp "Add your
   WhatsApp phone number" flow, choose the option to **connect an existing
   WhatsApp Business app** number (not "enter a new phone number", because that
   would move it off the app). Confirm with the QR code or code shown in the
   Business app on the phone. Meta then syncs contacts and chat history (up to
   6 months). If the option isn't offered for this app or country, Meta only
   provides coexistence through its Embedded Signup flow, which the agent can
   build as a one-page tool.
5. **Permanent token**: Business settings → System users → add an admin system
   user → assign the app + WhatsApp account → Generate token with
   `whatsapp_business_messaging` and `whatsapp_business_management`.
6. **Payment method** on the WhatsApp account (Meta bills per message; roughly
   $0.015 per utility/auth message in Pakistan, so about $0.03–0.05 per booking).
7. **Templates**: create the four above in WhatsApp Manager → Message templates
   (exact texts are in `docs/whatsapp-templates.md`, added with the build). They're
   approved in minutes to hours.
8. **Webhook**: App → WhatsApp → Configuration → Callback URL
   `https://smashers-arena.netlify.app/api/whatsapp/webhook`, verify token =
   `WHATSAPP_VERIFY_TOKEN`; subscribe to **messages**.
9. Give the values for the env vars above to whoever sets Netlify env
   (production context only).

## Testing with real numbers (staging)

**Staging = the `staging` branch → https://staging--smashers-arena.netlify.app**
(decided 2026-12-02, option B). Netlify builds *only* that branch with real
WhatsApp, using env values scoped to the `branch:staging` context: the **dev
sheet**, `NEXT_PUBLIC_DATA_BACKEND=sheets`, its own `SESSION_SECRET`,
`STAFF_PASSCODE`, `WHATSAPP_VERIFY_TOKEN`, `CRON_SECRET`. PR Deploy Previews
stay demo-only, and production is untouched. To test a branch, push it to
staging (`git push origin <branch>:staging --force`); a build hook
("staging redeploy") rebuilds it without a push.

The owner adds the Meta values to **branch:staging** in Netlify (UI →
Environment variables → each variable → "Branch deploys"/specific branch
`staging`): `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`,
`WHATSAPP_ADMIN_NUMBERS` (staff personal numbers).

Then:
1. Webhook: App → WhatsApp → **Configuration** → Callback URL
   `https://staging--smashers-arena.netlify.app/api/whatsapp/webhook`, Verify
   token = staging `WHATSAPP_VERIFY_TOKEN` → Verify and save → subscribe
   **messages**. (One callback URL per app: switch it to production at launch.)
2. Rebuild staging, then on a phone: log in (code arrives on WhatsApp from
   03707350426) → hold a slot → upload a screenshot → the staff phones get the
   review → tap **Confirm** → the customer gets the confirmation. Also try
   **Deny** and an unanswered request. Scheduled functions don't run on branch
   deploys: the auto-confirm *status* still applies on read, but its WhatsApp
   only goes out when `/api/cron/sweep` is called with `CRON_SECRET`.

**Production:** with 03707350426 connected by coexistence (checklist step 4):
display name approval → payment method → business verification for higher
limits → set the production env vars (incl. `WHATSAPP_ADMIN_NUMBERS`) → point
the webhook at `https://smashers-arena.netlify.app/api/whatsapp/webhook` →
merge the PR.
