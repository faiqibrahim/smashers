/**
 * The App DB sheet layout: every app tab's header row, plus the default rows
 * (from DEFAULT_CONFIG) for the config tabs. Shared by init-sheet.mts and
 * migrate-sheet.mts. Value formats are specified in docs/13-sheets-schema.md
 * and must match src/server/codec.ts.
 */

import { DEFAULT_CONFIG } from "../src/lib/config.ts";
import { TEXT_DEFAULTS } from "../src/lib/texts.ts";

// ── Value formatting (must match src/server/codec.ts) ──
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Day-minutes → "3:00 PM" (past midnight wraps: 1500 → "1:00 AM"). */
export const clock = (min: number) => {
  const h24 = Math.floor(min / 60) % 24;
  const h = h24 % 12 || 12;
  return `${h}:${String(min % 60).padStart(2, "0")} ${h24 >= 12 ? "PM" : "AM"}`;
};
/** "2026-12-20" → "20 Dec 2026". */
export const date = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MON[m - 1]} ${y}`;
};
const list = (xs: number[]) => xs.join(",");
const days = (xs: number[]) => xs.map((d) => DOW[d]).join(",");

export type Cell = string | number | boolean;
const c = DEFAULT_CONFIG;

export const TABS: Record<string, Cell[][]> = {
  // Site texts (client, 2027-01-02): headings, lines and buttons. Blank text = hidden
  // where possible; *word* = orange. A deleted row = the default text.
  Texts: [
    ["key", "text", "where"],
    ...Object.entries(TEXT_DEFAULTS).map(([key, d]) => [key, d.text, d.where + ("hide" in d && d.hide ? " · blank = hidden" : "")]),
  ],
  Bookings: [
    ["id", "createdAt", "date", "start", "end", "tables", "phone", "firstName", "lastName",
     "session", "players", "durLabel", "baseTotal", "total", "status", "cancelledBy", "source",
     "deal", "voucher", "reversal",
     // WhatsApp payment flow (docs/14-whatsapp-booking.md)
     "holdExpiresAt", "submittedAt", "decidedBy", "decidedAt", "screenshot",
     // Customer edits (date / time / tables, same length + session): when, and what it was before.
     "changedAt", "changedFrom",
     // Bank receipt (BRV no. / "pending") and its refund JV — written by the accounting sync.
     "receipt", "refund"],
  ],
  Customers: [["phone", "firstName", "lastName", "email", "passwordHash", "walkIn", "createdAt", "source",
    "resetHash", "resetExpires", "resetAttempts", "resetSent", "account", "discount", "plan", "planUntil",
    "updatedAt", "updatedWhat",
    // Profile picture (drive:<fileId> / app:<key>) — set by the player from their account.
    "photo"]],
  Registrations: [["id", "createdAt", "eventId", "phone", "name", "status", "dates", "total",
    "baseTotal", "deal", "voucher", "reversal",
    // Payment approval (docs/14-whatsapp-booking.md)
    "submittedAt", "decidedBy", "decidedAt", "screenshot", "cancelledBy",
    // Bank receipt (BRV no. / "pending") and its refund JV — written by the accounting sync.
    "receipt", "refund"]],
  Events: [
    ["id", "title", "desc", "day", "month", "time", "price", "color", "public", "capacity",
     "tables", "start", "end", "days", "date", "fee", "status", "account", "image", "whatsapp"],
    ...c.events.map((e) => [
      e.id, e.title, e.desc, e.day, e.month, e.time, e.price, e.color, e.public, e.capacity,
      list(e.tables), clock(e.startMin), clock(e.endMin), days(e.days), e.dateISO ? date(e.dateISO) : "",
      e.fee || "", "", e.account ?? "", "", e.whatsapp ?? "",
    ]),
  ],
  Rates: [
    ["id", "label", "price"],
    ...c.pricing.sessions.map((s) => [s.id, s.label, s.price]),
  ],
  Hours: [
    ["day", "open", "close", "note"],
    ...c.hours.map((h) => [
      h.dateISO ? date(h.dateISO) : DOW[h.day ?? 0],
      h.closed ? "Closed" : clock(h.openMin),
      h.closed ? "Closed" : clock(h.closeMin),
      h.note,
    ]),
  ],
  Tables: [
    ["table", "name", "size", "account", "image"],
    ...c.tableList.map((t) => [t.number, t.name, t.size, t.account ?? `Table ${t.number}`, ""]),
  ],
  Maintenance: [
    ["id", "tables", "date", "start", "end", "note"],
    ...c.maintenance.map((m) => [
      m.id, m.tables.length ? list(m.tables) : "all", m.dateISO ? date(m.dateISO) : "",
      m.startMin != null ? clock(m.startMin) : "", m.endMin != null ? clock(m.endMin) : "", m.note,
    ]),
  ],
  Settings: [
    ["key", "value"],
    ["arena", c.arena],
    ["heroEyebrow", c.heroEyebrow],
    ["heroTagline", c.heroTagline],
    ["heroSub", c.heroSub],
    ["heroButton", c.heroButton],
    ["heroButton2", c.heroButton2],
    ["heroStatTables", c.heroStatTables],
    ["heroStatHours", c.heroStatHours],
    ["footerBlurb", c.footerBlurb],
    ["closingBuffer", c.closingBuffer],
    ["cancelCutoff", c.cancelCutoff],
    ["slideshowSeconds", c.slideshowSeconds],
    ["dailyCodeLimit", c.dailyCodeLimit],
    ["dailyMessageLimit", c.dailyMessageLimit],
    ["dailyPaymentsPerCustomer", c.dailyPaymentsPerCustomer],
    ["contactPhone", c.contactPhone],
    ["contactEmail", c.contactEmail],
    ["address", c.address],
    ["mapsUrl", c.mapsUrl],
    ["mapsEmbedQuery", c.mapsEmbedQuery],
    ["googleRating", c.googleRating ?? ""],
    ["googleReviews", c.googleReviews ?? ""],
    ["reviewsUrl", c.reviewsUrl],
    ["ig", c.social.ig],
    ["fb", c.social.fb],
    ["yt", c.social.yt],
    ["wa", c.social.wa],
    // Bank-transfer details shown when paying for a held booking (WhatsApp flow).
    ["bankName", c.bankName],
    ["bankAccountTitle", c.bankAccountTitle],
    ["bankAccountNumber", c.bankAccountNumber],
    ["bankIban", c.bankIban],
    // Payment QR: the picture's file name in the "Smashers images" Drive folder (or a Drive link).
    ["bankQr", ""],
    // Accounting sync (server-only keys; off until the owner switches it on at cut-over).
    ["accountingSync", "FALSE"],
    ["accountingFrom", ""],
    ["customerCategory", "Current Assets"],
    // The bank account (exact Chart of Accounts name) online payments are received in — BRV debit side.
    ["receiptAccount", ""],
  ],
  // Membership plans: none active today. Set active = TRUE to show a plan on the site.
  Plans: [
    ["id", "name", "price", "period", "desc", "discount", "eventDiscount", "active"],
    ["example-monthly", "Monthly Member (example)", 6000, "month",
     "Example only — edit or delete. Set active to TRUE to show it on the site.", 20, 10, "FALSE"],
  ],
  // Site photos (Google Drive folder shared with the app's Google account as Viewer).
  // link = the Drive "Share → Copy link"; group = where it's used (events, slideshow, club, gallery…).
  Images: [
    ["id", "link", "group", "title", "order", "active", "url", "note"],
  ],
  // Ranking League results, typed by staff (client, 2026-12-25): one row per league…
  Leagues: [
    ["id", "name", "date", "note", "active"],
  ],
  // …and one row per player per league. phone (optional) links the row to their account + photo.
  "League Results": [
    ["league", "position", "player", "phone", "points"],
  ],
  // Deals & discounts (server-only — codes never reach the browser). Examples are switched off.
  Deals: [
    ["id", "name", "code", "percent", "amount", "appliesTo", "sessions", "events", "days",
     "start", "end", "from", "to", "phones", "plans", "active", "note"],
    ["welcome10", "Welcome offer", "WELCOME10", 10, "", "bookings", "", "", "", "", "", "", "", "", "",
     "FALSE", "Example: 10% off a booking with code WELCOME10"],
    ["happy-hour", "Weekday happy hour", "", 20, "", "bookings", "", "", "Mon,Tue,Wed,Thu",
     "3:00 PM", "6:00 PM", "", "", "", "", "FALSE", "Example: automatic 20% off bookings starting 3–6 PM Mon–Thu"],
  ],
};

