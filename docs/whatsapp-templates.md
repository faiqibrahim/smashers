# WhatsApp message templates

WhatsApp only lets a business **start** a conversation (sign-up / password-reset
codes, booking confirmations, staff payment reviews) with **pre-approved
templates**. Create these exactly as below. `login_code` is approved and
unchanged; templates 2–9 must be created + approved (2026-12-06): the code sends them **by name**, with the
variables in this order (`src/server/whatsapp.ts`). Language: **English**
(`en`). If you choose another language, set `WHATSAPP_TEMPLATE_LANG` to its
code.

## Where to create them

You need admin access to the **Smashers** business portfolio.

| What | Value |
|---|---|
| Business portfolio | Smashers (id `728747466985398`) |
| WhatsApp Business Account | **Smashers Table Tennis Club** (id `676829571845822`). **Not** "Test Messaging Account". |
| Sending number | +92 370 7350426 (phone number id `694061513793944`) |

**Path (always works):**
1. Open **https://business.facebook.com** and pick the **Smashers** portfolio
   (top-left switcher).
2. Left menu → **All tools** (☰) → **WhatsApp Manager**.
3. Top-left account dropdown → choose **Smashers Table Tennis Club**.
4. Left menu → **Account tools → Message templates** (sometimes shown as
   **Manage templates**).
5. Click **Create template**.

**Direct link (shortcut, unverified):**
`https://business.facebook.com/wa/manage/message-templates/?waba_id=676829571845822`.
This older link format usually redirects to the same page, but it can't be
checked without your login. If it lands somewhere else, use the path above.

**The create form** (Meta's current layout, top to bottom):
1. **Category**: Marketing / **Utility** / **Authentication**, as given per template below.
2. **Name**: exactly as below (lowercase with underscores, e.g. `payment_review`).
3. **Language**: **English** (`en`).
4. **Next** → the content editor: Header, Body, Footer, Buttons. Each `{{1}}`,
   `{{2}}` … in the body needs a **sample value** (Meta asks for them so its
   reviewer can read an example). Use the samples given below.
5. **Submit**. The status shows **In review**, then **Active – Quality pending**
   or **Approved**, usually within minutes (at most 24 h). If one is
   **Rejected**, the reason appears next to it; tell the developer.

**Check:** once they are approved, the agent can confirm through the API.
They appear under the Smashers Table Tennis Club account with status `APPROVED`.

**Alternative:** the agent can create them all for you through the API, using
the token already set up, so they match the code exactly. Just ask.

---

## 1. `login_code` (category: **Authentication**)
Form: Category **Authentication** → Name `login_code` → Language **English** → Next.
Meta writes the body for authentication templates itself. Choose:
- Code delivery: **Copy code**
- Add security recommendation: on
- Code expiration: **10 minutes**

Resulting message (Meta's wording): *"{{1}} is your verification code. For your
security, do not share this code."* plus a **Copy code** button.

---

## The templates as approved (2026-12-20)

The club wrote its own texts in WhatsApp Manager (with "Dear Customer / Dear
Participant … Team Smashers 🏓"), including separate templates for the Ranking
League, Group Training and the Smashers Cup. The code (`TEMPLATES` in
`src/server/whatsapp.ts`) sends exactly these names with these variables, in
this order. **Rewording a template in Meta is fine; adding, removing or
reordering its `{{n}}` variables (or the Confirm/Deny buttons) breaks it** —
change the code with it. `npx vitest run src/server/__tests__/whatsapp.test.ts`
pins every name + variable list.

| Template | Sent to | Variables, in order |
|---|---|---|
| `login_code` | customer (sign-up / reset) | code |
| `payment_review` | each staff approver; image header + Confirm, Deny | name, WhatsApp, table, day (`Friday`), date (`December 4, 2026`), time (`6:00 PM to 7:00 PM`), amount |
| `booking_confirmed` | customer | table, `Fri 4 Dec, 6:00 PM – 7:00 PM` |
| `booking_denied` | customer | name, `Friday, December 4, 2026`, time |
| `booking_cancelled` | customer | name, table, `Friday, December 4, 2026`, time |
| `booking_changed` | customer (moved a booking online) | name, previous (`Fri 4 Dec, 6:00 PM – 7:00 PM · DC203`), table, `Friday, December 4, 2026`, time |
| `registration_review` | each staff approver; image header + Confirm, Deny | name, WhatsApp, event, day & date, time, amount |
| `registration_denied` | customer | name, event, day & date |
| `league_confirmed` | customer, Ranking League | name, day & date, reporting time (event start) |
| `league_cancellation` | customer, Ranking League | name, day & date |
| `group_training_confirmed` | customer, Group Training | name, day & date, time |
| `group_training_cancelled` | customer, Group Training | name, day & date, time |
| `smashers_tournament_confirmed` | customer, Smashers Cup | name, day & date |
| `registration_confirmed` | customer, any other event | name, event, day & date, time |
| `registration_cancelled` | customer, Smashers Cup + any other event | name, event, day & date |

Which family an event uses (`eventKindFor`, 2026-12-25): the Events
`whatsapp` column when set (`league` / `training` / `cup` / `general`); else
by `id` / `title` — contains "league" → League, "training" → Group Training,
"cup" / "tournament" → Cup, else the generic `registration_*` — **except** a
dated one-off league / training, which gets the generic texts (its own name,
days and time; the League / Group Training templates describe the regular
weekend sessions).

**Cancellation rule changed (2026-12-25):** registrations can be cancelled
until the day before the event (no longer "24 hours"). If any approved template
text says "within 24 hours", edit it in WhatsApp Manager (wording only — the
variables stay), e.g. *"Registrations can be cancelled until the day before
the event."* Several days
are joined with " & " ("Saturday, December 12, 2026 & Sunday, December 13, 2026").

`registration_review`, `registration_denied`, `registration_confirmed` and
`registration_cancelled` were created through the API on 2026-12-20 (and `booking_changed` on 2026-12-21) in the
same style as the club's own (script kept out of the repo; re-create from the
table above if ever needed). The older suggested texts below (sections 2–9)
are history.

---

## History: suggested texts of 2026-12-06 (superseded)

**No message shows a reference number** any more, and the booking confirmation
carries the cancellation note. So:
- **Edit** the approved templates 2–4 (`payment_review`, `booking_confirmed`,
  `booking_denied`) to the texts below — WhatsApp Manager → Message templates
  → the template → **Edit**, replace the body, Submit. Their variables change
  (the Ref one is gone), so Meta reviews them again (usually minutes). The live
  site doesn't send these yet, so editing them is safe.
- **Create** templates 5–9 (new).

Until a template is approved, its messages don't arrive (that's why the
cancellation notice and the League / Group Training review to staff weren't
received). Variables (`{{1}}`, `{{2}}` …) must stay in the order shown.

---

## 2. `payment_review` (edit) (category: **Utility**), sent to each staff approver's personal WhatsApp
- **Header:** **Media → Image** (upload any sample screenshot; it's only an example for review)
- **Body:**
  ```
  New booking payment to check

  Customer: {{1}}
  WhatsApp: {{2}}
  Table: {{3}}
  When: {{4}}
  Amount: {{5}}

  Please check the transfer in the screenshot. If nobody responds within 15 minutes, the booking is confirmed automatically.
  ```
  Samples: `Ali Khan`, `03001234567`, `Apollo Onyx 2`, `Fri 4 Dec, 6:00 PM – 7:00 PM`, `Rs 1,000`
- **Buttons:** **Add button → Custom (Quick reply)** twice, in this order: **Confirm**, then **Deny**.
  The order matters: button 1 = Confirm, button 2 = Deny.

---

## 3. `booking_confirmed` (edit) (category: **Utility**), sent to the customer
No header, no buttons.
- **Body:**
  ```
  Your Smashers booking is confirmed! ✅

  Table: {{1}}
  When: {{2}}

  Note: Bookings can only be cancelled at least 1 hour and 30 minutes before the scheduled time.

  See you at the club!
  ```
  Samples: `Apollo Onyx 2`, `Fri 4 Dec, 6:00 PM – 7:00 PM`

---

## 4. `booking_denied` (edit) (category: **Utility**), sent to the customer
- **Body:**
  ```
  We couldn't verify the payment for your Smashers booking ({{1}}, {{2}}), so the slot has been released.

  Our team will contact you about the refund. Reply here if you have any questions.
  ```
  Samples: `Apollo Onyx 2`, `Fri 4 Dec, 6:00 PM – 7:00 PM`

---

## 5. `booking_cancelled` (category: **Utility**), sent to the customer
Sent when a customer cancels a confirmed booking online (≥ 1 h 30 min before the start).
- **Body:**
  ```
  Your Smashers booking has been cancelled.

  Table: {{1}}
  When: {{2}}

  Your refund will be processed within up to 3 days.
  ```
  Samples: `DC203`, `Mon 7 Dec, 11:00 PM – 12:00 AM`

---

## 6. `registration_review` (category: **Utility**), sent to each staff approver
League / Group Training payment to approve (it stays pending until someone taps).
- **Header:** **Media → Image**
- **Body:**
  ```
  New event registration to check

  Customer: {{1}}
  WhatsApp: {{2}}
  Event: {{3}}
  When: {{4}}
  Amount: {{5}}

  Please check the transfer in the screenshot. The registration stays pending until you confirm or deny it.
  ```
  Samples: `Ali Khan`, `03001234567`, `Group Training`, `Sat 12 Dec · 5:00 PM – 7:00 PM`, `Rs 2,500`
- **Buttons:** Quick reply **Confirm**, then **Deny** (this order).

---

## 7. `registration_confirmed` (category: **Utility**), sent to the customer
- **Body:**
  ```
  Your Smashers registration is confirmed! ✅

  Event: {{1}}
  When: {{2}}

  Note: Registrations cannot be cancelled within 24 hours of the event.

  See you at the club!
  ```
  Samples: `Ranking League`, `Sat 12 Dec · 2:00 PM – 6:00 PM`

---

## 8. `registration_denied` (category: **Utility**), sent to the customer
- **Body:**
  ```
  We couldn't verify the payment for your {{1}} registration ({{2}}).

  Our team will contact you about the refund. Reply here if you have any questions.
  ```
  Samples: `Group Training`, `Sat 12 Dec · 5:00 PM – 7:00 PM`

---

## 9. `registration_cancelled` (category: **Utility**), sent to the customer
- **Body:**
  ```
  Your Smashers registration has been cancelled.

  Event: {{1}}
  When: {{2}}

  Any payment will be refunded within up to 3 days.
  ```
  Samples: `Group Training`, `Sat 12 Dec · 5:00 PM – 7:00 PM`

---

### Notes
- `login_code` is now used only for **sign-up** and **forgot password** codes
  (login itself is phone + password since 2026-12-06).
- Templates are usually approved within minutes to hours. Until a template is
  approved, the API refuses to send it (the app logs the error and carries on —
  e.g. a cancellation still goes through, only the WhatsApp notice is missing).
- Customer replies to 03707350426 still arrive in the WhatsApp Business app as normal chats (coexistence); the API ignores them.
  Staff approvals only work as **button taps from a `WHATSAPP_ADMIN_NUMBERS`
  number** (staff personal phones); taps from any other number are ignored.
