/**
 * Row ⇄ entity conversion for the Google Sheets backend. A "row" is a plain
 * `Record<header, string>`; the sheet layout and value conventions are specified
 * in docs/13-sheets-schema.md. Parsers are deliberately forgiving because staff
 * edit the sheet by hand (Sheets may also reformat what they type).
 */

import { driveFileId, imageSrc, lookupFileId, resolveImage, safeUrl, type DriveNames, type SiteImage } from "@/lib/images";
import type {
  ArenaEvent,
  Booking,
  BookingStatus,
  Config,
  HoursRule,
  League,
  LeagueResult,
  Maintenance,
  Plan,
  Registration,
  RegistrationStatus,
  SessionType,
  TableInfo,
  Weekday,
} from "@/types";
import { mergeConfig } from "@/lib/config";
import { textFor, textsFromRows, TEXTS_FOR_CONFIG } from "@/lib/texts";
import type { Deal, DealScope } from "@/lib/discounts";
import { clockLabel } from "@/lib/time";

export type Row = Record<string, string>;

// ── Scalar parsers / formatters ──

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/**
 * Times before this (6 AM) belong to the previous evening's session: the club
 * opens in the afternoon and closes after midnight, so "1:00 AM" on a booking,
 * an event or a closing time means 1 AM the next morning (day-minute 1500).
 */
export const DAY_ROLLOVER_MIN = 6 * 60;

/**
 * Staff-typed time → day-minutes. Accepts "3:00 PM", "3 PM", "3pm", "12:30 AM",
 * 24-hour "15:00" / "15:00:00", legacy past-midnight "25:00", and bare hour
 * numbers ("15"). Times from midnight to 5:59 AM roll over to the next morning
 * (see {@link DAY_ROLLOVER_MIN}).
 */
export function parseTime(v: string): number | null {
  const s = v.trim().toLowerCase().replace(/\./g, "");
  if (!s) return null;
  let min: number | null = null;
  const ampm = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([ap])m?$/.exec(s);
  const h24 = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s);
  if (ampm) {
    const h = Number(ampm[1]);
    const m = Number(ampm[2] ?? 0);
    if (h < 1 || h > 12 || m > 59) return null;
    min = ((h % 12) + (ampm[3] === "p" ? 12 : 0)) * 60 + m;
  } else if (h24) {
    min = Number(h24[1]) * 60 + Number(h24[2]);
  } else if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    min = n <= 48 ? Math.round(n * 60) : Math.round(n); // hours, else already minutes
  }
  if (min == null) return null;
  return min < DAY_ROLLOVER_MIN ? min + 1440 : min;
}

/** Day-minutes → "3:00 PM" (past midnight wraps: 1500 → "1:00 AM"). */
export function formatTime(min: number): string {
  return clockLabel(min);
}

/** "1,2, 3" → [1,2,3]. Blank → []. */
export function parseNumList(v: string): number[] {
  return v
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
}

export const formatNumList = (xs: number[]) => xs.join(",");

/** "Fri,Sat" / "friday" / "5" → weekday numbers. Blank → []. */
export function parseDays(v: string): Weekday[] {
  const out: Weekday[] = [];
  for (const raw of v.split(/[,;\s]+/)) {
    const t = raw.trim().toLowerCase();
    if (!t) continue;
    const byName = DOW.findIndex((d) => t.startsWith(d.toLowerCase()));
    const n = byName >= 0 ? byName : /^[0-6]$/.test(t) ? Number(t) : -1;
    if (n >= 0 && !out.includes(n as Weekday)) out.push(n as Weekday);
  }
  return out;
}

export const formatDays = (xs: number[]) => xs.map((d) => DOW[d]).join(",");

export function parseBool(v: string): boolean {
  return /^(true|yes|y|1|✓)$/i.test(v.trim());
}

export function parseInt0(v: string, fallback = 0): number {
  const n = Number(v.replace(/[,\s]|rs\.?/gi, ""));
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

/** "10", "10%", "12.5 %" → 10 / 12.5. Blank / invalid → 0. */
export function parsePercent(v: string): number {
  const n = Number(v.replace(/[%\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * Date → `YYYY-MM-DD`. Accepts `YYYY-MM-DD`, `DD/MM/YYYY` (the sheet's en_GB
 * locale) and written dates like "20 Dec 2026" / "20-Dec-2026" / "Dec 20, 2026".
 * Blank / invalid → null.
 */
export function parseDate(v: string): string | null {
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const pad = (n: number) => String(n).padStart(2, "0");
  const ok = (y: number, m: number, d: number) =>
    m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null;
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (dmy) return ok(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
  const mon = (t: string) => MONTHS.indexOf(t.slice(0, 3).toLowerCase()) + 1;
  const dMonY = /^(\d{1,2})[\s-]+([a-z]+)[\s,-]+(\d{4})$/i.exec(s);
  if (dMonY && mon(dMonY[2])) return ok(Number(dMonY[3]), mon(dMonY[2]), Number(dMonY[1]));
  const monDY = /^([a-z]+)[\s-]+(\d{1,2})(?:st|nd|rd|th)?[\s,-]+(\d{4})$/i.exec(s);
  if (monDY && mon(monDY[1])) return ok(Number(monDY[3]), mon(monDY[1]), Number(monDY[2]));
  return null;
}

/** `YYYY-MM-DD` → "20 Dec 2026" (how staff type dates in the config tabs). */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const name = MONTHS[m - 1];
  return `${d} ${name[0].toUpperCase()}${name.slice(1)} ${y}`;
}

/**
 * Canonical phone key: digits only, Pakistani mobiles as `03XXXXXXXXX`.
 * Handles `+92 300 …`, `0092…`, and a leading 0 Sheets dropped (`3001234567`).
 */
export function normalizePhone(v: string): string {
  let d = v.replace(/\D/g, "");
  if (d.startsWith("0092")) d = d.slice(4);
  else if (d.startsWith("92") && d.length === 12) d = d.slice(2);
  if (d.length === 10 && d.startsWith("3")) d = `0${d}`;
  return d;
}

/**
 * Every status must be listed: an unknown value falls back to "confirmed", so a
 * missing entry would turn an unpaid hold into a paid booking.
 */
const BOOKING_STATUS: BookingStatus[] = [
  "held", "awaiting", "confirmed", "denied", "expired", "cancelled", "no-show",
];
const DECIDERS = ["admin", "auto", "staff"] as const;

/** WhatsApp-capable Pakistani mobile in canonical form: `03` + 9 digits. */
export function isWhatsAppMobile(phone: string): boolean {
  return /^03\d{9}$/.test(phone);
}
const REG_STATUS: RegistrationStatus[] = ["awaiting", "confirmed", "denied", "cancelled"];

function oneOf<T extends string>(v: string, allowed: T[], fallback: T): T {
  const t = v.trim().toLowerCase() as T;
  return allowed.includes(t) ? t : fallback;
}

// ── Entities ──

/** Server-side customer record (the sheet's Customers tab). */
export interface CustomerRecord {
  phone: string;
  firstName: string;
  lastName: string;
  /** scrypt hash, or "" for walk-ins without an account. */
  passwordHash: string;
  walkIn: boolean;
  createdAt: string;
  /** Where the record came from, e.g. "accounts-import" (blank = the app). */
  source: string;
  /** Contact email ("" on older accounts). */
  email: string;
  /** Password reset (forgot password by WhatsApp): scrypt hash of the pending code. */
  resetHash: string;
  /** When the pending code expires (ISO timestamp), "" = none. */
  resetExpires: string;
  /** Wrong guesses against the pending code. */
  resetAttempts: number;
  /** Recent code sends (epoch ms, comma list, last hour) — for rate limiting. */
  resetSent: number[];
  /** The customer's account name in the books (Chart of Accounts); "" = not linked yet. */
  account: string;
  /** Standing personal discount, % (staff-set; 0 = none). */
  discount: number;
  /** Membership plan id (Plans tab); "" = none. */
  plan: string;
  /** Last day of the membership (`YYYY-MM-DD`); "" = open-ended. */
  planUntil: string;
  /** Last time the customer changed their details / password, arena time ("6 Dec 2026, 4:35 PM"); for the owner. */
  updatedAt: string;
  /** Profile picture reference (`drive:<fileId>` / `app:<key>`, src/server/photos.ts); "" = none. */
  photo: string;
  /** What that change was: "name, email", "password", "password reset", "signed up". */
  updatedWhat: string;
}

/** Name used for exact-spelling matching: trimmed, inner whitespace collapsed. */
export function matchName(first: string, last: string): string {
  return `${first} ${last}`.trim().replace(/\s+/g, " ");
}

export function bookingFromRow(r: Row): Booking | null {
  const dateISO = parseDate(r.date ?? "");
  const startMin = parseTime(r.start ?? "");
  const endMin = parseTime(r.end ?? "");
  const tables = parseNumList(r.tables ?? "");
  if (!r.id || !dateISO || startMin == null || endMin == null || !tables.length) return null;
  const b: Booking = {
    id: r.id.trim(),
    phone: normalizePhone(r.phone ?? ""),
    firstName: (r.firstName ?? "").trim(),
    lastName: (r.lastName ?? "").trim(),
    tables,
    dateISO,
    startMin,
    endMin,
    durLabel: (r.durLabel ?? "").trim(),
    total: parseInt0(r.total ?? ""),
    status: oneOf(r.status ?? "", BOOKING_STATUS, "confirmed"),
  };
  // A booking can't end before it starts: an end like "12:00 AM" is next morning.
  if (b.endMin <= b.startMin) b.endMin += 1440;
  if (r.session?.trim()) b.session = r.session.trim().toLowerCase();
  const players = parseInt0(r.players ?? "");
  if (players > 0) b.players = players;
  if (r.baseTotal?.trim()) b.baseTotal = parseInt0(r.baseTotal);
  const cb = (r.cancelledBy ?? "").trim().toLowerCase();
  if (cb === "admin" || cb === "user") b.cancelledBy = cb;
  if (r.source?.trim()) b.source = r.source.trim();
  if (r.deal?.trim()) b.deal = r.deal.trim();
  const created = parseDate(r.createdAt ?? "");
  if (created) b.createdAt = created;
  // WhatsApp payment flow: ISO timestamps (never shown to staff as clock times).
  for (const k of ["holdExpiresAt", "submittedAt", "decidedAt"] as const) {
    const v = (r[k] ?? "").trim();
    if (v && !Number.isNaN(Date.parse(v))) b[k] = new Date(v).toISOString();
  }
  const by = (r.decidedBy ?? "").trim().toLowerCase();
  if ((DECIDERS as readonly string[]).includes(by)) b.decidedBy = by as Booking["decidedBy"];
  if (r.screenshot?.trim()) b.screenshot = r.screenshot.trim();
  if (r.changedAt?.trim()) b.changedAt = r.changedAt.trim();
  if (r.changedFrom?.trim()) b.changedFrom = r.changedFrom.trim();
  return b;
}

export function bookingToRow(b: Booking): Row {
  return {
    id: b.id,
    createdAt: b.createdAt ?? "",
    date: b.dateISO,
    start: formatTime(b.startMin),
    end: formatTime(b.endMin),
    tables: formatNumList(b.tables),
    phone: b.phone,
    firstName: b.firstName,
    lastName: b.lastName,
    session: b.session ?? "",
    players: b.players ? String(b.players) : "",
    durLabel: b.durLabel,
    baseTotal: b.baseTotal != null ? String(b.baseTotal) : "",
    total: String(b.total),
    status: b.status,
    cancelledBy: b.cancelledBy ?? "",
    source: b.source ?? "",
    deal: b.deal ?? "",
    holdExpiresAt: b.holdExpiresAt ?? "",
    submittedAt: b.submittedAt ?? "",
    decidedBy: b.decidedBy ?? "",
    decidedAt: b.decidedAt ?? "",
    screenshot: b.screenshot ?? "",
    changedAt: b.changedAt ?? "",
    changedFrom: b.changedFrom ?? "",
  };
}

/** Imported customers may have no phone yet (matched by exact name until they sign up). */
export function customerFromRow(r: Row): CustomerRecord | null {
  const phone = normalizePhone(r.phone ?? "");
  if (!phone && !(r.firstName ?? "").trim() && !(r.lastName ?? "").trim()) return null;
  return {
    phone,
    firstName: (r.firstName ?? "").trim(),
    lastName: (r.lastName ?? "").trim(),
    passwordHash: (r.passwordHash ?? "").trim(),
    walkIn: parseBool(r.walkIn ?? ""),
    createdAt: parseDate(r.createdAt ?? "") ?? "",
    source: (r.source ?? "").trim(),
    email: (r.email ?? "").trim(),
    resetHash: (r.resetHash ?? "").trim(),
    resetExpires: (r.resetExpires ?? "").trim(),
    resetAttempts: parseInt0(r.resetAttempts ?? ""),
    resetSent: (r.resetSent ?? "")
      .split(/[,;\s]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0),
    account: (r.account ?? "").trim(),
    discount: Math.min(100, Math.max(0, parsePercent(r.discount ?? ""))),
    plan: (r.plan ?? "").trim().toLowerCase(),
    planUntil: parseDate(r.planUntil ?? "") ?? "",
    updatedAt: (r.updatedAt ?? "").trim(),
    updatedWhat: (r.updatedWhat ?? "").trim(),
    photo: (r.photo ?? "").trim(),
  };
}

export function customerToRow(c: CustomerRecord): Row {
  return {
    phone: c.phone,
    firstName: c.firstName,
    lastName: c.lastName,
    passwordHash: c.passwordHash,
    walkIn: c.walkIn ? "TRUE" : "FALSE",
    createdAt: c.createdAt,
    source: c.source,
    email: c.email,
    resetHash: c.resetHash,
    resetExpires: c.resetExpires,
    resetAttempts: c.resetAttempts ? String(c.resetAttempts) : "",
    resetSent: c.resetSent.join(","),
    account: c.account,
    discount: c.discount ? String(c.discount) : "",
    plan: c.plan,
    planUntil: c.planUntil ? formatDate(c.planUntil) : "",
    updatedAt: c.updatedAt,
    updatedWhat: c.updatedWhat,
    photo: c.photo,
  };
}

// ── Leagues (Leagues + League Results tabs, typed by staff) ──

/** A Leagues row: id · name · date · note. `active` FALSE hides it. */
export function leagueFromRow(r: Row): League | null {
  const id = (r.id ?? "").trim();
  if (!id || /^(false|no|off|hidden|hide)$/i.test((r.active ?? "").trim())) return null;
  return {
    id,
    name: (r.name ?? "").trim() || id,
    dateISO: parseDate(r.date ?? "") ?? "",
    note: (r.note ?? "").trim(),
  };
}

/** A League Results row: league · position · player · phone · points. */
export function leagueResultFromRow(r: Row): LeagueResult | null {
  const leagueId = (r.league ?? r.leagueId ?? "").trim();
  const player = (r.player ?? r.name ?? "").trim();
  if (!leagueId || !player) return null;
  const points = Number((r.points ?? "").replace(/[,\s]/g, ""));
  return {
    leagueId,
    position: parseInt0((r.position ?? "").replace(/\D/g, "")),
    player,
    phone: normalizePhone(r.phone ?? ""),
    points: Number.isFinite(points) ? points : 0,
  };
}

export function registrationFromRow(r: Row): Registration | null {
  if (!r.id || !r.eventId) return null;
  const reg: Registration = {
    id: r.id.trim(),
    phone: normalizePhone(r.phone ?? ""),
    name: (r.name ?? "").trim(),
    eventName: r.eventId.trim(),
    createdAt: parseDate(r.createdAt ?? "") ?? "",
    status: oneOf(r.status ?? "", REG_STATUS, "confirmed"),
  };
  const dates = (r.dates ?? "")
    .split(/[,;]+/)
    .map((d) => parseDate(d))
    .filter((d): d is string => !!d);
  if (dates.length) reg.dates = [...new Set(dates)].sort();
  if ((r.total ?? "").trim()) reg.total = parseInt0(r.total);
  if ((r.baseTotal ?? "").trim()) reg.baseTotal = parseInt0(r.baseTotal);
  if ((r.deal ?? "").trim()) reg.deal = r.deal.trim();
  // Payment approval (docs/14-whatsapp-booking.md).
  for (const k of ["submittedAt", "decidedAt"] as const) {
    const v = (r[k] ?? "").trim();
    if (v && !Number.isNaN(Date.parse(v))) reg[k] = new Date(v).toISOString();
  }
  const by = (r.decidedBy ?? "").trim().toLowerCase();
  if ((DECIDERS as readonly string[]).includes(by)) reg.decidedBy = by as Registration["decidedBy"];
  if (r.screenshot?.trim()) reg.screenshot = r.screenshot.trim();
  const cb = (r.cancelledBy ?? "").trim().toLowerCase();
  if (cb === "admin" || cb === "user") reg.cancelledBy = cb;
  return reg;
}

export function registrationToRow(r: Registration): Row {
  return {
    id: r.id,
    createdAt: r.createdAt,
    eventId: r.eventName,
    phone: r.phone,
    name: r.name,
    status: r.status,
    dates: (r.dates ?? []).join(","),
    total: r.total != null ? String(r.total) : "",
    baseTotal: r.baseTotal != null ? String(r.baseTotal) : "",
    deal: r.deal ?? "",
    submittedAt: r.submittedAt ?? "",
    decidedBy: r.decidedBy ?? "",
    decidedAt: r.decidedAt ?? "",
    screenshot: r.screenshot ?? "",
    cancelledBy: r.cancelledBy ?? "",
  };
}

// ── Config (Settings + Rates + Hours + Tables + Events + Maintenance tabs) ──

export interface ConfigTabs {
  settings: Row[];
  /** Session types: id · label · price (Rs per table per hour). */
  rates: Row[];
  /** Opening hours: day · open · close · note (day = weekday, date, or e.g. "20 Dec 2026"). */
  hours: Row[];
  /** Tables: table · name · size. */
  tables: Row[];
  events: Row[];
  maintenance: Row[];
  /** Membership plans: id · name · price · period · desc · discount · eventDiscount · active. */
  plans?: Row[];
  /** Site photos: id · link · group · title · order · active · note (Drive links or file names). */
  images?: Row[];
  /** Site texts: key · text · where (lib/texts.ts). */
  texts?: Row[];
  /** File names in the shared Drive folder → file id (lets cells hold `league.jpg`). */
  driveNames?: DriveNames;
}

const NUMERIC_SETTINGS = new Set(["closingBuffer", "cancelCutoff", "slideshowSeconds", "dailyCodeLimit", "dailyMessageLimit", "dailyPaymentsPerCustomer"]);
/** Optional numbers: blank = not set (`null`). Decimals allowed (a 4.8 rating). */
const OPTIONAL_NUMBER_SETTINGS = new Set(["googleRating", "googleReviews"]);
const SOCIAL_SETTINGS = new Set(["ig", "fb", "yt", "wa"]);
const TEXT_SETTINGS = new Set([
  "arena", "heroEyebrow", "heroTagline", "heroSub", "heroButton", "heroButton2", "heroStatTables", "heroStatHours", "footerBlurb", "contactPhone", "contactEmail", "address",
  "mapsUrl", "mapsEmbedQuery", "reviewsUrl",
  "bankName", "bankAccountTitle", "bankAccountNumber", "bankIban",
]);
/** Other spellings owners use for a setting's key (e.g. a mistyped IBAN row). */
const SETTING_ALIASES: Record<string, string> = {
  iban: "bankIban", bankaccountiban: "bankIban", bankaccountiiban: "bankIban", bankiban: "bankIban",
  bankqr: "bankQr", qr: "bankQr", qrcode: "bankQr", bankqrcode: "bankQr",
};
/** Settings where a blank value means "hide it" rather than "use the default". */
const BLANK_MEANS_HIDE = new Set([
  "contactEmail", "mapsEmbedQuery", "reviewsUrl", "ig", "fb", "yt", "wa",
  // Hero lines the owner can switch off by emptying the value (client, 2026-12-28); a missing row = default.
  "heroEyebrow", "heroTagline", "heroSub", "heroButton2", "heroStatTables", "heroStatHours",
]);

const CLOSED = /^(closed|close|off|-|—)$/i;

/** A Rates row → session type. Legacy peak-rule rows (with from/to) are ignored. */
function sessionFromRow(r: Row): SessionType | null {
  if ((r.from ?? "").trim() || (r.to ?? "").trim()) return null;
  const label = (r.label ?? "").trim();
  const id = ((r.id ?? "").trim() || label).toLowerCase().replace(/\s+/g, "-");
  const price = parseInt0(r.price ?? "", -1);
  if (!id || !label || price < 0) return null;
  return { id, label, price };
}

/** An Hours row → rule. `day` is a weekday name or a date; close before open = next morning. */
export function hoursFromRow(r: Row): HoursRule | null {
  const key = (r.day ?? r.date ?? "").trim();
  if (!key) return null;
  const dateISO = parseDate(key);
  const days = dateISO ? [] : parseDays(key);
  if (!dateISO && days.length !== 1) return null;
  const note = (r.note ?? "").trim();
  const closed = CLOSED.test((r.open ?? "").trim()) || CLOSED.test((r.close ?? "").trim());
  const open = parseTime(r.open ?? "");
  let close = parseTime(r.close ?? "");
  if (!closed && (open == null || close == null)) return null;
  if (open != null && close != null && close <= open) close += 1440;
  return {
    day: dateISO ? null : days[0],
    dateISO,
    openMin: open ?? 0,
    closeMin: close ?? 0,
    closed,
    note,
  };
}

/**
 * A Maintenance (closure) row. `tables` blank / "all" = every table (older
 * sheets: a single `table` column); `date` blank = every day; `start`/`end`
 * blank = the whole day, else that time range (end before start = next morning).
 */
export function maintenanceFromRow(r: Row): Maintenance | null {
  if (!(r.id ?? "").trim()) return null;
  const rawTables = ((r.tables ?? "").trim() || (r.table ?? "").trim()).toLowerCase();
  const tables = !rawTables || /^(all|\*|every)/.test(rawTables) ? [] : parseNumList(rawTables);
  // Something typed but unreadable (e.g. "T1"): skip rather than close every table.
  if (rawTables && !/^(all|\*|every)/.test(rawTables) && !tables.length) return null;
  const rawDate = (r.date ?? "").trim();
  const dateISO = parseDate(rawDate);
  if (rawDate && !dateISO && !/^(every|all|daily)/i.test(rawDate)) return null;
  let startMin = parseTime(r.start ?? "");
  let endMin = parseTime(r.end ?? "");
  if (startMin == null || endMin == null) startMin = endMin = null;
  else if (endMin <= startMin) endMin += 1440;
  return { id: r.id.trim(), tables, dateISO, startMin, endMin, note: (r.note ?? "").trim() };
}

function tableFromRow(r: Row, index: number): TableInfo | null {
  const name = (r.name ?? "").trim();
  if (!name) return null;
  const n = parseInt0(r.table ?? "", 0);
  const t: TableInfo = { number: n > 0 ? n : index + 1, name, size: (r.size ?? "").trim() };
  const account = (r.account ?? "").trim();
  if (account) t.account = account;
  const image = (r.image ?? r.photo ?? "").trim();
  if (image) t.image = image; // the sheet's text; resolved to a photo below
  return t;
}

/** A Plans row → membership plan (inactive rows are kept but not offered). */
/**
 * An Images row → site image. Needs a Drive link, a file name from the shared
 * folder (`names`) or a file id; `id` defaults to
 * the file id, `group` to "gallery"; `active` blank = on, FALSE = hidden.
 */
export function imageFromRow(r: Row, names?: DriveNames): SiteImage | null {
  const fileId = lookupFileId(r.link ?? "", names);
  if (!fileId) return null;
  if ((r.active ?? "").trim() && !parseBool(r.active ?? "")) return null;
  const id = ((r.id ?? "").trim() || fileId).toLowerCase().replace(/\s+/g, "-");
  return {
    id,
    fileId,
    src: imageSrc(fileId),
    group: ((r.group ?? "").trim() || "gallery").toLowerCase(),
    title: (r.title ?? "").trim(),
    order: parseInt0(r.order ?? ""),
    ...(safeUrl(r.url ?? "") ? { url: safeUrl(r.url ?? "") } : {}),
  };
}

export function planFromRow(r: Row): Plan | null {
  const name = (r.name ?? "").trim();
  const id = ((r.id ?? "").trim() || name).toLowerCase().replace(/\s+/g, "-");
  if (!id || !name) return null;
  return {
    id,
    name,
    price: Math.max(0, parseInt0(r.price ?? "")),
    period: (r.period ?? "").trim() || "month",
    desc: (r.desc ?? "").trim(),
    discount: Math.min(100, parsePercent(r.discount ?? "")),
    eventDiscount: Math.min(100, parsePercent(r.eventDiscount ?? "")),
    active: parseBool(r.active ?? ""),
  };
}

const SCOPES: DealScope[] = ["bookings", "events", "all"];

/**
 * A Deals row → deal (server-only: codes and per-customer deals never reach the
 * browser). Rows without a name/code or without any discount are skipped.
 */
export function dealFromRow(r: Row): Deal | null {
  const code = (r.code ?? "").trim().toUpperCase();
  const name = (r.name ?? "").trim();
  const id = (r.id ?? "").trim() || code || name;
  if (!id || (!name && !code)) return null;
  const percent = Math.min(100, parsePercent(r.percent ?? ""));
  const amount = Math.max(0, parseInt0(r.amount ?? ""));
  if (!percent && !amount) return null;
  const scopeRaw = (r.appliesTo ?? "").trim().toLowerCase();
  const appliesTo: DealScope = scopeRaw.startsWith("book")
    ? "bookings"
    : scopeRaw.startsWith("event")
      ? "events"
      : SCOPES.includes(scopeRaw as DealScope)
        ? (scopeRaw as DealScope)
        : "all";
  let startMin = parseTime(r.start ?? "");
  let endMin = parseTime(r.end ?? "");
  if (startMin == null || endMin == null) startMin = endMin = null;
  else if (endMin <= startMin) endMin += 1440;
  const words = (v: string) =>
    v.split(/[,;]+/).map((x) => x.trim().toLowerCase().replace(/\s+/g, "-")).filter(Boolean);
  const activeRaw = (r.active ?? "").trim();
  return {
    id,
    name,
    code,
    percent,
    amount: percent ? 0 : amount,
    appliesTo,
    sessions: words(r.sessions ?? ""),
    events: words(r.events ?? ""),
    days: parseDays(r.days ?? ""),
    startMin,
    endMin,
    from: parseDate(r.from ?? ""),
    to: parseDate(r.to ?? ""),
    phones: (r.phones ?? "").split(/[,;]+/).map(normalizePhone).filter(Boolean),
    plans: words(r.plans ?? ""),
    // Blank = active, so a new row works straight away; FALSE / no switches it off.
    active: activeRaw ? parseBool(activeRaw) : true,
  };
}

/** Build a full `Config` from the config tabs; gaps fall back to defaults. */
export function configFromTabs(t: ConfigTabs): Config {
  const raw: Record<string, unknown> = {};
  const social: Record<string, unknown> = {};
  let bankQrRef = "";
  for (const row of t.settings) {
    const rawKey = (row.key ?? "").trim();
    const key = SETTING_ALIASES[rawKey.toLowerCase()] ?? rawKey;
    const value = row.value ?? "";
    if (!key) continue;
    if (value.trim() === "" || value.trim() === "#") {
      // A listed-but-blank contact/social key hides it; other blanks use the default.
      if (BLANK_MEANS_HIDE.has(key)) {
        if (SOCIAL_SETTINGS.has(key)) social[key] = "";
        else raw[key] = "";
      }
      continue;
    }
    if (OPTIONAL_NUMBER_SETTINGS.has(key)) {
      const n = Number(value.replace(/[,\s★]/g, ""));
      if (Number.isFinite(n) && n > 0) raw[key] = n;
    } else if (NUMERIC_SETTINGS.has(key)) {
      const n = parseInt0(value, NaN);
      if (Number.isFinite(n)) raw[key] = n;
    } else if (SOCIAL_SETTINGS.has(key)) social[key] = value.trim();
    else if (TEXT_SETTINGS.has(key)) raw[key] = value.trim();
    else if (key === "bankQr") bankQrRef = value.trim();
  }

  raw.pricing = {
    sessions: t.rates.map(sessionFromRow).filter((x): x is SessionType => x !== null),
  };
  raw.social = social;

  const hours = t.hours.map(hoursFromRow).filter((x): x is HoursRule => x !== null);
  if (hours.length) raw.hours = hours;

  // Tables are numbered by their row order unless the `table` column says otherwise.
  const tables = t.tables
    .map(tableFromRow)
    .filter((x): x is TableInfo => x !== null)
    .sort((a, b) => a.number - b.number)
    .map((x, i) => ({ ...x, number: i + 1 }));
  if (tables.length) raw.tableList = tables;

  const images = (t.images ?? []).map((r) => imageFromRow(r, t.driveNames)).filter((x): x is SiteImage => x !== null);
  raw.images = images;
  const texts = textsFromRows(t.texts ?? []);
  raw.texts = texts;
  // Hero lines + footer blurb: the Texts tab wins over the old Settings rows.
  for (const [field, key] of Object.entries(TEXTS_FOR_CONFIG)) {
    if (texts[key] != null) raw[field] = textFor(texts, key);
  }
  // Table photos: resolved like an event's image; one that can't be found is left out.
  if (Array.isArray(raw.tableList)) {
    raw.tableList = (raw.tableList as TableInfo[]).map(({ image, ...rest }) => {
      const src = image ? resolveImage(image, images, t.driveNames) : "";
      return src ? { ...rest, image: src } : rest;
    });
  }
  // The payment QR: a Drive file name / link / Images id, like an event's image.
  raw.bankQr = resolveImage(bankQrRef, images, t.driveNames);
  raw.events = t.events
    .map((r): ArenaEvent | null => {
      // status = cancelled (or off / hidden) takes an event off the site and the grid.
      if (/^(cancel+ed|cancel|off|hidden|hide|no)$/i.test((r.status ?? "").trim())) return null;
      const startMin = parseTime(r.start ?? "");
      let endMin = parseTime(r.end ?? "");
      if (!r.id || !r.title || startMin == null || endMin == null) return null;
      if (endMin <= startMin) endMin += 1440;
      return {
        id: r.id.trim(),
        title: r.title.trim(),
        desc: (r.desc ?? "").trim(),
        day: (r.day ?? "").trim(),
        month: (r.month ?? "").trim(),
        time: (r.time ?? "").trim(),
        price: (r.price ?? "").trim(),
        color: (r.color ?? "").trim() || "#ff5e1a",
        public: parseBool(r.public ?? ""),
        capacity: parseInt0(r.capacity ?? ""),
        tables: parseNumList(r.tables ?? ""),
        startMin,
        endMin,
        days: parseDays(r.days ?? ""),
        dateISO: parseDate(r.date ?? ""),
        fee: Math.max(0, parseInt0(r.fee ?? "")),
        ...((r.account ?? "").trim() ? { account: r.account.trim() } : {}),
        ...(resolveImage(r.image ?? "", images, t.driveNames)
          ? { image: resolveImage(r.image ?? "", images, t.driveNames) }
          : {}),
        ...(eventMessages(r.whatsapp) ? { whatsapp: eventMessages(r.whatsapp) } : {}),
      };
    })
    .filter((x): x is ArenaEvent => x !== null);
  raw.events = uniqueEventIds(raw.events as ArenaEvent[]);
  raw.maintenance = t.maintenance.map(maintenanceFromRow).filter((x): x is Maintenance => x !== null);
  raw.plans = (t.plans ?? []).map(planFromRow).filter((x): x is Plan => x !== null);

  const cfg = mergeConfig(raw);
  cfg.staffPass = ""; // never served from the sheet; the passcode lives in env
  return cfg;
}

/** Events `whatsapp` cell → which message family (blank / unknown = decided from id / title). */
function eventMessages(cell: string | undefined): ArenaEvent["whatsapp"] {
  const v = (cell ?? "").trim().toLowerCase();
  if (/^(league|ranking|ranking league)$/.test(v)) return "league";
  if (/^(training|group training)$/.test(v)) return "training";
  if (/^(cup|tournament|smashers cup)$/.test(v)) return "cup";
  if (/^(general|other|generic|event)$/.test(v)) return "general";
  return undefined;
}

/**
 * Every event needs its own id — registrations, capacity and "Registered ✓"
 * are keyed by it. When the owner copies a row and keeps the id (e.g. a second
 * "ranking-league"), the copy used to show the first event's details and its
 * registrations (client, 2026-12-25). The first row keeps the id; later
 * copies become `<id>-2`, `<id>-3` … (stable while the rows stay in order).
 */
export function uniqueEventIds<T extends { id: string }>(events: T[]): T[] {
  const seen = new Set<string>();
  return events.map((e) => {
    if (!seen.has(e.id)) {
      seen.add(e.id);
      return e;
    }
    let n = 2;
    while (seen.has(`${e.id}-${n}`)) n++;
    const id = `${e.id}-${n}`;
    seen.add(id);
    console.warn(`[sheet] Events: id "${e.id}" is used twice — the later row is "${id}". Give each event its own id.`);
    return { ...e, id };
  });
}

const DOW_FULL = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Inverse of {@link configFromTabs}. */
export function configToTabs(c: Config): ConfigTabs {
  const settings: Row[] = [
    ...[...TEXT_SETTINGS].map((key) => ({ key, value: String(c[key as keyof Config] ?? "") })),
    { key: "closingBuffer", value: String(c.closingBuffer) },
    { key: "cancelCutoff", value: String(c.cancelCutoff) },
    { key: "slideshowSeconds", value: String(c.slideshowSeconds) },
    { key: "dailyCodeLimit", value: String(c.dailyCodeLimit) },
    { key: "dailyMessageLimit", value: String(c.dailyMessageLimit) },
    { key: "dailyPaymentsPerCustomer", value: String(c.dailyPaymentsPerCustomer) },
    { key: "googleRating", value: c.googleRating != null ? String(c.googleRating) : "" },
    { key: "googleReviews", value: c.googleReviews != null ? String(c.googleReviews) : "" },
    ...[...SOCIAL_SETTINGS].map((key) => ({ key, value: c.social[key as keyof Config["social"]] })),
  ];
  return {
    settings,
    rates: c.pricing.sessions.map((s) => ({ id: s.id, label: s.label, price: String(s.price) })),
    hours: c.hours.map((h) => ({
      day: h.dateISO ? formatDate(h.dateISO) : h.day != null ? DOW_FULL[h.day] : "",
      open: h.closed ? "Closed" : formatTime(h.openMin),
      close: h.closed ? "Closed" : formatTime(h.closeMin),
      note: h.note,
    })),
    tables: c.tableList.map((t) => ({
      table: String(t.number),
      name: t.name,
      size: t.size,
      account: t.account ?? "",
      image: t.image ? (driveFileId(t.image.replace(/^\/api\/images\//, "")) ?? "") : "",
    })),
    events: c.events.map((e) => ({
      id: e.id,
      title: e.title,
      desc: e.desc,
      day: e.day,
      month: e.month,
      time: e.time,
      price: e.price,
      color: e.color,
      public: e.public ? "TRUE" : "FALSE",
      capacity: String(e.capacity),
      tables: formatNumList(e.tables),
      start: formatTime(e.startMin),
      end: formatTime(e.endMin),
      days: formatDays(e.days),
      date: e.dateISO ? formatDate(e.dateISO) : "",
      fee: e.fee ? String(e.fee) : "",
      account: e.account ?? "",
      status: "",
      image: e.image ? (driveFileId(e.image.replace(/^\/api\/images\//, "")) ?? "") : "",
      whatsapp: e.whatsapp ?? "",
    })),
    maintenance: c.maintenance.map((m) => ({
      id: m.id,
      tables: m.tables.length ? formatNumList(m.tables) : "all",
      date: m.dateISO ? formatDate(m.dateISO) : "",
      start: m.startMin != null ? formatTime(m.startMin) : "",
      end: m.endMin != null ? formatTime(m.endMin) : "",
      note: m.note,
    })),
    plans: c.plans.map((p) => ({
      id: p.id,
      name: p.name,
      price: String(p.price),
      period: p.period,
      desc: p.desc,
      discount: p.discount ? String(p.discount) : "",
      eventDiscount: p.eventDiscount ? String(p.eventDiscount) : "",
      active: p.active ? "TRUE" : "FALSE",
    })),
    images: c.images.map((i) => ({
      id: i.id,
      link: i.fileId,
      group: i.group,
      title: i.title,
      order: i.order ? String(i.order) : "",
      active: "TRUE",
      url: i.url ?? "",
    })),
  };
}
