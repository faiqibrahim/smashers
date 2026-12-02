# WhatsApp message templates

Create these in **WhatsApp Manager → Message templates** for the Smashers number's (03707350426)
WhatsApp Business Account. Names, categories, variable order and buttons must
match exactly, because the code sends them by name with parameters in this order
(`src/server/whatsapp.ts`). Language: **English** (`en`). If you choose a
different language code, set `WHATSAPP_TEMPLATE_LANG` to match.

---

## 1. `login_code` (category: **Authentication**)
Meta generates the body for authentication templates. Choose:
- Code delivery: **Copy code**
- Add security recommendation: on
- Code expiration: **10 minutes**

Resulting message (Meta's wording): *"{{1}} is your verification code. For your
security, do not share this code."* plus a **Copy code** button.

---

## 2. `payment_review` (category: **Utility**), sent to each staff approver's personal WhatsApp
- **Header:** Media → **Image** (upload any sample image for the review)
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
  Sample values: `Ali Khan`, `03001234567`, `Table 05`, `Fri 4 Dec, 6:00 PM – 7:00 PM`, `Rs 900`, `b1796…`
- **Buttons:** Quick reply ×2, in this order: **Confirm**, then **Deny**

---

## 3. `booking_confirmed` (category: **Utility**), sent to the customer
- **Body:**
  ```
  Your Smashers booking is confirmed ✅

  {{1}}
  {{2}}
  Ref: {{3}}

  See you at the arena!
  ```
  Samples: `Table 05`, `Fri 4 Dec, 6:00 PM – 7:00 PM`, `b1796…`

---

## 4. `booking_denied` (category: **Utility**), sent to the customer
- **Body:**
  ```
  We couldn't verify the payment for your Smashers booking (ref {{1}}, {{2}}), so the slot has been released.

  Our team will contact you about the refund. Reply here if you have any questions.
  ```
  Samples: `b1796…`, `Fri 4 Dec, 6:00 PM – 7:00 PM`

---

### Notes
- Templates are usually approved within minutes to hours. Until all four are
  approved, the API refuses to send them.
- Customer replies to 03707350426 still arrive in the WhatsApp Business app as normal chats (coexistence); the API ignores them.
  Staff approvals only work as **button taps from a `WHATSAPP_ADMIN_NUMBERS`
  number** (staff personal phones); taps from any other number are ignored.
