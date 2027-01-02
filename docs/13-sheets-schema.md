# Google Sheets backend — schema

Decision (2026-12-02, see [10-port-plan.md](./10-port-plan.md) "Decisions"):
the **"Smashers App DB" spreadsheet is the single source of truth** — the app's
tabs *and* the arena's accounting books (copied in from the old "Smashers"
workbook, see "Accounting tabs"). The app is accessed only server-side by a
service account. It writes the accounting tabs **only through the accounting
sync** (decided 2026-12-05, see "Accounting sync"): append-only, never editing or
deleting an existing entry, and **off** until the owner sets
`accountingSync` = TRUE + `accountingFrom` in Settings.

## Access

| What | Value |
|---|---|
| GCP project | `smashers-arena` (Sheets API enabled, no billing) |
| Service account | `smashers-sheets@smashers-arena.iam.gserviceaccount.com` |
| Grants | None in IAM — it gets access only to sheets **shared with it** (Editor) |
| Env vars | `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, `SESSION_SECRET`, `STAFF_PASSCODE`, `NEXT_PUBLIC_DATA_BACKEND=sheets` (`.env.local` locally, Netlify env in prod — see [`.env.example`](../.env.example)) |
| Sheets | **"Smashers App DB"** = production (id only in Netlify env). **"Smashers App DB (dev)"** = local development/testing. Never point local dev at production. |

Ask the project owner for the key; never commit it. To get your **own dev
sheet**: create an empty Google Sheet, share it with the service account as
Editor, put its id in `.env.local`, then run:

```bash
node --env-file=.env.local scripts/init-sheet.mts   # add --force to overwrite
node --env-file=.env.local scripts/init-sheet.mts --format-only   # schema migration: formatting + add missing columns, data untouched
```

Every cell is formatted as plain **text** so hand-typed values stay literal
(otherwise Sheets turns `03001234567` into a number and `17:00` into a time).

## Value conventions

All values are written `RAW` (plain text/numbers) so staff can edit them by hand.

| Kind | Format | Example |
|---|---|---|
| Date | `YYYY-MM-DD` (app-written), or typed like `20 Dec 2026` / `20/12/2026` | `2026-12-02`, `20 Dec 2026` |
| Time | 12-hour, e.g. `3:00 PM` / `3 PM` (24-hour `15:00` also read). **Midnight–5:59 AM means the next morning** — a closing time of `1:00 AM` or a booking ending `2:00 AM` belongs to the evening before. Old `25:00`-style values are still read. | `3:00 PM`, `12:30 AM`, `4:00 AM` |
| Number list | comma-separated | `1,2,3` (blank = all) |
| Weekday list | `Sun,Mon,…,Sat` comma-separated | `Fri,Sat` (blank = every day) |
| Boolean | `TRUE` / `FALSE` | |
| Money | integer PKR, no separators | `900` |
| Phone | text, as entered (identity key) | `03001234567` |

Row 1 is the header and is frozen. Columns are matched **by header name**, so
column order may change but names must not. The adapter should skip (and log)
malformed rows rather than fail.

## Tabs

| Tab | Columns | Notes |
|---|---|---|
| **Bookings** | id · createdAt · date · start · end · tables · phone · firstName · lastName · session · players · durLabel · baseTotal · total · status · cancelledBy · source · deal · voucher · reversal · holdExpiresAt · submittedAt · decidedBy · decidedAt · screenshot · changedAt · changedFrom · receipt · refund | `status`: `held` / `awaiting` / `confirmed` / `denied` / `expired` / `cancelled` / `no-show` (WhatsApp payment lifecycle, [14-whatsapp-booking.md](./14-whatsapp-booking.md)): a customer booking starts `held` (10 min to pay), becomes `awaiting` once the bank-transfer screenshot is uploaded, then `confirmed` / `denied` by a staff WhatsApp tap (`decidedBy` `admin`), or `confirmed` automatically after 15 min (`auto`); staff walk-ins are `confirmed` (`staff`). The timestamps are ISO (UTC); `screenshot` is a signed staff link to the payment image. Append-only; cancel = update `status`. `date` is the day the session **opened** (a 1:00–2:00 AM booking on Friday night has Friday's date). `start` can be **any minute** (`6:06 PM`); the length is whole 30-minute steps (≥ 30 min). `session` = a Rates `id`; `players` only on older rows. Every online booking belongs to a logged-in customer (no guest bookings since 2026-12-04). `total` is after any discount; `baseTotal` + `deal` (e.g. `WELCOME10 · 10% off`) are set when a discount applied. `voucher` / `reversal` = the SJV / JV numbers the accounting sync posted (written by the app — leave alone). Extra columns staff add are kept when the app updates a row. `changedAt` / `changedFrom`: when the customer last moved the booking online, and what it was before (e.g. `Fri 4 Dec, 6:00 PM – 7:00 PM · DC203`). |
| **Customers** | phone · firstName · lastName · email · passwordHash · walkIn · createdAt · source · resetHash · resetExpires · resetAttempts · resetSent · account · discount · plan · planUntil · updatedAt · updatedWhat · photo | `phone` unique when set. `phone` is a **WhatsApp number** and the login (phone + password since 2026-12-06; WhatsApp codes only at sign-up / forgot password). `email` is required at sign-up (contact only; customers can edit it and their name in the account Profile tab). `passwordHash` = scrypt hash (never the password). `updatedAt` = when the customer last changed their details or password (Pakistan time, e.g. `6 Dec 2026, 4:35 PM`) and `updatedWhat` = what changed (`name`, `email`, `name, email`, `password`, `password reset`, `signed up`) — written by the app, for the owner's reference. `walkIn` = TRUE for staff-created records that haven't signed up yet. `reset*` columns are legacy (unused) — leave or clear them. `source` e.g. `accounts-import`. `account` = their account name in the Chart of Accounts (set by the accounting sync; staff may correct it). `discount` = a standing personal discount in % (e.g. `10`). `plan` = a Plans `id`, `planUntil` = last day of the membership (blank = open-ended). See matching rules below. |
| **Registrations** | id · createdAt · eventId · phone · name · status · dates · total · baseTotal · deal · voucher · reversal · submittedAt · decidedBy · decidedAt · screenshot · cancelledBy · receipt · refund | Linked to events by **id**, not title. `status` = `awaiting` (payment screenshot sent, pending staff Confirm/Deny on WhatsApp) · `confirmed` · `denied` · `cancelled` (2026-12-06); `screenshot` = staff link to the payment image. `dates` = the event days registered for (comma list, `2026-12-05,2026-12-06`; blank on older rows = all days); `total` = Rs due (event `fee` × days less any discount, computed by the server); `baseTotal` / `deal` when discounted. `voucher` / `reversal` = SJV / JV numbers (one per day, comma list). |
| **Events** | id · title · desc · day · month · time · price · color · public · capacity · tables · start · end · days · date · fee · status · account · image · whatsapp | **Every event needs its own `id`** — copying a row? change its id (a repeated id becomes `<id>-2` on the site, with a warning in the logs). `whatsapp` = which WhatsApp texts its registrations get: `league` / `training` / `cup` (the club's own templates for the regular weekend sessions) or `general` (the event's own name, days and time); blank = by id / title, and a **dated** one-off league or training gets `general`. `tables` are held on the grid between `start`–`end`; `date` (a one-off) overrides `days` (weekly). `fee` = Rs **per participant per day**; customers pick days when registering and pay fee × days. `price` is display text — leave it blank to show the fee ("Rs 2,500 / day"). `capacity` (0 = no cap) counts **per day**. `status` = `cancelled` hides the event (site, grid, registration) without deleting the row; deleting the row also works. `day`/`month`/`time` are display-only. `account` = the revenue account in the books (`Leagues`, `Training Session`); blank = registrations aren't posted to the books. `image` = the banner photo: the photo's **file name** in the Drive folder (e.g. `league.jpg`, or just `league`), a Google Drive link, or an **Images** `id`; blank = the colour banner. |
| **Rates** | id · label · price | Session types customers pick (Singles / Doubles / Mix). `price` = Rs **per table per hour**; 30 minutes costs half. Row order = display order; the first row is the default. Old peak-rate rows (with `from`/`to`) are ignored. |
| **Hours** | day · open · close · note | One row per weekday (`Mon`…`Sun`) for the normal hours, plus optional rows with a **date** in `day` (e.g. `20 Dec 2026`) that override that one day. `close` earlier than `open` = next morning (`3:00 PM` → `4:00 AM`). Write `Closed` in `open` to close a day. Bookings must end `closingBuffer` minutes before `close` (default **0** = the last booking may end exactly at closing). Missing tab → defaults (Mon–Thu 3 PM–1 AM, Fri–Sun 3 PM–4 AM). |
| **Tables** | table · name · size · account | One row per table, in order (table 1, 2, …). `size` is display text, e.g. `15 ft × 28 ft`. The number of rows is the table count — add a row to add a table, delete one to remove it. `account` = its revenue account in the books (`Table 1`, …; blank = `Table <n>`). |
| **Plans** | id · name · price · period · desc · discount · eventDiscount · active | **Membership plans** (none active today). `discount` / `eventDiscount` = % off bookings / event days for members. `active` = TRUE shows the plan in a "Membership" section on the site; with no active plan the section is hidden. Members are set per customer (Customers `plan` / `planUntil`); joining is at the arena. |
| **Deals** | id · name · code · percent · amount · appliesTo · sessions · events · days · start · end · from · to · phones · plans · active · note | **Deals, promo codes, per-person offers** (server-only, never sent to the browser). See "Deals & discounts" below. |
| **Images** | id · link · group · title · order · active · note · url | **Site photos** from the Google Drive folder "Smashers images" (shared with the service account as Viewer). `link` = the photo's file name in the folder (`league.jpg`) or Drive "Share → Copy link" (or the file id). `id` = a short name other tabs use (blank = the file id). `group` = where it's used (`events`, later `slideshow`, `club`, `gallery`…; blank = `gallery`). `order` = position in its group. `active` FALSE hides it; blank = shown. `url` = optional tap target for offer banners (`#book`, `wa.me/…`, `https://…`). See "Photos" below. |
| **Leagues** | id · name · date · note · active | **Ranking League results** (client, 2026-12-25) — one row per league played. `id` = a short name the results use (`rl-dec-2026`); `name` as shown (`Ranking League — December`); `date` = the day it was played; `note` = optional (`Singles · 16 players`); `active` FALSE hides it. See "Leagues & rankings" below. |
| **League Results** | league · position · player · phone · points | One row per player per league, typed by staff: `league` = the Leagues `id`; `position` = final place (1 = winner); `player` = the name as shown; `phone` = optional, links the row to the player's website account (and profile photo) — recommended; `points` = the ranking points the club awards (no automatic points). |
| **Maintenance** | id · tables · date · start · end · note | **Manual table closures.** `tables`: blank or `all` = every table, else `1` or `1,2`. `date`: blank = every day. `start`/`end`: blank = the whole day, else a time range (12-hour; end before start = next morning). `note` shows on the grid tooltip and the live board. Older sheets' single `table` column is still read. A row needs an `id` (any text). |
| **Settings** | key · value | See "Settings keys" below. **Bank transfer (WhatsApp booking flow):** `bankName`, `bankAccountTitle`, `bankAccountNumber`, `bankIban` (optional) — shown to customers when they pay for a held slot (blank = "contact us"); the account number and IBAN each have a **Copy** button. `bankQr` (optional) = the bank's payment **QR picture**: its file name in the "Smashers images" Drive folder (e.g. `bank-qr.png`) or a Drive link; customers can scan it, tap to enlarge or save it. (`iban`, `bankAccountIban` and `qr` are accepted as other spellings of these keys.) |

### Settings keys

| Key | Default | Notes |
|---|---|---|
| arena | Smashers Table Tennis Club | Hero headline, footer ©, map title |
| heroEyebrow, heroTagline, heroSub, footerBlurb | (marketing copy) | heroTagline = the line under the club name ("Where Lahore comes to smash."); its **last word is orange**. **Empty value = hidden** (also for heroEyebrow, heroSub, heroButton2, heroStatTables, heroStatHours); a missing row = the default text. |
| heroButton, heroButton2 | Book a table → / View rates | The two hero buttons (main → booking, second → rates). |
| heroStatTables, heroStatHours | Pro tables / Latest close | Labels under the hero numbers (the numbers come from the Tables and Hours tabs). |
| closingBuffer | 0 | Minutes before closing by which the last booking must end |
| slideshowSeconds | 5 | Offers strip: seconds each banner takes to pass (2–60; bigger = slower) |
| dailyCodeLimit | 200 | Most WhatsApp sign-up / forgot-password codes the whole site sends per day (all customers together — a cost cap against bots using many networks and numbers). Once used up, people see "busy, try later or WhatsApp us" until the next day; the Netlify log says when it was hit. 0 = no codes |
| dailyMessageLimit | 1000 | Most WhatsApp messages of any kind the site sends per day (a payment / registration review counts once per staff number). When it would be passed, new codes and new payment screenshots are refused ("busy — try later or WhatsApp us") and other messages are skipped until the next day; logged once in Netlify |
| dailyPaymentsPerCustomer | 3 | Most payment screenshots one customer can send per day (bookings + registrations together); staff aren't limited |
| cancelCutoff | 90 | Customers can cancel online until this many minutes before the start (1 h 30 min, client 2026-12-06; staff can cancel any time in the sheet) |
| contactPhone | +92 370 7350426 | Shown as a `tel:` link |
| contactEmail | (blank) | Blank = hidden |
| address | 2nd Floor, 336-K2, Chashma Road, Wapda Town, Lahore. | Links to `mapsUrl` |
| mapsUrl | https://maps.app.goo.gl/EuGtQ4aExVjQK5bd7?g_st=ac | Address link + "Get directions" buttons |
| mapsEmbedQuery | Smashers Table Tennis Club, 336-K2 Chashma Road, Wapda Town, Lahore | Free, keyless Google Maps embed in "Visit us" (Google's place card shows the live rating). Blank hides the map |
| googleRating | (blank) | e.g. `4.8` — the hero "★ 4.8 · 57 Google reviews" line. **Blank hides it** (owner copies the numbers from Google; free, no API) |
| googleReviews | (blank) | Review count, e.g. `57` |
| reviewsUrl | (blank → mapsUrl) | Where "Google reviews" links |
| ig, fb, yt, wa | the club's Instagram / Facebook / YouTube / `https://wa.me/923707350426` | Footer social buttons; blank or `#` hides one |
| accountingSync | FALSE | TRUE turns on the accounting sync (needs `accountingFrom` too). Server-only |
| accountingFrom | (blank) | e.g. `10 Dec 2026` — only bookings / registrations made on or after this date are posted (earlier ones were entered by hand). Blank = sync off |
| customerCategory | Current Assets | Chart of Accounts category for new customer accounts |
| receiptAccount | (blank) | The bank account online payments arrive in — its **exact name in the Chart of Accounts** (e.g. `Meezan Bank`). The BRV debits it. Blank = BRVs wait as `pending` and are posted once it's filled in. Server-only |

For other keys a blank value falls back to the built-in default.

### How to… (staff, in the sheet)
- **Close a table for a time range** (e.g. table 1, 6–8 PM today): add a
  Maintenance row `id=m-20dec · tables=1 · date=20 Dec 2026 · start=6:00 PM ·
  end=8:00 PM · note=Re-netting`. Leave `start`/`end` blank for the whole day,
  `date` blank for every day, `tables` blank/`all` for every table. Delete the
  row to reopen. The grid shows the cells as closed (note in the tooltip), the
  live board says "Closed until 8:00 PM", and the server refuses bookings that
  overlap it.
- **End an event early / extend it**: edit that event's `end` (or `start`) in
  the Events tab. Weekly events change for every week; for a single day, add a
  dated copy of the row (`date` set) and edit that.
- **Cancel an event**: set `status` to `cancelled` (or delete the row).
- **Add / remove a table, rename it, change its size**: edit the Tables tab
  (one row per table). Add its revenue account (`Table 3`) to the books and to
  the row's `account` column if the accounting sync is on.
- **Change prices**: the Rates tab (Rs per table per hour). **Hours**: the Hours
  tab (weekday rows + dated overrides).
- **Give someone a discount**: see "Deals & discounts" below.
- Changes to config tabs (Settings, Rates, Hours, Tables, Events, Maintenance, Plans, Deals)
  reach the site within **~30 seconds** (server cache in `src/server/store.ts`)
  plus the browser's next refresh.

### Deals & discounts (owner how-to)
Discounts are worked out by the server at booking / registration time. They
**don't stack** — the single biggest discount the customer qualifies for wins
(the confirm step shows the subtotal, the discount and the total).

| You want… | Do this |
|---|---|
| A promo code (e.g. 10% off with `WELCOME10`) | Deals row: `name=Welcome offer · code=WELCOME10 · percent=10 · appliesTo=bookings` |
| An automatic deal (no code), e.g. weekday happy hour | Deals row with **blank `code`**: `percent=20 · days=Mon,Tue,Wed,Thu · start=3:00 PM · end=6:00 PM` (applies to bookings **starting** in that window) |
| Rs off instead of % | `amount=200` (leave `percent` blank) |
| A deal for one person (or a few) | Deals row with `phones=03001234567` (comma list) — with or without a code |
| A standing discount for a regular | Customers tab: their `discount` = `15` (%) |
| Limit by session / event / dates | `sessions=doubles` (Rates ids) · `events=ranking-league` (Events ids) · `from` / `to` dates |
| Members-only deal | `plans=gold` (Plans ids) |
| Switch a deal off | `active=FALSE` (blank = on), or delete the row |

`appliesTo` = `bookings`, `events` or `all` (default). The booking row records
the discount (`baseTotal`, `deal`) and the books get the net amount with the
discount named in the narration. Two example deals ship switched off.

**Promo codes are live from the sheet:** add or edit a row with a `code` and
customers can use it straight away ("Have a promo code?" in the **booking**
window — League / Group Training registrations have no promo field since
2026-12-06, and the server ignores codes for them; automatic deals, personal
and member discounts still apply to events) — no code change or redeploy. When a typed code doesn't
apply, the customer sees why: *not a valid promo code* (no such code), *no
longer active* (`active=FALSE`), *has expired* (past its `to` date), or *isn't
valid for this booking* (its day / time / session / event / customer / `from`
date doesn't fit). "← Back" closes the field and drops the code.

**Student discount (shown on the booking window):** "25% off Monday–Thursday,
4–7 PM with a valid student ID". The ID is checked at the club, so it isn't
automatic online; staff can give students who show their card a promo code
(e.g. `STUDENT25`: `percent=25 · days=Mon,Tue,Wed,Thu · start=4:00 PM ·
end=7:00 PM · appliesTo=bookings`), or adjust the booking in the sheet.

### Photos (owner how-to)
Photos live in the Google Drive folder **"Smashers images"** (on the Smashers
Google account), shared once with
`smashers-sheets@smashers-arena.iam.gserviceaccount.com` as **Viewer**.
Sub-folders are fine. The folder stays private: visitors only see the photo on
the site, never the Drive link.

1. Drag the photo into the folder (any size — the site shrinks it for phones).
   Give it a clear name, e.g. `league.jpg` (Drive → right-click → Rename).
2. **Quickest (events):** Events tab → that event's `image` = the file name
   (`league.jpg`, or just `league`; any case) — or paste its Drive link
   (right-click → **Share → Copy link**). It shows within about a minute.
3. **Images tab** (for one photo used in several places, and later slideshows /
   club photos): a row with `id` (short name, e.g. `league-banner`), `link`
   (file name or Drive link), `group` (`events`, `slideshow`, `club`…), a
   `title` (caption / alt text); then an event's `image` can be that id.

Two photos with the same name: the most recently changed one is used — keep
names unique.

**Offers & updates strip** ("01 / What's new", under the hero): offer /
announcement banners that flow right-to-left non-stop, like the orange band.
Images rows with `group` = `slideshow`, in `order` (1, 2, 3 …); `title` = the
text read to blind visitors / Google (not shown); `url` (optional) = where a
tap goes — `#book` (booking), `#events`, `wa.me/92…` (WhatsApp) or an
`https://…` link. Add a banner = add a row; change it = new file name / link in
`link`; remove = delete the row or `active` = FALSE. Settings
`slideshowSeconds` = how many seconds each banner takes to pass (default 5;
bigger = slower). No rows = the section is hidden. Hover pauses it; "reduce
motion" shows a still strip that scrolls sideways. Make banners **4:5
portrait** (e.g. 1080 × 1350, like an Instagram portrait post).

**Smash moments** ("06 / Gallery", before the "Visit us" section): the club's
own photos. Images rows with `group` = `club`, in `order`; `title` = caption
(shown on hover and in the full-screen view). The wall shows 8 posters (2
across on phones, 4 on computers), "View all N photos" shows the rest; tapping
a photo opens it full screen (‹ ›, swipe, arrow keys; Esc / ✕ closes). Remove =
delete the row or `active` = FALSE. No club rows = the section is hidden.

**Every photo on the site is a 4:5 portrait poster, shown whole** (client,
2026-12-25) — event cards, offer banners and the gallery. Nothing is cropped:
a photo of another shape is shown complete with a soft blurred fill around it.
For a perfect fit, make posters **1080 × 1350** (4:5).

Change a photo: paste a new link in the Images row. Hide it: `active` = FALSE
or clear the event's `image`. A wrong/unshared link just shows the colour
banner (no error). Technical: the browser loads `/api/images/<fileId>`
(`src/app/api/images/[id]/route.ts`, `src/server/drive.ts`, read-only
`drive.readonly` scope, Drive API enabled on GCP project `smashers-arena`);
only files listed in Images / Events are served; cached a day on Netlify's CDN,
so a replaced photo **with the same file** can take up to a day — use a new
file/link to change it at once.

### Site texts — Texts tab (owner how-to, client 2027-01-02)
Columns **key · text · where**. Every heading, the line under it, the small grey
line above it, the orange scrolling band, the closing "Book a table" box, the
menu links and the footer's bottom line come from here (`src/lib/texts.ts` lists
the keys and the defaults). Change **text** only; `where` says what it changes.
- `*word*` in a title makes that word orange: `Grab your *table*`.
- Blank text hides the line where the `where` column says "blank = hidden";
  a heading or button that is left blank uses the default.
- A deleted row = the default text. New keys are added by `migrate-sheet`.
- The site shows a change within ~5 minutes (the page is rebuilt every 5 min;
  the browser also asks the sheet when the page opens).
- **All wording is here** — hero lines (`hero.*`) and the footer blurb too
  (moved from Settings on 2027-01-02; `migrate-sheet` copies the owner's values
  across and removes the old Settings rows). **Settings** keeps the club's
  details and numbers: name, address, phone, email, map, rating, bank, links, limits.

### Leagues & rankings (owner how-to, client 2026-12-25)
The **Rankings** page (`/leagues`, linked from the menu, the "Leagues &
training" section and the footer) is built from two tabs — no website editing:
1. **Leagues** — add a row when a league has been played: `id` (short, unique,
   e.g. `rl-dec-2026`), `name`, `date`, optional `note`.
2. **League Results** — one row per player: `league` (that id), `position`,
   `player`, `phone` (recommended: it links the player's account and photo, and
   keeps two players with the same name apart), `points`.

The site adds each player's points up across **all** leagues (same phone =
same player; rows without a phone go by the name, ignoring capitals/spaces),
ranks them highest first (equal points share a rank), shows the **Top 5** with
their photos, the full ranking, and every league (newest first) — tap one to
see all its positions and points. Changes show within about a minute. Fixing a
result = edit the row; removing a league = `active` FALSE (its points drop out
of the totals). Phone numbers are never shown on the site.

### Table photos (optional, client 2026-12-26)
Tables tab, column **image**: a photo's file name from the "Smashers images"
Drive folder, a Drive link, or an Images id (like an event's `image`). The
"Our tables" card then shows it on top; blank = the card as before. A name the
site can't find is ignored. Big phone photos are fine — the site fetches a
smaller copy from Drive.

### Profile photos (client 2026-12-25)
Players add or change their own photo under **My bookings → Profile**. It's
shrunk in the browser, saved, and shown with their name in the rankings and
every league result; a new photo replaces the old one everywhere at once (the
old file goes to the Drive trash). The Customers `photo` column holds a
reference — don't type in it.

**Where photos are saved:** the club's Google Drive, folder **"Smashers
players"** (created automatically), once the Drive owner has given the website
permission **one time**. Until then (and on Deploy Previews / local dev) photos
are kept in the website's own storage and move on working the same way.
One-time setup (developer + Drive owner, ~10 minutes):
1. Google Cloud Console, project `smashers-arena` → **APIs & Services → OAuth
   consent screen**: External, app name "Smashers Table Tennis Club", the
   club's email; scope `…/auth/drive.file`; **Publish app** (In production —
   `drive.file` needs no Google review; "Testing" would expire the permission
   after 7 days).
2. **Credentials → Create credentials → OAuth client ID → Desktop app**. Keep
   the client id + secret (never in the repo / chat).
3. `GOOGLE_DRIVE_CLIENT_ID=… GOOGLE_DRIVE_CLIENT_SECRET=… node
   scripts/drive-auth.mts` → open the link, **sign in with the club's Google
   account** (the Drive for the photos), press **Allow**. The refresh token is
   saved to `~/.config/smashers/drive-refresh-token.txt`.
4. Netlify env (production, and `branch:staging` to test):
   `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`,
   `GOOGLE_DRIVE_REFRESH_TOKEN` (optional `GOOGLE_DRIVE_PHOTOS_FOLDER` = a folder
   id the app created). Redeploy.

`drive.file` = the website can only see the files it created (that folder and
its photos), nothing else in the Drive. If the owner removes the permission in
their Google account, uploads fail until step 3 is repeated. Code:
`src/server/photos.ts`, `api/users/me/photo`, `api/photos/[id]`.

### Memberships (future-ready)
Add a Plans row (`id=gold · name=Gold · price=6000 · period=month ·
discount=15 · eventDiscount=10 · active=TRUE`) to show it on the site. Put a
customer on it in the Customers tab (`plan=gold`, `planUntil=31 Dec 2026`); their
member discount then applies automatically. Selling plans online, renewals and
posting the fee to the books (`Membership 6000 Monthly` accounts exist) are
not built yet — they plug into the same Plans / discount code.

### Forgot password (WhatsApp code)
"Forgot password?" in the login box → phone → the server sends a 6-digit code
by WhatsApp (only to phones with an account; the answer is identical either
way), valid **10 minutes**, **5 wrong tries** max, at most **1 code/minute and
5/hour** per phone. Only a hash of the code is stored (Customers `reset*`).
- **Production:** real WhatsApp delivery is **not part of this change** — it
  comes with the separate WhatsApp PR (#8, pending), which plugs its sender
  into `whatsAppFromEnv()` in `src/server/whatsapp.ts` (the service only needs
  `{ available, send(message) }`; a message carries the code and a
  `password_reset` template hint). Until then the reset form says "Password
  reset by WhatsApp isn't available yet — please contact us on WhatsApp at …".
- **Local dev** (no credentials): messages go to an in-memory **dev outbox** —
  `GET http://localhost:3000/api/dev/outbox` (404 in production) and the dev
  server console (`[whatsapp:outbox]`). Demo mode (no backend) shows the code
  in a toast.

**Upgrading an existing sheet** (2026-12-04 layout): `node --env-file=.env.local
scripts/migrate-sheet.mts` prints the plan (adds Hours/Tables and any missing
columns — Customers `email` + reset columns, Registrations `dates`/`total`,
Events `fee`/`status`, Maintenance `tables`/`start`/`end`; sets Group Training /
Ranking League fees; fills business-info Settings only where blank or still a
placeholder; closingBuffer 30 → 0); add `--write` to apply. Safe to re-run. It never touches Bookings/Customers/Registrations data
or the accounting tabs. Production only with the owner's go-ahead.

### Customer identity & matching (decided 2026-12-02)
- Identity is the **WhatsApp number**, proven by a one-time code (docs/14).
  Booking online requires an account; walk-ins / imported customers verify
  their number and give name + email to book (their row is upgraded in place).
- **Imported customers** (from the accounting workbook) have a name but **no
  phone**. They are matched by **exact name** (`firstName lastName`, same
  spelling and case; extra spaces ignored):
  - a sign-up with no record for that phone and an exact name match claims
    the row (upgraded in place with phone + email).
- **No exact match, or 2+ imported rows with the same name → they stay
  separate** (never guess). Staff can merge by hand in the sheet.

## Accounting sync (decided 2026-12-05)
The app posts to the books **automatically**, in the accountant's existing
format, so nobody re-types online bookings:

| When | Voucher | Lines (Debit / Credit) | Narration |
|---|---|---|---|
| Customer signs up (or first posting) | — | Chart of Accounts row: their name, `Current Assets` (name taken by someone else → `Name (last 4 phone digits)`) | |
| Booking confirmed | **SJV**, dated the play date | Dr customer · Cr `Table 1` / `Table 2` (split per table) | `Played at Table 1 From 9:00 PM To 10:00 PM, Singles - online booking` |
| Event registration | **SJV per day**, dated that day | Dr customer · Cr the event's `account` (`Leagues`, `Training Session`) | `Participated in <event> December 05, 2026 - online registration` |
| Bank transfer accepted (booking or registration paid online) | **BRV**, dated the day it was confirmed | Dr `receiptAccount` (bank) · Cr customer, the full amount paid | `Bank Transfer Agst SJV 2692 - online booking (ref b1796…)` |
| Booking / registration cancelled | **JV**, dated the cancel day | the SJV reversed | `Reversal of SJV 2692 (booking cancelled): …` |
| … and it had been paid | **JV**, dated the cancel day | the BRV reversed (refund) | `Reversal of BRV 2693 (refund - booking cancelled): …` |

- **Append-only**: new rows go after the last entry of that financial year's
  journal (`General Entries 2026- 2027`, July–June), numbered after the highest
  V. No., with the previous row's formatting. Existing entries are never edited
  or deleted. The SJV / JV numbers are written to the booking's `voucher` /
  `reversal` columns.
- **Off by default.** Switch on at the accounting cut-over: Settings
  `accountingSync` = TRUE and `accountingFrom` = the first day the app should
  post (bookings made before it were entered by hand — don't double-post). From
  then on the accountant must **not** re-enter online bookings (they're marked
  `- online booking`).
- Posting runs right after the response (Next `after`); a failure is logged and
  never affects the customer. Staff can re-run the catch-up with
  `POST /api/staff/accounting-sync` (staff cookie) — it posts anything missed
  and is safe to repeat.
- **Bank receipts (BRV, client 2026-12-25)**: posted right after the SJV for
  money actually received — a bank-transfer screenshot staff confirmed (or the
  15-min auto-confirm). Not for denied payments, free days, or bookings staff
  made in the sheet. The BRV and its SJV(s) are linked by the SJV number(s) and
  the booking / registration id in the narration, and by the row's `voucher`
  (SJV) and `receipt` (BRV) columns; `refund` holds the refund JV. Each is
  posted once — a second WhatsApp tap or a catch-up run never repeats it.
  `receipt` = `pending` means it is due but `receiptAccount` was blank (or the
  post failed); the catch-up posts it. Rows posted before this change get no
  BRV (the accountant entered those receipts by hand). Cash (CRV) isn't posted.
- **Financial years**: every entry goes to the July–June journal of **its own
  date** (30 June → `General Entries 2026- 2027`, 1 July → `General Entries
  2027- 2028`). The first entry of a new year creates that tab automatically: a
  copy of the previous year's tab (headings, column widths, formats) with every
  entry emptied, voucher numbers starting again at 1. Last year's tab is never
  changed. The accountant adds opening balances / pivots for the new year as usual.
- Code: `src/server/accounting.ts` (rules, pure + tested), `src/server/ledger.ts`
  (Sheets writes), hooks in `src/server/service.ts`.

## Accounting tabs (copied 2026-12-02)

All 12 tabs of the old accounting workbook live in the App DB under their
original names: `General Entries 2025- 2026` / `2026- 2027` (journals — the raw
records), `Chart of Accounts`, `Stock Log`, and the derived `Ledger …` and
`Trial Balance …` (**live pivot tables** over the journals), `Monthly …`,
`Income Statement 2025-2026`, `Balance Sheet 2025-2026` (formulas). They were
copied as live sheets (formulas, pivots, formatting), pivots repointed at the
copied journals, and every cell verified identical to the source. The
spreadsheet locale is `en_GB` (DD/MM dates) / `Asia/Karachi`, matching the books.

**Cut-over:** from now on the accountant records entries in the App DB; the old
workbook is an archive (rename it "ARCHIVE — do not edit"). Until cut-over the
copy can be refreshed with
`node --env-file=.env.local scripts/copy-accounts.mts --write --replace`
(`GOOGLE_SHEETS_ID=<prod id>`); **never use `--replace` after cut-over** — it
deletes and re-copies the accounting tabs, discarding entries made in the App DB.
Apart from the accounting sync above (append-only), the app's code only
reads/writes the app tabs; the accounting tabs keep their own formats (app tabs
are plain text).

### Importing customers from the accounting workbook
`scripts/import-customers.mts` (dry run by default; `--write` to append) reads
the workbook's **Chart of Accounts** and treats every **Current Assets**
account that is a person (i.e. not cash / bank / inventory) as a customer. Each
unique name is added once with no phone or password, `walkIn=TRUE`,
`source=accounts-import`, and `createdAt` = its first journal date. Names
already in Customers (exact match) are skipped, so it is safe to re-run after
new accounts are added to the books. The service account has **Viewer** on the
workbook (it never writes to it). First run 2026-12-02: 881 customers (8
duplicate account names merged, 40 first-name-only).

```bash
node --env-file=.env.local scripts/import-customers.mts            # dry run (dev sheet)
GOOGLE_SHEETS_ID=<prod id> node --env-file=.env.local scripts/import-customers.mts --write
```

### Time
"Today" / "now" are **arena time (Asia/Karachi)** in both the browser and the
server (`lib/date` `todayISO` / `arenaClock`), never the device timezone.
Customers can book from today up to 13 days ahead; past dates are refused.
Event registration offers the next 4 event days within 14 days (a dated
one-off: up to 60 days ahead).

The **staff passcode is not stored in the sheet** — it moves to a server env var.
Sessions are signed httpOnly cookies, not sheet rows.

## Known limits (accepted for a low-traffic start)
- No transactions: the server re-checks slot availability immediately before
  appending a booking; a same-second race is possible but rare. Upgrade path:
  an Apps Script `LockService` write endpoint, or a real DB with the sheet as a
  mirror.
- Sheets read quota (~60/min/user): cache Settings/Rates/Events/Maintenance
  server-side for ~30–60 s; read Bookings fresh.
