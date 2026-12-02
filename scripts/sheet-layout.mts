/**
 * The App DB sheet layout: every app tab's header row, plus the default rows
 * (from DEFAULT_CONFIG) for the config tabs. Shared by init-sheet.mts and
 * migrate-sheet.mts. Value formats are specified in docs/13-sheets-schema.md
 * and must match src/server/codec.ts.
 */

import { DEFAULT_CONFIG } from "../src/lib/config.ts";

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
  Bookings: [
    ["id", "createdAt", "date", "start", "end", "tables", "phone", "firstName", "lastName",
     "session", "players", "durLabel", "baseTotal", "total", "status", "cancelledBy", "source"],
  ],
  Customers: [["phone", "firstName", "lastName", "passwordHash", "walkIn", "createdAt", "source"]],
  Registrations: [["id", "createdAt", "eventId", "phone", "name", "status"]],
  Events: [
    ["id", "title", "desc", "day", "month", "time", "price", "color", "public", "capacity",
     "tables", "start", "end", "days", "date"],
    ...c.events.map((e) => [
      e.id, e.title, e.desc, e.day, e.month, e.time, e.price, e.color, e.public, e.capacity,
      list(e.tables), clock(e.startMin), clock(e.endMin), days(e.days), e.dateISO ? date(e.dateISO) : "",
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
    ["table", "name", "size"],
    ...c.tableList.map((t) => [t.number, t.name, t.size]),
  ],
  Maintenance: [
    ["id", "table", "date", "note"],
    ...c.maintenance.map((m) => [m.id, m.table, m.dateISO ? date(m.dateISO) : "", m.note]),
  ],
  Settings: [
    ["key", "value"],
    ["arena", c.arena],
    ["heroEyebrow", c.heroEyebrow],
    ["heroSub", c.heroSub],
    ["footerBlurb", c.footerBlurb],
    ["closingBuffer", c.closingBuffer],
    ["contactPhone", c.contactPhone],
    ["contactEmail", c.contactEmail],
    ["address", c.address],
    ["ig", c.social.ig],
    ["fb", c.social.fb],
    ["wa", c.social.wa],
  ],
};

