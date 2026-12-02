# Google Sheets backend — schema

Decision (2026-12-02, see [10-port-plan.md](./10-port-plan.md) "Decisions"):
the **"Smashers App DB" spreadsheet is the single source of truth** — the app's
tabs *and* the arena's accounting books (copied in from the old "Smashers"
workbook, see "Accounting tabs"). The app is accessed only server-side by a
service account and **never writes the accounting tabs**.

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
| **Bookings** | id · createdAt · date · start · end · tables · phone · firstName · lastName · session · players · durLabel · baseTotal · total · status · cancelledBy · source | `status`: `confirmed` / `cancelled` / `no-show`. Append-only; cancel = update `status`. `date` is the day the session **opened** (a 1:00–2:00 AM booking on Friday night has Friday's date). `session` = a Rates `id`; `players` only on older rows. |
| **Customers** | phone · firstName · lastName · passwordHash · walkIn · createdAt · source | `phone` unique when set. `passwordHash` is a server-side scrypt hash (never plaintext); blank = no account (walk-in / imported). `source` e.g. `accounts-import`. See matching rules below. |
| **Registrations** | id · createdAt · eventId · phone · name · status | Linked to events by **id**, not title. |
| **Events** | id · title · desc · day · month · time · price · color · public · capacity · tables · start · end · days · date | `tables` are held on the grid between `start`–`end`; `date` overrides `days`. `day`/`month`/`time`/`price` are display-only. |
| **Rates** | id · label · price | Session types customers pick (Singles / Doubles / Mix). `price` = Rs **per table per hour**; 30 minutes costs half. Row order = display order; the first row is the default. Old peak-rate rows (with `from`/`to`) are ignored. |
| **Hours** | day · open · close · note | One row per weekday (`Mon`…`Sun`) for the normal hours, plus optional rows with a **date** in `day` (e.g. `20 Dec 2026`) that override that one day. `close` earlier than `open` = next morning (`3:00 PM` → `4:00 AM`). Write `Closed` in `open` to close a day. Bookings must end `closingBuffer` minutes before `close`. Missing tab → defaults (Mon–Thu 3 PM–1 AM, Fri–Sun 3 PM–4 AM). |
| **Tables** | table · name · size | One row per table, in order (table 1, 2, …). `size` is display text, e.g. `15 ft × 28 ft`. The number of rows is the table count. |
| **Maintenance** | id · table · date · note | Blank `date` = blocked every day. |
| **Settings** | key · value | arena, heroEyebrow, heroSub, footerBlurb, closingBuffer (minutes, default 30), contactPhone, contactEmail, address, ig, fb, wa. A blank value falls back to the built-in default. |

**Upgrading an existing sheet** (2026-12-03 layout): `node --env-file=.env.local
scripts/migrate-sheet.mts` prints the plan (adds Hours/Tables, the Bookings
`session` column, replaces the old Rates/Events sample rows, cleans Settings);
add `--write` to apply. It never touches Bookings/Customers/Registrations data
or the accounting tabs. Production only with the owner's go-ahead.

### Customer identity & matching (decided 2026-12-02)
- Identity is the phone. **"Has an account" = has a `passwordHash`.** Records
  without one (walk-ins, imported customers) can keep booking as guests.
- **Imported customers** (from the accounting workbook) have a name but **no
  phone**. They are matched by **exact name** (`firstName lastName`, same
  spelling and case; extra spaces ignored):
  - a guest booking with no record for that phone and an exact name match →
    the phone is attached to that customer row;
  - a sign-up likewise claims the row (upgraded in place with phone + hash).
- **No exact match, or 2+ imported rows with the same name → they stay
  separate** (never guess). Staff can merge by hand in the sheet.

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
The app's code only reads/writes the app tabs below; the accounting tabs keep
their own formats (app tabs are plain text).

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
server (`lib/date` `todayISO` / `arenaClock`), never the device timezone. Guests
and customers can book from today up to 13 days ahead; past dates are refused.

The **staff passcode is not stored in the sheet** — it moves to a server env var.
Sessions are signed httpOnly cookies, not sheet rows.

## Known limits (accepted for a low-traffic start)
- No transactions: the server re-checks slot availability immediately before
  appending a booking; a same-second race is possible but rare. Upgrade path:
  an Apps Script `LockService` write endpoint, or a real DB with the sheet as a
  mirror.
- Sheets read quota (~60/min/user): cache Settings/Rates/Events/Maintenance
  server-side for ~30–60 s; read Bookings fresh.
