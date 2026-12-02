# WhatsApp booking & payment approval

Decided 2026-12-02 (see [10-port-plan.md](./10-port-plan.md) "Decisions").
Bookings are **prepaid by bank transfer** and approved on **WhatsApp**.

## Flow

```
customer                      site / server                          Smashers Business WhatsApp (staff)
────────                      ─────────────                          ──────────────────────────────────
log in with WhatsApp code ──▶ verify code → session
pick slot, "Hold"        ──▶ booking status=held (10 min)  ← slot blocked for everyone
upload transfer screenshot ─▶ store screenshot, status=awaiting ──▶ bot sends image + details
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

### Identity & login
- Customers sign in with their **WhatsApp number + a 6-digit code sent on
  WhatsApp** (authentication template). No passwords; the `passwordHash` column
  is no longer used. First sign-in asks for the name, and exact-name matching
  against imported customers still applies (docs/13).
- Codes are valid 10 minutes and allow 5 attempts. Sends are rate-limited per number
  (3 per 15 min) and per IP, because every message costs money.
- Only Pakistani mobile numbers (`03XXXXXXXXX` / `+92 3…`) are accepted.

### Screenshots
Stored privately in **Netlify Blobs** (filesystem folder `.data/` in local dev).
Max 5 MB, images only (JPEG/PNG/WebP/HEIC). Staff open them via a signed link
in the Bookings row (`screenshot` column). They're never public.

## WhatsApp (Meta Cloud API)

The **bot number** is a new number on the WhatsApp Cloud API. It sends:

| Template (category) | To | Content |
|---|---|---|
| `login_code` (authentication) | customer | "{{1}} is your verification code." + copy-code button |
| `payment_review` (utility) | Smashers Business WhatsApp | header **image** (screenshot); body: name, WhatsApp no., table(s), date/time, amount, ref; quick-reply buttons **Confirm** / **Deny** |
| `booking_confirmed` (utility) | customer | table(s), date/time, ref — "see you at the arena" |
| `booking_denied` (utility) | customer | ref — "we couldn't verify your payment; we'll contact you about the refund" |

Button taps arrive at `POST /api/whatsapp/webhook` (signature-checked with the
app secret). Each button carries the booking id, and a tap on an already-decided
booking does nothing, so it's idempotent.

**Dev mode:** without WhatsApp credentials, messages go to a local **outbox**
(server log + `GET /api/dev/outbox`). Button taps can be simulated with
`POST /api/dev/outbox/tap`, and login codes are printed instead of sent. Dev mode
is disabled in production.

### Env vars
| Var | What |
|---|---|
| `WHATSAPP_TOKEN` | Permanent System User access token (Meta Business settings) |
| `WHATSAPP_PHONE_NUMBER_ID` | The bot number's id (WhatsApp Manager → API setup) |
| `WHATSAPP_APP_SECRET` | Meta app secret (verifies webhook signatures) |
| `WHATSAPP_VERIFY_TOKEN` | Any random string; entered when registering the webhook |
| `WHATSAPP_ADMIN_NUMBER` | The Smashers Business WhatsApp number that receives approvals |
| `CRON_SECRET` | Protects `/api/cron/sweep` |

## Owner setup checklist (Meta) — one-time
1. **Get a new SIM/number** for the bot. It must not be registered on any WhatsApp
   app; it only needs to receive one SMS or call for verification.
2. **Meta Business account**: https://business.facebook.com. Use the Smashers
   business details; business verification raises limits later.
3. **Developer app**: https://developers.facebook.com → Create app → type
   *Business* → add the **WhatsApp** product → link the business account.
4. **Add the bot number**: WhatsApp Manager → Phone numbers → Add. Verify it by SMS,
   and set the display name "Smashers Arena" (Meta reviews it).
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

Before production, the flow is tested on a **staging** site: the PR's Netlify
Deploy Preview (`https://deploy-preview-<PR#>--smashers-arena.netlify.app`)
configured with the **dev sheet** and real WhatsApp credentials. Production is
untouched.

1. **Use Meta's free test number first.** In the developer app go to
   WhatsApp → **API Setup**. Meta provides a test sender number and a temporary
   token. It can message up to **5 verified recipients**; add and verify (code
   via WhatsApp) **03707350426** (the Smashers Business WhatsApp, which receives
   approvals) and the personal numbers you'll test as customers.
2. Create the 4 templates (docs/whatsapp-templates.md) on that WhatsApp account.
3. Set the staging env (Netlify → Environment variables, **Deploy Previews**
   context): `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`
   (secrets, entered by the owner in the Netlify UI), plus the values the agent
   prepares: dev-sheet Google vars, `NEXT_PUBLIC_DATA_BACKEND=sheets`,
   `SESSION_SECRET`, `STAFF_PASSCODE`, `WHATSAPP_ADMIN_NUMBER=03707350426`,
   `WHATSAPP_VERIFY_TOKEN`, `CRON_SECRET`.
4. Webhook: App → WhatsApp → **Configuration** → Callback URL
   `https://deploy-preview-<PR#>--smashers-arena.netlify.app/api/whatsapp/webhook`,
   Verify token = staging `WHATSAPP_VERIFY_TOKEN` → Verify and save →
   subscribe **messages**.
5. Redeploy the preview, then on a phone in the recipient list: log in (code
   arrives on WhatsApp) → hold a slot → upload a screenshot → 03707350426
   receives the review → tap **Confirm** → the customer gets the confirmation.
   Also try **Deny** and an unanswered request. Scheduled functions don't run
   on previews, so the auto-confirm *status* still happens on read, but its
   WhatsApp notification only goes out when `/api/cron/sweep` is called (curl it
   with `CRON_SECRET`).

**Production:** add the real bot number to the same WhatsApp account (a new SIM
that isn't registered on any WhatsApp app). Then: display name approval →
payment method → business verification for higher limits → set the production
env vars → point the webhook at
`https://smashers-arena.netlify.app/api/whatsapp/webhook` → merge the PR.
