# Project status & resume notes

_Last updated: 2026-12-05. Update this file when you pause work._

## Where things stand

| Area | State |
|---|---|
| Customer site | **Live** at https://smashers-arena.netlify.app (`main`). Real data in the production "Smashers App DB" sheet. It still runs the **previous** auth (phone + password, instant bookings) until the WhatsApp PR merges. |
| UI / experience | The teammate's client updates (PRs #9, #19, #20) are merged: session pricing, named tables, schedule, deals, closures, events by day, booking history, accounting sync. |
| **WhatsApp auth + payment** | **Rebuilt on top of current `main`** on branch `feature/whatsapp-v2` (supersedes `feature/whatsapp-booking` / PR #8). It is built and tested, and is **not merged** until the Meta setup is done and tested on staging. |
| Staging | `staging` branch → https://staging--smashers-arena.netlify.app (dev sheet, real-WhatsApp mode). Env scoped to `branch:staging`. |
| Meta | Business **approved** (2026-12-05). Webhook configured to staging. The owner is generating the permanent token. |

## Decisions (don't re-ask)
Spec: `docs/14-whatsapp-booking.md`; decision log: `docs/10-port-plan.md`.
- **Login = WhatsApp one-time code.** There are no passwords and no reset. New numbers give name + email (email stays required). "Keep me logged in" is on by default, with a 30-day cookie, because every login is a paid code.
- **Bookings:** a 10-minute `held` hold → bank-transfer screenshot → `awaiting` → staff tap **Confirm/Deny** on their personal WhatsApps → `confirmed`/`denied`. No answer within 15 min → **auto-confirm**.
- **Sender = 03707350426 via coexistence.** It stays in the Business app. Approvals go to `WHATSAPP_ADMIN_NUMBERS` (staff personal numbers; first tap wins).
- **The owner's rule (2026-12-05):** teammates own UI and experience, and **auth + payment follow docs/14**. Passwords and "pay at the arena" for bookings stay out.
- **Accounting sync:** a booking is a sale only **once confirmed** (WhatsApp tap, auto-confirm or staff); holds and payments awaiting approval are never posted.
- Event registrations still say "Pay at the arena". The WhatsApp payment flow covers table bookings only; **events are an open question for the owner**.
- Staging = the dedicated `staging` branch; PR previews stay demo-only.

## Owner to-dos (Meta side)
1. **Permanent token:** System User (Admin) with the app and the WhatsApp account assigned (full control) → Generate token, never expires, `whatsapp_business_messaging` + `whatsapp_business_management`. Regenerate it (the earlier one was partly visible in a screenshot).
2. **Connect 03707350426 by coexistence:** in "Add your WhatsApp phone number", choose the **connect existing WhatsApp Business app** option, **not** "Enter a new phone number". Then note the **Phone number ID**.
3. **Staff approver numbers** (personal WhatsApps).
4. **The 4 templates** from `docs/whatsapp-templates.md`.
5. **Netlify env, branch `staging`:** `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET` (secrets, entered by the owner in the UI), `WHATSAPP_PHONE_NUMBER_ID`.

## Resume checklist (agent)
1. `git fetch && git checkout feature/whatsapp-v2`, then read `docs/14-whatsapp-booking.md`.
2. Set `WHATSAPP_ADMIN_NUMBERS` for `branch:staging`:
   `npx netlify-cli env:set WHATSAPP_ADMIN_NUMBERS "<n1>,<n2>" --context branch:staging --force`.
3. Deploy to staging: `git push origin feature/whatsapp-v2:staging --force`, or POST the build hook (`STAGING_BUILD_HOOK`, kept locally, see below).
4. Real-number test on staging: the login code arrives → hold → upload → the staff phones get the review → Confirm → the customer gets the confirmation. Then try Deny, and an unanswered request (call `/api/cron/sweep` with `CRON_SECRET`, since scheduled functions don't run on branch deploys).
5. Go-live:
   - Set the production env: all `WHATSAPP_*` plus `CRON_SECRET`, `STAFF_PASSCODE`, and a new `WHATSAPP_VERIFY_TOKEN`.
   - Point the Meta webhook at `https://smashers-arena.netlify.app/api/whatsapp/webhook`.
   - Run `scripts/migrate-sheet.mts --write` against the **production** sheet (with the owner's go-ahead). It adds the teammate's pending columns, the WhatsApp booking columns and the bank Settings keys.
   - Fill in the bank details in the production Settings tab.
   - Mark the PR ready → CI → merge → check `/api/health` → run a test booking.

## Where secrets live (never commit or paste them)
| What | Where |
|---|---|
| Google service-account key | Owner: `~/.config/smashers/smashers-sheets-key.json`; others run `npm run setup:dev` |
| Staging verify token, cron secret, staff passcode, build hook | `~/.config/smashers/staging-secrets.txt` (owner's machine, chmod 600) and Netlify (write-only) |
| Production secrets | Netlify env, production context only |
| WhatsApp token / app secret | Meta dashboard → Netlify only |

## Other open items
- **Shared secrets in GCP Secret Manager (deferred, 2026-12-05):** needs billing linked on `smashers-arena` first; then store the WhatsApp token/app secret + staging/prod secrets there, grant Secret Accessor to deployers only, add `npm run secrets:pull`, document in CLAUDE.md. Netlify stays the runtime source.
- Staging has one staff approver in `WHATSAPP_ADMIN_NUMBERS` (Netlify only — personal numbers never go in the repo).
- Production has no `STAFF_PASSCODE` yet.
- Owner: enter the real Google rating, the bank details, and the content in the Settings tab.
- Accounting cut-over: the accountant moves to the App DB; the old workbook → "ARCHIVE".
- Sheets latency is about 1 s per call; a booking takes 2–5 s.
- UI review notes: `docs/11-observations.md`.
