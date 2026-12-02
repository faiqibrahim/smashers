# Project status & resume notes

_Last updated: 2026-12-02 (end of session). Update this file when you pause work._

## Where things stand

| Area | State |
|---|---|
| Customer site | **Live** on https://smashers-arena.netlify.app (`main`), real data in the production "Smashers App DB" sheet. Production still runs the **previous** flow (phone + password login, instant bookings) until PR #8 merges. |
| Backend | Google Sheets via Next.js API routes. Production sheet = single source of truth (app tabs + accounting books copied in). |
| **WhatsApp booking flow** | **Built, tested, NOT merged.** Draft PR **#8**, branch `feature/whatsapp-booking`. Waiting on **Meta business verification** (in review as of 2026-12-02). |
| Staging | `staging` branch → https://staging--smashers-arena.netlify.app (dev sheet, real-WhatsApp mode). Deployed at `34fa481`, health OK, webhook handshake OK. Login returns 503 until the WhatsApp creds are added (expected). |
| Staff portal | Placeholder (Phase 5 not started); staff API endpoints exist. |

## ⚠️ Parallel work to reconcile first
**PR #9** (Yousuf, branch `feature/client-updates`, opened 2026-12-02): "Client
update: session pricing, daily hours, named tables, live schedule; drop staff
portal". It is +2099/−1122 across 51 files, and **19 files overlap with PR #8**,
including `types/index.ts`, `lib/config.ts`, `lib/events.ts`,
`server/service.ts`, `server/codec.ts`, `BookingModal`, `AccountModal`,
`BookingSection/Summary`, `localAdapter`, `scripts/init-sheet.mts`, docs and
CLAUDE.md. It also adds its own sheet migration (`scripts/migrate-sheet.mts`).
**Suggested order:** review and merge #9 first (client-requested product
changes), then rebase #8 onto `main` and resolve the conflicts. The WhatsApp
hold/payment states have to fit #9's session pricing, named tables and
schedule. Run both sheet migrations on dev, then on production. Agree on the order with
the owner and Yousuf before merging either.

## WhatsApp flow: decisions (don't re-ask)
Full spec: `docs/14-whatsapp-booking.md`; decisions in `docs/10-port-plan.md`.
- **Sender = main number 03707350426 via coexistence.** It stays in the WhatsApp Business app; the owner declined a new SIM.
- **Confirm/Deny go to staff personal numbers** (`WHATSAPP_ADMIN_NUMBERS`, comma-separated). First tap wins.
- 10-min hold → screenshot upload → awaiting → staff decide; **auto-confirm after 15 min** without an answer.
- Login = WhatsApp one-time code; passwords and guest bookings removed.
- Staging = dedicated `staging` branch (option B); PR previews stay demo-only.

## Blocked on the owner (Meta side)
1. **Meta business verification**: in review. Resume when approved.
2. **Connect 03707350426 by coexistence.** In the developer app → WhatsApp → "Add your WhatsApp phone number", use the **"connect existing WhatsApp Business app"** option. **Not** "Enter a new phone number" (that would take it off the app). If the option isn't offered, build a one-page **Embedded Signup** tool (FB JS SDK, `featureType: whatsapp_business_app_onboarding`); the app already has "Facebook Login for Business".
3. **Staff approver numbers**: the owner still has to provide them (personal WhatsApps, not 03707350426).
4. **Create the 4 templates** exactly as in `docs/whatsapp-templates.md`.
5. **Netlify env for `branch:staging`**, entered by the owner in the UI: `WHATSAPP_TOKEN` (permanent token, already generated, regenerate it as a precaution because part of it appeared in a screenshot), `WHATSAPP_APP_SECRET`, `WHATSAPP_PHONE_NUMBER_ID`.
6. **Meta webhook** (App → WhatsApp → Configuration): callback
   `https://staging--smashers-arena.netlify.app/api/whatsapp/webhook`, verify
   token = staging `WHATSAPP_VERIFY_TOKEN` (local copy below) → subscribe **messages**.

Already done on Meta: app "Smashers" created (use case "Connect with customers
through WhatsApp"), payment method added, business email verified, permanent
token generated.

## Resume checklist (agent)
1. `git fetch && git checkout feature/whatsapp-booking` (draft PR #8). Read `docs/14-whatsapp-booking.md`.
2. Set `WHATSAPP_ADMIN_NUMBERS` for `branch:staging` once the owner gives the numbers:
   `npx netlify-cli env:set WHATSAPP_ADMIN_NUMBERS "<n1>,<n2>" --context branch:staging --force`.
3. Rebuild staging: `git push origin feature/whatsapp-booking:staging`, or POST the build hook (`STAGING_BUILD_HOOK`, local copy below).
4. Real-number test on staging: login code arrives → hold → upload → staff phones get the review → Confirm → customer confirmation; also Deny; also unanswered (call `/api/cron/sweep` with `CRON_SECRET`, since scheduled functions don't run on branch deploys).
5. Go-live:
   - Set the production env: all `WHATSAPP_*` plus `CRON_SECRET`, `STAFF_PASSCODE`, and `WHATSAPP_VERIFY_TOKEN` (new value).
   - Point the Meta webhook at `https://smashers-arena.netlify.app/api/whatsapp/webhook`.
   - Run `scripts/init-sheet.mts --format-only` against the **production** sheet (adds the Bookings columns and bank Settings rows).
   - Fill in the bank details in the production Settings tab.
   - Mark PR #8 ready → CI → merge → check `/api/health` and run a test booking.

## Where secrets live (never commit or paste them)
| What | Where |
|---|---|
| Google service-account key | `~/.config/smashers/smashers-sheets-key.json` (owner's machine); others run `npm run setup:dev` |
| Staging verify token, cron secret, staff passcode, build hook | `~/.config/smashers/staging-secrets.txt` (owner's machine, chmod 600). Also in Netlify (write-only). If lost: generate new ones, set them in Netlify (`branch:staging`) and in Meta. |
| Production secrets | Netlify env, production context only |
| WhatsApp token / app secret | Meta dashboard → Netlify only |

## Other open items (not blocking)
- Production has no `STAFF_PASSCODE` yet, so the staff gate can't unlock (fine until Phase 5).
- Placeholder content in the production Settings/Events tabs (contact, July events). Add the bank details there before go-live.
- Accounting cut-over: the accountant should move to the App DB; rename the old workbook to "ARCHIVE".
- `smash123` still ships in the client bundle via `DEFAULT_CONFIG` (harmless; the server only accepts the env passcode).
- Sheets latency is about 1 s per call. Bookings take 2–5 s.
- UI review items in `docs/11-observations.md`: mobile header and hero, day picker at 360px, nav at exactly 820px, grid re-selecting after cancel, past slots still shown today.
- Customer replies to 03707350426 land in the Business app only. The API ignores them.
