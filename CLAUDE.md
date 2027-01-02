# CLAUDE.md — guidance for agents working in this repo

## Start here (new session / new teammate)
- **Current status + resume checklist: [`docs/STATUS.md`](./docs/STATUS.md)** — read first.
- **Auth + payment (client change list 2026-12-06, supersedes the 2026-12-05
  WhatsApp-code-only login):** login = **phone + password**; a **WhatsApp
  one-time code** only verifies the number at **sign-up** (production form +
  confirm password; a registered number can't sign up again) and for **forgot
  password**. Bookings: `held` (10 min) → upload
  bank-transfer screenshot → `awaiting` → staff tap **Confirm/Deny** on their
  personal WhatsApps (`WHATSAPP_ADMIN_NUMBERS`, first tap wins) → `confirmed` /
  `denied`; no answer in 15 min → auto-confirm. League / Group Training
  registrations: screenshot → `awaiting` (no hold, **no auto-confirm**) → staff
  Confirm/Deny. Customers cancel confirmed bookings ≥ 1 h 30 min before
  (Settings `cancelCutoff` 90) and registrations until the day before (2026-12-25), with a WhatsApp
  notice. Sender = main number
  **03707350426 via coexistence**. Spec: [`docs/14-whatsapp-booking.md`](./docs/14-whatsapp-booking.md).
  Teammates own UI/experience; **auth and payment code follow docs/14** —
  no "pay at the arena" for bookings or paid registrations.
- **Live:** https://smashers-arena.netlify.app — health: `/api/health` →
  `{"backend":"sheets","ok":true}`. Human onboarding (access, setup, workflow) is
  in [`README.md`](./README.md); this file is the agent-facing detail.
- **State (2026-12-03):** customer site **live on real data** (bookings,
  accounts, event registration → Google Sheets). **No staff portal** (decided
  2026-12-03): staff manage everything directly in the Google Sheet — hours,
  prices, tables, events, maintenance, bookings. The `/staff` page was removed;
  the staff API endpoints remain but have no UI. Plan + open items:
  [`docs/10-port-plan.md`](./docs/10-port-plan.md).
- **Client spec (2026-12-03):** 2 tables (DC203 15×28 ft, Apollo Onyx 2
  11×21 ft); session pricing per table — Singles Rs 1,000/hr, Doubles 1,400,
  Mix 1,200 (30-min steps = half); booking from 3 PM, club closes 1 AM Mon–Thu /
  4 AM Fri–Sun (all in the sheet's Hours/Rates/Tables tabs); weekend Ranking
  League (Rs 800/day) + Group Training (Rs 2,500/day, Sat/Sun 5–7 PM, holds both
  tables); no membership; public "Live schedule" section. Sheet times are
  12-hour ("3:00 PM"), never "25:00".
- **Client update 2 (2026-12-05, same branch):** account modal = booking
  history in **Upcoming / History** tabs (date, time, table, session, duration,
  amount, discount, status; completed = ended by the arena clock; stats);
  official IG/FB/YT/WA brand icons in the footer (Simple Icons, CC0); the rates
  blurb "Prices are per table…" removed; **"Keep me logged in"** (default ON
  since the WhatsApp login — every login is a paid code) = 30-day httpOnly
  cookie, otherwise a browser-session cookie (≤ 1 day); the phone is
  remembered on the device. Customers cancel a **confirmed** booking online
  until 1 h before start (Settings `cancelCutoff`); an unpaid **held** booking
  can be dropped any time; one **awaiting** approval only via staff.
- **Client update (2026-12-05, branch `feature/owner-flex-accounting`):**
  accounting sync (above; off by default); booking chart draws coloured bars
  for the full booking with the booker's name + time for everyone (client
  request; phone/amount never sent to the public; staff — footer "Staff"
  passcode — also see session + phone); the start-time
  control itself takes a typed time (the extra "Exact time" box is gone);
  discounts — Deals tab (promo codes, automatic deals, per-person), Customers
  `discount`, Plans tab (memberships, hidden until a plan is active), biggest
  discount wins, server-side only (`lib/discounts.ts`). Owner how-to:
  `docs/13-sheets-schema.md` ("How to…", "Deals & discounts", "Accounting sync").
- **Client spec (2026-12-04):** official name **Smashers Table Tennis Club**,
  address/phone/Maps/IG/FB/YT/WA in Settings (defaults in `lib/config.ts`;
  helpers in `lib/contact.ts`); bigger logo (`components/customer/Logo.tsx`
  crops the square image to the wordmark); "Visit us" section with a free,
  keyless Google Maps embed (`mapsEmbedQuery`) + directions / reviews buttons;
  Google rating = owner-entered Settings `googleRating`/`googleReviews` (blank
  hides it — no fake stats). **Accounts mandatory** for booking (email required
  at sign-up; login by WhatsApp code since 2026-12-05). Manual table
  closures by time range (Maintenance tab: tables/date/start/end). Events have
  a per-day `fee` + `status` (cancelled); registration is **by day** (fee ×
  days, `dates`/`total` in Registrations). Bookings start at **any minute**
  (exact time input), length in 30-min steps; last booking may end at closing
  (`closingBuffer` 0). Details: `docs/13-sheets-schema.md`.
- **Get running:** `nvm use` → `npm ci` → (with GCP access)
  `gcloud auth login --configuration=smashers` once, then `npm run setup:dev`
  (personal service-account key → `.env.local` on the **dev** sheet) →
  `npm run dev`. Without GCP access, `npm run dev` runs on in-browser demo data.
  `npm run check:sheet` verifies sheet access.
- **Open items / known follow-ups:** run `scripts/migrate-sheet.mts --write`
  on the **production** sheet (owner's go-ahead) when the 2026-12-04 update
  ships (dev sheet already migrated) — it also adds the WhatsApp booking
  columns + bank Settings keys; WhatsApp go-live checklist in `docs/STATUS.md`
  (Meta token/phone-number id/app secret, staff numbers, templates); owner to enter the real
  Google rating + review count (Settings `googleRating`/`googleReviews`);
  accounting cut-over (the accountant switches to the App DB; old workbook →
  archive); Sheets latency ~1 s per call (bookings take 3–5 s); mobile
  header/hero layout nits from the 2026-12-02 review (`docs/11-observations.md`).
- **Safety rules:** never run tests/scripts against the **production** sheet
  (use dev); never commit/print secrets; ship via PR only (main is protected).

## Site photos (2026-12-08)
- Owner keeps photos in the Google Drive folder "Smashers images" (shared with
  the service account as **Viewer**; Drive API enabled on `smashers-arena`),
  lists them in the sheet's **Images** tab (id · link · group · title · order ·
  active · note) and points Events `image` at a photo's **file name**, a Drive link, or an
  Images id (names resolved via `DriveClient.listImages`, cached 1 min, only
  when a cell looks like a name).
  Built once for events now and slideshows / club gallery later
  (`imagesIn(cfg.images, "slideshow")`). Code: `lib/images.ts` (link parsing,
  resolve), `server/drive.ts` (read-only client, images only; originals > 3 MB — e.g. 108-MP phone photos of 20+ MB — are fetched as Drive's 2000 px copy via `thumbnailLink`, else ≤ 20 MB),
  `api/images/[id]` (serves only files the sheet lists; CDN-cached a day),
  `EventCard.tsx` (`next/image` resizes), `ClubSlideshow.tsx` ("01 / What's
  new — Offers & updates" under the hero: offer banners from Images
  `group` = slideshow on a straight strip scrolling non-stop (`sm-marquee`), the middle banner full size and the rest smaller + dimmed ("spotlight", client pick 2026-12-27),
  optional `url` tap target via `safeUrl`, Settings `slideshowSeconds` = seconds
  per banner; hidden without rows). `ClubGallery.tsx` ("06 / Gallery — Smash
  moments", before Visit us: Images `group` = club, photo wall 1 big + 4,
  "View all", full-screen lightbox). How-to: docs/13 "Photos".

## Client list 2026-12-21
- **Change a booking** (Account → Change, confirmed only, until `cancelCutoff`):
  same length + session + number of tables → same price; `changeBooking`
  (service), `lib/changeBooking.ts`, `ChangeBookingDialog.tsx`, Bookings
  `changedAt`/`changedFrom`, template `booking_changed`.
- **Same-second double booking:** after writing, the earlier sheet row wins
  (`lostRace`); keep it on every path that writes a slot.
- **Business day:** before last night's closing (1 AM / 4 AM) "today" is still
  last night (`businessNow`) — booking calendar and server date check; the
  server also refuses start times already past.
- **Bank box:** Settings `bankIban` + `bankQr` (Drive file name/link), Copy
  buttons; WhatsApp templates follow the club's own texts (docs/whatsapp-templates.md).

## Client list 2026-12-25
- **Posters 4:5, whole:** `components/customer/Poster.tsx` (object-contain over a
  blurred copy) in EventCard / ClubSlideshow / ClubGallery.
- **Phones: no nested scroll traps** — inner `overflow-y-auto overscroll-contain`
  boxes only from `sm:` up (AccountModal); keep it that way.
- **Rankings** `/leagues` (`app/(customer)/leagues`, `CustomerSurface page="leagues"`,
  `leagues/LeaguesPage.tsx`): sheet tabs **Leagues** + **League Results**, pure
  `lib/leagues.ts` (`buildLeagueBoard`: same phone = same player, else name),
  `service.getLeagueBoard` (1-min memo, photos by phone / unique account name,
  **no phones in the response**), `api/leagues`.
- **Profile photos:** `server/photos.ts` (Drive via owner OAuth `drive.file`
  refresh token — a service account has no Drive storage — else app storage),
  Customers `photo` = `drive:<id>` / `app:<key>`, `api/users/me/photo`,
  `api/photos/[id]` (only photos a customer uses), `scripts/drive-auth.mts`.
- **Event cards** are compact (small 4:5 poster left, tap = full poster); a one-off event drops off after its day, and shows "Registration closed" once started.
- **Events:** repeated ids → `<id>-2` (`uniqueEventIds`); Events `whatsapp`
  column + `eventKindFor` (dated one-off league → general templates);
  registration open until the start (`eventOccurrences(…, nowMin)`), cancel until
  the day before (`regCancelOpen`); undated legacy registrations cover their week only.
- **Code cost cap:** besides the per-IP / per-phone limits, the whole site sends at most Settings `dailyCodeLimit` (default 200) sign-up / reset codes per arena day (`rate/global/codes/<date>` in storage) → error `busy`; all messages together ≤ `dailyMessageLimit` (default 1000, a review = 1 per staff number; the sender is a counting Proxy in `service.ts`), and ≤ `dailyPaymentsPerCustomer` (default 3) payment screenshots per customer per day.
- **Mobile menu (2026-12-26):** below 820 px the nav has a three-bar button (`nav-menu`) → `site-menu` panel with every section + Rankings (`MENU_LINKS` in `SiteNav.tsx`); it locks page scroll while open, so on the home page a link closes it first and then scrolls.
- **Gallery / tables / rankings (2026-12-26):** gallery = 1 big + 4 (4:3, filled, duplicates by `src` removed, "View all"); Tables `image` (optional, resolved like Events `image`, also whitelisted in `api/images`); Rankings lists use `LongList` (phones: first N + "Show all", no inner scroll; `sm:` up: a fixed-height box with a sticky header) + "Find a player".
- **App (PWA, 2026-12-26):** `app/manifest.ts` + `public/icons/*` + `app/apple-icon.png`; `public/sw.js` (never caches `/api/**`; pages network-first, `/offline.html` when offline; registered only in production builds by `InstallApp.tsx`, which also has the "Install the Smashers app" button — phone menu + footer). Bump `VERSION` in sw.js to drop old caches.
- **Loading + phones (2026-12-28):** grey placeholders (`Skeleton.tsx`) while the sheet's config loads (`loading` prop from CustomerSurface) and a "Loading free times…" cover on the booking grid until bookings arrive (taken slots must never look free); phone session buttons show the last word of long names (`shortSession`); phone footer folds Hours / Explore (`FooterFold.tsx`).
- **Hero texts from the sheet:** (now Texts `hero.*`, see Site texts) `heroTagline` (last word orange, or `*word*`), `heroButton`, `heroButton2`, `heroStatTables`, `heroStatHours` (blank = default); the hours numbers come from the Hours tab. Dev sheet has the rows (migrate-sheet); production needs them too.
- **Phone design (2026-12-28, phones only — `max-sm:` / `sm:hidden`; computers unchanged):** hero = title + glassy info card (open now · tables · hours) + Book button with "View rates →" + full address (no full-screen height); booking = no "On the schedule" box without events, Start/Duration side by side, slim session switch, ~3 h grid + "Show all times"; Rates = one price list card + swipeable table cards; Live = slim rows + next 3 + "Show more"; Visit = small map + Directions | Call; events + gallery = swipe rows (gallery dots); titles 28 px. Settings hero texts: an **empty value hides** the line (missing row = default).
- **Feel:** section links glide (`lib/smoothScroll.ts` `glideTo`, a capture-phase click handler in CustomerSurface — Next.js links would jump); buttons press in on touch screens (`scale`, globals.css base layer); `Poster` photos fade in; tap a profile photo = full screen (`PhotoViewer.tsx`, Profile + Rankings); Profile photo = "Take a photo" / "Choose from gallery" on touch screens. Removing the photo asks first ("Remove photo?", `modals/ConfirmDialog.tsx` — reuse it for any other one-tap destructive action).
- **App feel (2026-12-28):** phones get a bottom tab bar (`TabBar.tsx`: Home · Book · Rankings · Me; height `--tabbar-h` in globals.css — the body, the booking bar, WhatsApp and ↑ buttons keep clear of it), windows slide up as sheets (`ModalShell`; `phoneFull` = My bookings as a full screen with ← Back + sticky tabs), closing animations, `SwipeRow.tsx` (swipe rows nudge once), `BackToTop.tsx`, slightly lighter grey text + bigger tap areas on phones; computers: menu link of the section on screen underlined, hover lift on cards; `app/not-found.tsx`; `SentCard.tsx` = "Request sent" (✓, steps, auto-confirm countdown) after a payment screenshot.
- **Email alerts (2026-12-28):** `server/alerts.ts` (Resend, free) — unexpected 500s (`handle` in http.ts, incl. the minute sweep, so a dead sheet is noticed), WhatsApp send failures, daily message / code limits, accounting failures. On only with `RESEND_API_KEY` + `ALERT_EMAIL` (production env); ≤ 20/day, same subject ≤ every 30 min; no phone numbers in emails (`errorText`). Not WhatsApp — every message costs.
- **Calendar + Book again (2026-12-28):** confirmed bookings → "Add to calendar" (`lib/calendar.ts`: Google link + .ics, UTC+5, 1-h reminder; `CalendarButton.tsx`) in My bookings and the confirmed screen; History → "Book again" (`BOOK_AGAIN_EVENT` window event or `/?again={…}#booking` from other pages → `draft.applyPreset` on the first of the next 7 days where it fits; the customer still books normally).
- **Site texts (2027-01-02):** sheet tab **Texts** (key · text · where; `lib/texts.ts` = keys + defaults; `*word*` = orange; blank hides where `hide`); `SiteText.tsx` (`TextsProvider`, `useText`, `Em`), `SectionTitle texts="rates"`. Home + Rankings are built with the sheet's config (`server/siteConfig.ts` → `CustomerSurface initialConfig` → React Query `initialData`, revalidate 5 min) so the owner's texts show from the first paint — never render a sheet text from the defaults first (it flashes). All wording is in Texts — hero lines + footer blurb moved from Settings (`TEXTS_FOR_CONFIG`: the Texts row wins over an old Settings row, so unmigrated sheets still work); Settings = club details + numbers. `migrate-sheet` copies the Settings values into Texts, drops the old rows, adds new Texts keys, and leaves emptied "blank = hide" values blank. Production needs migrate-sheet for the tab (owner's go-ahead).
- **Fast + no flashes (2027-01-02):** the nav's Log in / My bookings waits (invisible) until the session is known, and the phone remembers the last answer (`smashers:me` in localStorage, first name only) so a logged-in visitor sees "My bookings" at once; the open / closed pill waits for the browser clock (`clockReady`); the Rankings page is built with the board (`siteLeagues` → `useLeagues(initial)`). Photos: Drive originals > 700 KB come as Drive's 1600 px copy; `api/images` uses Netlify's **durable** cache; `netlify/functions/deploy-succeeded.mts` opens the pages + every photo (and 4 common sizes) after each deploy so the first visitor doesn't wait (~6 s before).
- **App extras (2027-01-02):** `AppStatus.tsx` — "New version ready · Update" (the page's `NEXT_PUBLIC_BUILD_ID`, set in next.config from Netlify's DEPLOY_ID, vs `/api/version`; checked on return to the screen + every 10 min, production only), "You're offline" bar (refetches when back), pull down to refresh in the installed app only (refetches active queries, skips dialogs / menu). `restAdapter` turns "no answer" into a clear offline message (writes: "check My bookings first"). Event cards have Share (phone share sheet, else WhatsApp link to `/#events`). The booking form remembers the last session type + length (`smashers:last-booking-choice`, applied after first paint unless the customer / Book again already chose). One-tap destructive actions ask first via `ConfirmDialog`: remove photo, release an unpaid hold, closing the booking window mid-payment.
- **Sheets quota (2027-01-02):** 60 reads / minute for the service account, **shared by local dev, staging and production** (same account) — it ran out ("Sheets 429", pages and photo upload failed with "Something went wrong"). So: `store.readMany` reads several tabs in ONE `values:batchGet` (getConfig 9 → 1, league board 2 → 1; missing tabs read as empty via a 5-min tab list), and the Sheets client retries a 429 twice (~1.5 s, ~3.5 s). Prefer `readMany` for any new multi-tab read. A quota increase can be requested in the GCP console (free).
- **Busy times:** the public bookings list shares one sheet read per 4 s (`store.read(…, { maxAgeMs })`, `LIST_MAX_AGE_MS` in service.ts); every write path still reads `fresh` — never use `maxAgeMs` before a write.
- **Google search:** home page carries schema.org JSON-LD (`lib/structuredData.ts`, from the sheet's Settings / Hours); the page is `force-static` with `revalidate` 5 min (keep it static — the sheet client's no-store fetch would make every visit wait on the sheet).
- **Link previews:** `app/opengraph-image.jpg` (+ twitter-image, keep < 300 KB for WhatsApp), `metadataBase` from Netlify `URL` / `DEPLOY_PRIME_URL`.
- **Sheet look:** `scripts/format-sheet.mts` (dry run; `--write`) — formatting only on the app tabs (dark-grey header, widths, wrap, stripes), never the accounting tabs; dev sheet done 2026-12-26, production needs the owner's go-ahead.
- **Pending BRVs** are retried by the minute sweep once Settings `receiptAccount` is set (dev sheet: `Bank A/C - MEBL`, the bank the accountant's BRVs use).
- **Accounting:** BRV after the SJV for online-paid rows (`paidOnline`, Settings
  `receiptAccount`, row `receipt` = no. / `pending`, `refund` JV on cancel);
  a missing `General Entries YYYY- YYYY` tab is created from last year's
  (`ledger.ts` `createYear`).

## Auth + booking payment — code map (spec: docs/14-whatsapp-booking.md)
- **Flow:** phone + password login (WhatsApp code at sign-up / reset) → hold (`held`, 10 min) → bank-transfer
  screenshot (`awaiting`) → staff Confirm/Deny on WhatsApp → `confirmed` /
  `denied`; 15 min without an answer → auto-confirm. Timers are pure
  (`src/lib/bookingStatus.ts`), applied lazily on every read, and persisted by
  a minute sweep (`netlify/functions/sweep.mts` → `/api/cron/sweep`; scheduled
  functions run on **production only**).
- **Server:** `src/server/service.ts` (`login`, `phoneRegistered`,
  `requestCode(phone, "signup"|"reset")`, `verifyCode`, `register`,
  `resetPassword`; `createBooking` → hold, `submitPayment`, `decide` (booking
  `b…` or registration `r…`), `sweep`, `getScreenshot`,
  `createRegistration(…, file)` → `awaiting`; accounting posts only on confirm via
  `postConfirmed` / `postRegistrationOnce`), `src/server/whatsapp.ts` (Meta Cloud API sender, dev
  outbox, webhook signature + button parsing), `src/server/storage.ts`
  (Netlify Blobs / `.data/` locally; one store per sheet), `src/server/http.ts`
  (env wiring, cookies incl. the 15-min password-reset cookie, signed screenshot links).
- **Routes:** `api/auth/{login,code,signup,verify,reset,session,password}`, `api/users/exists`,
  `api/users/me` (GET own profile; PATCH refused since 2026-12-25 — name/email are read-only, the club edits them in the sheet),
  `api/bookings/[id]/{payment,screenshot}`, `api/whatsapp/webhook`,
  `api/cron/sweep`, `api/dev/outbox[/tap]` (local only), `api/health?deep=1`
  (times sheet, storage incl. a missing-key read, and reach to Meta).
- **UI:** `components/customer/modals/AuthModal.tsx` (Log in / Sign up /
  Forgot password tabs), `BookingModal.tsx` (quote/promo with ← Back + student
  note → hold → countdown + `BankTransfer` + upload → awaiting → outcome),
  `RegisterModal.tsx` (days → `BankTransfer` + screenshot → pending),
  `AccountModal.tsx` (upload payment for held rows; Cancel + policy popups for
  bookings and registrations; **Profile** tab = `ProfilePanel.tsx`: photo, name /
  email / phone read-only (client 2026-12-25), change password with the current one), grid shows other people's holds as "On hold" +
  countdown (`lib/grid.ts`, `BookingGrid.tsx`) and opens at the current time.
  Screenshots are shrunk in the browser (`lib/image.ts`) and staff reviews are
  sent after the response (Netlify time limit).
- **Gotchas:**
  - Netlify Blobs: reading a **missing** key hangs on Netlify's Next runtime —
    `storage.ts` checks existence with `list` first. Keep that.
  - Templates are sent **by name with positional variables**
    (`docs/whatsapp-templates.md`); changing a template's text in Meta is fine,
    changing its variable order / buttons breaks the code. Names live in
    `TEMPLATES` (`whatsapp.ts`). Since 2026-12-06 no message shows a reference
    number: `payment_review`, `booking_confirmed` (+ cancellation note) and
    `booking_denied` must be **edited** in Meta (one variable fewer; main
    doesn't send them, so that's safe), and `booking_cancelled`,
    `registration_review` / `_confirmed` / `_denied` / `_cancelled` created +
    approved on WhatsApp account 676829571845822 (`login_code` unchanged).
  - Only taps from `WHATSAPP_ADMIN_NUMBERS` count; staff numbers are personal
    data — keep them in Netlify env, **never in the repo**.
  - Local dev = simulated WhatsApp (`DEV_OUTBOX=1`, codes on screen,
    `POST /api/dev/outbox/tap`); real messages only on staging/production
    (every message is billed, ~$0.015 each in Pakistan).

## What this project is
Smashers Arena: the public **customer site** for a table-tennis arena in Lahore
(the design's second surface, a staff portal, was dropped on 2026-12-03 — staff
work directly in the Google Sheet). The
**Next.js app is ported** from the imported design in `design-reference/`
(behavior source of truth). **Backend = Google Sheets** (decided 2026-12-02,
low-traffic startup) — see "Backend" below; don't re-propose a different
database unless asked.

## Stack & commands
Next 16 (App Router, Turbopack) · React 19 · TS · Tailwind v4 · React Query ·
Vitest. **Requires Node ≥ 20** — run `nvm use` first (reads `.nvmrc` → 22; on
the owner's machine nvm `default` is Node 18, which breaks the build). Then:
`npm run dev` / `npm test` / `npm run typecheck` / `npm run lint` /
`npm run build`. Keep all of them green.

## Git, CI & deploy
- **`main` is protected** by a GitHub ruleset ("Protect main"): no direct
  pushes, no force-push — every change goes through a **PR** (0 approvals
  needed). Workflow: branch → commit → `gh pr create` → wait for checks →
  `gh pr merge --merge --delete-branch`.
- **CI**: `.github/workflows/ci.yml` (lint · typecheck · test · build, Node from
  `.nvmrc`) on every PR + push to `main`. Dependabot weekly (`.github/dependabot.yml`).
- **CD**: Netlify auto-deploys `main` to production and builds a Deploy Preview
  per PR; its build runs `npm test && npm run build` ([`docs/12-deploy.md`](./docs/12-deploy.md)).

## Backend (Google Sheets)
- Spec: [`docs/13-sheets-schema.md`](./docs/13-sheets-schema.md) (tabs, value
  formats, limits). **"Smashers App DB" is the single source of truth**: the
  app's tabs plus the arena's accounting books (journals, chart of accounts,
  stock log, live ledger/trial-balance pivots, statements — copied from the old
  workbook 2026-12-02 by `scripts/copy-accounts.mts`, verified cell-identical).
  App code writes the accounting tabs **only via the accounting sync**
  (user-requested 2026-12-05, `src/server/accounting.ts` + `ledger.ts`):
  append-only SJV / JV rows and new Chart of Accounts rows, never editing or
  deleting existing entries, and **off** unless Settings `accountingSync`=TRUE
  + `accountingFrom` (owner flips it at cut-over). A booking is a **sale only
  once confirmed** (WhatsApp approval, 15-min auto-confirm, or staff) — holds
  and payments awaiting approval are never posted. Accepted bank transfers
  also post a BRV (2026-12-25, Settings `receiptAccount`); cash (CRV) isn't posted. The old workbook is an archive after cut-over. Never run `copy-accounts --replace` after cut-over
  (it would discard entries made in the App DB).
- **Built (2026-12-02).** Code map: `src/server/` — `codec.ts` (row⇄entity,
  forgiving parsers), `store.ts` (`TableStore`: Sheets impl + in-memory for
  tests), `service.ts` (**all business rules + authz**, unit-tested),
  `crypto.ts` (scrypt hashes, HMAC cookie tokens), `http.ts` (env, caller from
  cookies, errors; `server-only`). Routes in `src/app/api/**` are thin wrappers.
  Browser side: `lib/data/restAdapter.ts`; `lib/data/index.ts` picks it when
  `NEXT_PUBLIC_DATA_BACKEND=sheets` (build-time), else `localAdapter` (demo).
- Shape: browser `restAdapter` (behind `lib/data`) → Next.js API routes
  (`src/app/api/**`, run on Netlify) → Sheets API as a **service account**
  (`smashers-sheets@smashers-arena.iam.gserviceaccount.com`, GCP project
  `smashers-arena`). The service account has no IAM roles; it reaches only
  sheets shared with it as Editor.
- Env: `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`,
  `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, `SESSION_SECRET`, `STAFF_PASSCODE`
  (secrets — `.env.local` (gitignored) and Netlify env; never commit/print them,
  never `NEXT_PUBLIC_`), plus `NEXT_PUBLIC_DATA_BACKEND=sheets` to switch the
  browser to the API. Netlify sets the Google/secret vars for the **production
  context only**, so Deploy Previews run in demo mode and never touch real data.
  Unset → local dev works with zero setup (demo data in the browser).
- Two sheets: **production** "Smashers App DB" (id only in Netlify) and
  **"Smashers App DB (dev)"** for local work/tests — `.env.local` points at dev.
  Never run tests or scripts against production.
- Privacy: list endpoints redact other people's bookings (name kept for the
  chart; no phone/amount) and registrations for
  non-staff (availability fields only); `/api/users` is staff-only and never
  returns credentials.
- Customer matching + time rules: see "Customer identity & matching" and "Time"
  in `docs/13-sheets-schema.md` (exact-name linking of imported customers;
  everything in Asia/Karachi time).
- Server-side rules: re-check slot availability before appending a booking;
  no passwords (WhatsApp code login, codes hashed + rate-limited); session =
  signed httpOnly cookie; staff passcode in env, never in the sheet or client
  bundle.
- Customer import from the accounting workbook (read-only, Viewer access):
  `scripts/import-customers.mts` — dry run by default, idempotent; see the
  schema doc. Production was seeded with 881 customers on 2026-12-02.
- Local env: `npm run setup:dev` (`scripts/dev-setup.sh`) creates a personal
  key for the service account with the developer's own gcloud login and writes
  `.env.local` for the dev sheet. Keys accumulate (GCP limit: 10 per service
  account) — list/delete stale ones with
  `gcloud --configuration=smashers iam service-accounts keys list --iam-account smashers-sheets@smashers-arena.iam.gserviceaccount.com`.
- A brand-new sheet (e.g. a personal sandbox): share it with the service
  account (Editor), set its id in `.env.local`, run
  `node --env-file=.env.local scripts/init-sheet.mts` (`--force` overwrites).
- gcloud: always `gcloud --configuration=smashers` for this project (a
  dedicated config, so people's other gcloud accounts — e.g. a work account on
  the owner's machine — are never used for Smashers resources).
- Access model: GCP project members (owner + teammates with Editor / Project
  IAM Admin / Service Account Key Admin; Owner itself needs a Console invite);
  sheets are shared per person; Netlify free plan = 1 seat (owner), others are
  Reviewers; production env vars are visible only to the Netlify owner.

## Read these before doing anything substantial
Authoritative docs live in **[`docs/`](./docs/README.md)**. Most-used:
- [`docs/03-data-model.md`](./docs/03-data-model.md) — entities, config schema,
  **pricing & occupancy engine**. The domain core. Read first for any logic work.
- [`docs/02-architecture.md`](./docs/02-architecture.md) — design runtime vs the
  target Next.js architecture and the **data-access seam**.
- [`docs/07-feature-map.md`](./docs/07-feature-map.md) — how the two surfaces are
  linked through shared state (check ripple effects here).
- [`docs/06-user-roles.md`](./docs/06-user-roles.md) — Guest/Customer/Staff
  permissions (the authz spec).
- [`docs/10-port-plan.md`](./docs/10-port-plan.md) — phased build sequence.
- [`docs/11-observations.md`](./docs/11-observations.md) — known quirks/conflicts;
  check before "fixing" something that looks odd.

## Source of truth
- **Behavior** is defined by the design in [`design-reference/`](./design-reference/)
  (`Smashers.dc.html`, `smashers-data.js`), **except where the client spec
  (2026-12-03, above) overrides it** — session pricing, per-day hours, two named
  tables, no membership, no staff portal (`Smashers Staff.dc.html` is historical). **`support.js` is the design runtime — reference only, never
  build on it.**
- The brand logo is `public/assets/smashers-logo.webp`.

## Working agreements
- **Keep the data-access seam strict.** UI must never import `localStorage` or
  `fetch` directly — go through `lib/data` (see architecture doc). This is what
  lets the future backend attach as an adapter swap.
- **Port the domain helpers as pure, unit-tested TS** (`lib/pricing`, `lib/time`,
  `lib/occupancy`, `lib/config`, `lib/format`) before building UI on top.
- **Don't re-introduce the design's known issues** — real current date (not the
  hard-coded 2026-06-27), link event registrations by **id** not title, no
  client-side plaintext credentials. Full list in `docs/11-observations.md`.
- **Match the design system** ([`docs/08-design-system.md`](./docs/08-design-system.md)):
  customer = dark theme, orange `#ff5e1a` brand accent,
  fonts Anton / Space Grotesk / Space Mono.
- **One route group**: `(customer)` (dark marketing + booking). Component
  inventory in [`docs/09-components.md`](./docs/09-components.md).

## Visual verification (mandatory after any UI/design change)
Passing `test` + `typecheck` + `build` does **not** prove a screen looks right —
they miss broken styling, undefined CSS vars, distorted images, and hydration
mismatches. So after **any** change that affects rendered output:
1. **Capture and actually look at screenshots** — both **desktop** and **mobile**.
   Don't just confirm HTTP 200; open the images and evaluate layout, color,
   spacing, and fidelity to [`design-reference/`](./design-reference/).
2. **Desktop**: `1440×900` (also sanity-check a narrow `≤820` for the nav
   collapse). **Mobile**: emulate these real devices (logical CSS px):

   | Device | Viewport | DPR |
   |---|---|---|
   | iPhone 16 | `393×852` | 3 |
   | iPhone 17 Pro Max | `440×956` | 3 |
   | Samsung Galaxy S25 | `360×800` | 3 |
   | Samsung Galaxy S25 Ultra | `412×883` | 3.5 |

3. **Tooling**: Playwright + system Chrome is available —
   `npx playwright screenshot --channel=chrome --viewport-size=W,H --full-page
   --wait-for-timeout=1200 http://localhost:3000/ out.png` (or `--device="iPhone
   15 Pro"` for registry presets). Also scan the dev-server log for `[browser]`
   **hydration / console warnings** — a clean console is part of "done".
4. **Drive interaction scenarios, not just static shots.** For anything
   stateful (the booking grid, steppers, modals, multi-select), script real
   click flows and assert the visible result — e.g. pick cells → multi-select
   tables → change duration → watch the live total → confirm → toast. Use
   `playwright-core` (devDep) + system Chrome (`channel: "chrome"`); key
   controls carry `data-testid`s (`day-*`, `thead-*`, `cell-<table>-<slot>`,
   `confirm-booking`, `summary-total`). **Add a settle delay (~300ms) after each
   click before screenshotting** — CSS transitions (~150ms) lag instant DOM
   state, or you'll misread a half-finished frame as a bug.
5. **Delegate to a sub-agent** (Task tool) to capture + evaluate + report back a
   short text findings list. Screenshots cost a lot of context tokens; keep them
   out of the main thread and only surface the conclusions here. (You can script
   the interactions yourself and have the sub-agent only *read* the resulting
   shots — that keeps precise control of the flow while sparing your context.)

## Domain quick-reference
- Times = **day-minutes from midnight** (1020 = 17:00); booking grid is 30-min
  slots from `config.openFrom` to `config.openTo` (can exceed 24, e.g. 25 = 1 AM).
- Weekdays: `0=Sun..6=Sat`. Currency: PKR (`Rs 7,500` / `Rs 7.5k`).
- Identity = **phone number**. Booking status: `confirmed | cancelled | no-show`.
- A table slot is unavailable if an event holds it, a maintenance block covers it,
  or a confirmed booking overlaps it.

## When unsure
Prefer asking over guessing on product decisions (the open questions in
`docs/10-port-plan.md` and `docs/11-observations.md`). Keep docs in sync when you
change behavior or make a decision an agent would otherwise re-litigate.
