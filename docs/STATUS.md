# Project status & resume notes

_Last updated: 2026-12-25. Update this file when you pause work._

## Where things stand

| Area | State |
|---|---|
| Production | https://smashers-arena.netlify.app (`main`). It still runs the **previous** auth (phone + password, instant bookings) until PR #22 merges. |
| **WhatsApp auth + booking payment** | **PR #22** (`feature/whatsapp-v2`, draft). Built on the current `main`. **Verified on staging with real phones.** Held for go-live on purpose: the owner wants to move it to production together with the teammate's PR work. |
| Staging | `staging` branch → https://staging--smashers-arena.netlify.app. Dev sheet + **real WhatsApp**; all env is set (scoped to `branch:staging`). `/api/health?deep=1` is all green. |
| Meta | Business approved. 03707350426 is on the Cloud API **by coexistence** (still in the Business app). System-user token (never expires). The Smashers app is subscribed to the WhatsApp account. **Templates (2026-12-20):** the club wrote its own (incl. League / Group Training / Cup ones) and the code now matches them; 4 generic `registration_*` ones were created via the API. List + variable order: `docs/whatsapp-templates.md`. |

## Verified 2026-12-05 (staging, real numbers)
- A login code was delivered to a real phone in about 2.4 s; sign-up works.
- The staff review was delivered with the screenshot and Confirm/Deny; the tap reached staging (signed webhook) and the customer got the confirmation.
- Webhook: a correctly signed event → 200; a forged signature → 403.
- Tests: 232 pass; typecheck, lint and build are clean. Playwright at 1440 / 393 / 360 px with no console errors.
- Fixed along the way: Netlify Blobs hangs when reading a **missing** key, so `storage.ts` checks existence with `list` first. Storage and WhatsApp calls now time out instead of hanging.

## Decisions (don't re-ask)
Spec: `docs/14-whatsapp-booking.md`; decision log: `docs/10-port-plan.md`.
- **Login = phone + password** (since 2026-12-06; the WhatsApp-code-only login of 2026-12-05 is gone). A WhatsApp code only verifies the number at **sign-up** and for **forgot password**. "Keep me logged in" is on by default (30 days).
- **Bookings:** a 10-min hold → screenshot → staff Confirm/Deny on their personal WhatsApps (`WHATSAPP_ADMIN_NUMBERS`, first tap wins). **No answer in 15 min → auto-confirm.** Deny → manual refund.
- **Sender = 03707350426 via coexistence.**
- **Ownership:** teammates own UI and experience; auth + payment follow docs/14. Passwords and "pay at the arena" for bookings stay out.
- **Accounting sync:** a booking is a sale only once confirmed (tap, auto-confirm or staff).
- **Event registrations** use the same screenshot → staff Confirm/Deny flow (no hold, no auto-confirm) — decided 2026-12-06.
- **Registrations (2026-12-25):** register until the event starts (event day included); cancel until the day before.
- **League results** are typed by staff in the Leagues / League Results tabs; points are the club's own (no automatic awarding).
- **Profile photos** go to the club's Google Drive through the owner's one-time permission (`drive.file`); app storage until then.
- **BRV** dated the day the payment is confirmed; a cancellation reverses the SJV and refunds the BRV (JV).

## Working on PR #22 (e.g. Yousuf)
1. **Get set up:** `git fetch && git checkout feature/whatsapp-v2`, then `nvm use && npm ci`, then `npm run setup:dev`. `.env.local` is then pointed at the **dev** sheet with **simulated WhatsApp** (`DEV_OUTBOX=1`): login codes show on screen, messages go to `GET /api/dev/outbox`, and a staff tap is `POST /api/dev/outbox/tap {"payload":"confirm:<bookingId>"}`. You need no Meta secrets locally.
2. **Read** CLAUDE.md "WhatsApp auth + booking payment — code map" and `docs/14-whatsapp-booking.md`.
3. **Merge order with your own PR work:** rebase `feature/whatsapp-v2` on `main` after your PRs merge, or merge your work into it. Keep the auth and payment code paths as they are. UI changes are yours.
4. **To test with real phones:** deploy the branch to staging with `git push origin feature/whatsapp-v2:staging --force`. Agree with the owner first, because staging is shared. The staging env is already set; you can't see its secrets (Netlify Reviewer role), and you don't need to.
5. **Never commit** personal phone numbers, tokens or the app secret. Staff numbers live only in the Netlify env.
6. Keep `npm test`, typecheck, lint and build green, and do the visual check from CLAUDE.md for UI changes.

## Client change list (2026-12-06, on `feature/whatsapp-v2`)
Done in code (tests, typecheck, lint, build green; demo-mode Playwright run at
1440 / 393 / 360 px, no console errors):
1. Login = phone + password again; WhatsApp code only at sign-up and forgot password.
2–3. Sign-up keeps the production form (first/last name, phone, email, password)
   + **Confirm password**; a registered number is refused (warned on blur and by the server).
4–5. Forgot password = phone → WhatsApp code → verify → new password + confirm.
6. "Something went wrong" on a later payment upload: the server logic works
   (unit test: confirmed 11 PM booking, then a 12:30 AM one, paid fine); the
   likely cause is Netlify's request limits (size / time), so screenshots are now
   shrunk in the browser and the staff WhatsApp review is sent after the reply.
   Re-test on staging with a real phone screenshot.
7. Promo code field has "← Back".
8. Grid: other people's unpaid holds = amber "On hold" + live countdown; frees
   itself at zero; awaiting = "Pending".
9. Cancellation: confirmed bookings ≥ 1 h 30 min before (`cancelCutoff` default
   90), popups for "not allowed" / confirm / done, WhatsApp `booking_cancelled`
   (refund within 3 days); confirmation text carries the policy.
10. Student-discount note on the booking window (informational; ID checked at the club).
11. League / Group Training: screenshot → pending (no hold, no auto-confirm) →
   staff Confirm/Deny → WhatsApp; cancel ≥ 24 h before.
12. Grid opens at the current time (today), earlier slots by scrolling up.
13. Promo codes were already managed in the Deals tab; now with specific errors
   (unknown / inactive / expired / not valid for this booking).

**Before go-live, additionally:** check all templates in
`docs/whatsapp-templates.md` show APPROVED in WhatsApp Manager; the production sheet's
Settings `cancelCutoff` must be **90** (the migrate script doesn't change an
existing value); `migrate-sheet.mts` adds the new Registrations columns, Bookings `changedAt`/`changedFrom`, Settings `bankIban`/`bankQr` and the Images tab. Move the IBAN into `bankIban` (or keep a row named `iban`).

## Client list 2026-12-25 (on `feature/whatsapp-v2`)
Done in code (tests, typecheck, lint, build green):
1. **Posters:** every site image (event cards, offers strip, gallery) is a 4:5 portrait poster, shown whole (blurred fill around other shapes).
2. **Mobile scroll:** the account window's History / Upcoming lists no longer trap the finger on phones (no inner scroll boxes there); the live list hands the scroll on to the page.
3–4. **Rankings page** `/leagues`: Top 5 (photos), overall ranking (points added up across all leagues), previous leagues → full standings. Data: new **Leagues** + **League Results** tabs (docs/13 "Leagues & rankings").
5. **Per-event registration:** the register window shows the selected event's own date/day, time, fee and description; a repeated Events `id` no longer mixes two events (becomes `-2`); a dated one-off league gets the general WhatsApp texts with its own name/days/time (Events `whatsapp` column overrides).
6. **Profile photos:** Profile tab → upload / change / remove; shown in rankings + standings. Saved to Drive once set up (docs/13 "Profile photos" — **needs the owner's one-time sign-in**), app storage until then.
7. **Registered status per event:** old undated registrations no longer count as "Registered" for every future day; each event keeps its own state.
8. **Registration open until the start, cancel until the day before** (leagues + Group Training).
9. **BRV** with every online-paid SJV (Settings `receiptAccount` = the bank's Chart of Accounts name), linked by SJV number + booking/registration id, never duplicated; refunds reverse it.
10. **Financial years:** entries go to their own date's July–June journal; the first entry from 1 July creates the new `General Entries` tab from last year's layout.

**Before go-live, additionally:** run `migrate-sheet.mts` (adds the Leagues / League Results tabs, Customers `photo`, Bookings/Registrations `receipt`/`refund`, Events `whatsapp`, Settings `receiptAccount`); owner fills `receiptAccount`; owner gives the Drive permission (docs/13 "Profile photos") and the Drive env vars go to Netlify; edit any WhatsApp template that still says "within 24 hours" (docs/whatsapp-templates.md); check the production Events tab for repeated ids.

## Go-live checklist (production)
1. The owner says go. Merge or rebase the teammate's work first, and get CI green.
2. **Netlify production env**, which the owner or an agent copies from staging/Meta (never paste values into chat or the repo):
   - `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_PHONE_NUMBER_ID=694061513793944`
   - `WHATSAPP_ADMIN_NUMBERS` (staff numbers)
   - new `WHATSAPP_VERIFY_TOKEN`, `CRON_SECRET`, `STAFF_PASSCODE`
   - **Email alerts** (optional, free): `RESEND_API_KEY` (resend.com account → API Keys, "Sending access") + `ALERT_EMAIL` (the Resend account's own email, or several separated by commas once a domain is verified there; then also `ALERT_FROM`). Production context only. Sends at most 20 a day, the same problem at most every 30 min (`src/server/alerts.ts`).
3. **Meta webhook:** App → WhatsApp → Configuration → callback `https://smashers-arena.netlify.app/api/whatsapp/webhook` + the production verify token. Then staging stops receiving taps (one URL per app).
4. **Production sheet:** run `node --env-file=.env.local scripts/migrate-sheet.mts` with `GOOGLE_SHEETS_ID=<prod id>`, dry run first, then `--write` (the owner's go-ahead). It adds the teammate's pending columns, the WhatsApp booking columns, the bank Settings keys, the **Images** tab and the Events `image` column (site photos: the Drive folder "Smashers images" must be shared with the service account as Viewer — docs/13 "Photos"). Then the owner fills in `bankName`, `bankAccountTitle`, `bankAccountNumber` in Settings.
5. Mark PR #22 ready → CI → merge → `https://smashers-arena.netlify.app/api/health?deep=1` all green → one real booking end to end.

## Where secrets live (never commit or paste them)
| What | Where |
|---|---|
| Google service-account key | Owner: `~/.config/smashers/smashers-sheets-key.json`; others run `npm run setup:dev` |
| WhatsApp token / app secret | Meta dashboard → Netlify (`branch:staging` now; production at go-live). Owner's `.env.local` holds copies (token as `WHATSAPP_SECRET`) |
| Staging verify token, cron secret, staff passcode, build hook | `~/.config/smashers/staging-secrets.txt` (owner's machine, chmod 600) and Netlify (write-only) |
| Staff approver numbers | Netlify env only |

## Other open items
- **Shared secrets in GCP Secret Manager (deferred):** needs billing linked on `smashers-arena`. Then store the WhatsApp token, app secret and staging/prod secrets there, grant Secret Accessor to deployers only, add `npm run secrets:pull`, and document it in CLAUDE.md. Netlify stays the runtime source.
- Production has no `STAFF_PASSCODE` yet.
- Owner: the real Google rating, the bank details, and the content in the Settings tab.
- Accounting cut-over: the accountant moves to the App DB; the old workbook → "ARCHIVE".
- WhatsApp cost: about $0.015 per delivered template message (login code, staff review, confirmation). Check Meta Billing / WhatsApp Manager Insights.
- UI review notes: `docs/11-observations.md`.
