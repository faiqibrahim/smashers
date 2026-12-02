# Google Sheets backend — schema

Decision (2026-12-02, see [10-port-plan.md](./10-port-plan.md) "Decisions"):
the backend stores data in a **dedicated "Smashers App DB" spreadsheet**,
accessed only server-side by a service account. The arena's existing
**"Smashers" accounting workbook is not touched** by the app — it is a
double-entry ledger (journals, trial balances, statements), not booking data.

## Access

| What | Value |
|---|---|
| GCP project | `smashers-arena` (Sheets API enabled, no billing) |
| Service account | `smashers-sheets@smashers-arena.iam.gserviceaccount.com` |
| Grants | None in IAM — it gets access only to sheets **shared with it** (Editor) |
| Env vars | `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` (`.env.local` locally, Netlify env in prod — see [`.env.example`](../.env.example)) |

Ask the project owner for the key; never commit it. To get your **own dev
sheet**: create an empty Google Sheet, share it with the service account as
Editor, put its id in `.env.local`, then run:

```bash
node --env-file=.env.local scripts/init-sheet.mts   # add --force to overwrite
```

## Value conventions

All values are written `RAW` (plain text/numbers) so staff can edit them by hand.

| Kind | Format | Example |
|---|---|---|
| Date | `YYYY-MM-DD` | `2026-12-02` |
| Time | `HH:MM`, hours may exceed 23 (past midnight) | `17:00`, `25:00` (= 1 AM) |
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
| **Bookings** | id · createdAt · date · start · end · tables · phone · firstName · lastName · players · durLabel · baseTotal · total · status · cancelledBy · source | `status`: `confirmed` / `cancelled` / `no-show`. Append-only; cancel = update `status`. |
| **Customers** | phone · firstName · lastName · passwordHash · walkIn · createdAt | `phone` unique. `passwordHash` is a server-side hash (never plaintext); blank for walk-ins. |
| **Registrations** | id · createdAt · eventId · phone · name · status | Linked to events by **id**, not title. |
| **Events** | id · title · desc · day · month · time · price · color · public · capacity · tables · start · end · days · date | `tables` are held on the grid between `start`–`end`; `date` overrides `days`. `day`/`month`/`time`/`price` are display-only. |
| **Rates** | id · label · from · to · price · tables · days | **Row order = priority** (first match wins); `defaultRate` in Settings is the fallback. |
| **Maintenance** | id · table · date · note | Blank `date` = blocked every day. |
| **Settings** | key · value | arena, heroEyebrow, heroSub, footerBlurb, tables, defaultRate, membership, coaching, hoursWeekday, hoursWeekend, openFrom, openTo, contactPhone, contactEmail, address, ig, fb, wa. |

The **staff passcode is not stored in the sheet** — it moves to a server env var.
Sessions are signed httpOnly cookies, not sheet rows.

## Known limits (accepted for a low-traffic start)
- No transactions: the server re-checks slot availability immediately before
  appending a booking; a same-second race is possible but rare. Upgrade path:
  an Apps Script `LockService` write endpoint, or a real DB with the sheet as a
  mirror.
- Sheets read quota (~60/min/user): cache Settings/Rates/Events/Maintenance
  server-side for ~30–60 s; read Bookings fresh.
