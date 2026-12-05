# WhatsApp message templates

WhatsApp only lets a business **start** a conversation (sign-up / password-reset
codes, booking confirmations, staff payment reviews) with **pre-approved
templates**. Create these exactly as below (templates 1–4 are approved; 5–9 were
added 2026-12-06 and must be created + approved before go-live): the code sends them **by name**, with the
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

**Check:** once all four are approved, the agent can confirm through the API.
They appear under the Smashers Table Tennis Club account with status `APPROVED`.

**Alternative:** the agent can create all four for you through the API, using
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

## 2. `payment_review` (category: **Utility**), sent to each staff approver's personal WhatsApp
Form: Category **Utility** → Name `payment_review` → Language **English** → Next.
- **Header:** **Media → Image** (upload any sample image, such as a screenshot; it's only an example for review)
- **Body:**
  ```
  New booking payment to check

  Customer: {{1}}
  WhatsApp: {{2}}
  Table: {{3}}
  When: {{4}}
  Amount: {{5}}
  Ref: {{6}}

  Please check the transfer in the screenshot. If nobody responds within 15 minutes, the booking is confirmed automatically.
  ```
  Sample values: `Ali Khan`, `03001234567`, `Apollo Onyx 2`, `Fri 4 Dec, 6:00 PM – 7:00 PM`, `Rs 1,000`, `b1796…`
- **Buttons:** **Add button → Custom (Quick reply)** twice, in this order: **Confirm**, then **Deny**.
  The order matters: the code treats button 1 as Confirm and button 2 as Deny.

---

## 3. `booking_confirmed` (category: **Utility**), sent to the customer
Form: Category **Utility** → Name `booking_confirmed` → Language **English** → Next. No header and no buttons.
- **Body** (2026-12-06: **edit the approved template** to add the cancellation
  note — a text-only change; keep the three variables in this order, so no code
  change is needed; Meta re-reviews it):
  ```
  Your Smashers booking is confirmed! ✅

  Table: {{1}}
  When: {{2}}
  Ref: {{3}}

  Note: Bookings can only be cancelled at least 1 hour and 30 minutes before the scheduled time.

  See you at the club!
  ```
  Samples: `Apollo Onyx 2`, `Fri 4 Dec, 6:00 PM – 7:00 PM`, `b1796…`

---

## 4. `booking_denied` (category: **Utility**), sent to the customer
Form: Category **Utility** → Name `booking_denied` → Language **English** → Next. No header and no buttons.
- **Body:**
  ```
  We couldn't verify the payment for your Smashers booking (ref {{1}}, {{2}}), so the slot has been released.

  Our team will contact you about the refund. Reply here if you have any questions.
  ```
  Samples: `b1796…`, `Fri 4 Dec, 6:00 PM – 7:00 PM`

---

## 5. `booking_cancelled` (category: **Utility**), sent to the customer (new 2026-12-06)
Sent when a customer cancels a **confirmed** booking online (≥ 1 h 30 min before the start).
No header and no buttons.
- **Body:**
  ```
  Your Smashers booking has been cancelled.

  Table: {{1}}
  When: {{2}}
  Ref: {{3}}

  Your refund will be processed within up to 3 days.
  ```
  Samples: `DC203`, `Mon 7 Dec, 11:00 PM – 12:00 AM`, `b1796…`

---

## 6. `registration_review` (category: **Utility**), sent to each staff approver (new 2026-12-06)
Same shape as `payment_review`, for League / Group Training registrations.
- **Header:** **Media → Image**
- **Body:**
  ```
  New event registration to check

  Customer: {{1}}
  WhatsApp: {{2}}
  Event: {{3}}
  When: {{4}}
  Amount: {{5}}
  Ref: {{6}}

  Please check the transfer in the screenshot. The registration stays pending until you confirm or deny it.
  ```
  Samples: `Ali Khan`, `03001234567`, `Group Training`, `Sat 12 Dec · 5:00 PM – 7:00 PM`, `Rs 2,500`, `r1796…`
- **Buttons:** Quick reply **Confirm**, then **Deny** (this order).

---

## 7. `registration_confirmed` (category: **Utility**), sent to the customer (new 2026-12-06)
- **Body:**
  ```
  Your Smashers registration is confirmed! ✅

  Event: {{1}}
  When: {{2}}
  Ref: {{3}}

  Note: Registrations cannot be cancelled within 24 hours of the event.

  See you at the club!
  ```
  Samples: `Ranking League`, `Sat 12 Dec · 2:00 PM – 6:00 PM`, `r1796…`

---

## 8. `registration_denied` (category: **Utility**), sent to the customer (new 2026-12-06)
- **Body:**
  ```
  We couldn't verify the payment for your {{1}} registration (ref {{2}}).

  Our team will contact you about the refund. Reply here if you have any questions.
  ```
  Samples: `Group Training`, `r1796…`

---

## 9. `registration_cancelled` (category: **Utility**), sent to the customer (new 2026-12-06)
- **Body:**
  ```
  Your Smashers registration has been cancelled.

  Event: {{1}}
  When: {{2}}
  Ref: {{3}}

  Any payment will be refunded within up to 3 days.
  ```
  Samples: `Group Training`, `Sat 12 Dec · 5:00 PM – 7:00 PM`, `r1796…`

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
