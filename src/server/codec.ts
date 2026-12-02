/**
 * Row ⇄ entity conversion for the Google Sheets backend. A "row" is a plain
 * `Record<header, string>`; the sheet layout and value conventions are specified
 * in docs/13-sheets-schema.md. Parsers are deliberately forgiving because staff
 * edit the sheet by hand (Sheets may also reformat what they type).
 */

import type {
  ArenaEvent,
  Booking,
  BookingStatus,
  Config,
  Maintenance,
  PriceRule,
  Registration,
  RegistrationStatus,
  Weekday,
} from "@/types";
import { mergeConfig } from "@/lib/config";

export type Row = Record<string, string>;

// ── Scalar parsers / formatters ──

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** "17:00", "5:00", "17:00:00", "25:00" → day-minutes. Bare numbers ≤ 48 are hours. */
export function parseTime(v: string): number | null {
  const s = v.trim();
  if (!s) return null;
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n <= 48 ? Math.round(n * 60) : Math.round(n); // hours, else already minutes
  }
  return null;
}

export function formatTime(min: number): string {
  const h = Math.floor(min / 60);
  return `${String(h).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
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

/** `YYYY-MM-DD`, also accepting `DD/MM/YYYY`. Blank / invalid → null. */
export function parseDate(v: string): string | null {
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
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

/** WhatsApp-capable Pakistani mobile in canonical form: `03` + 9 digits. */
export function isWhatsAppMobile(phone: string): boolean {
  return /^03\d{9}$/.test(phone);
}

const BOOKING_STATUS: BookingStatus[] = [
  "held", "awaiting", "confirmed", "denied", "expired", "cancelled", "no-show",
];
const DECIDERS = ["admin", "auto", "staff"] as const;
const REG_STATUS: RegistrationStatus[] = ["confirmed", "cancelled"];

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
    players: parseInt0(r.players ?? "", 2) || 2,
    total: parseInt0(r.total ?? ""),
    status: oneOf(r.status ?? "", BOOKING_STATUS, "confirmed"),
  };
  if (r.baseTotal?.trim()) b.baseTotal = parseInt0(r.baseTotal);
  const cb = (r.cancelledBy ?? "").trim().toLowerCase();
  if (cb === "admin" || cb === "user") b.cancelledBy = cb;
  if (r.source?.trim()) b.source = r.source.trim();
  const created = parseDate(r.createdAt ?? "");
  if (created) b.createdAt = created;
  for (const k of ["holdExpiresAt", "submittedAt", "decidedAt"] as const) {
    const v = (r[k] ?? "").trim();
    if (v && !Number.isNaN(Date.parse(v))) b[k] = new Date(v).toISOString();
  }
  const by = (r.decidedBy ?? "").trim().toLowerCase();
  if ((DECIDERS as readonly string[]).includes(by)) b.decidedBy = by as Booking["decidedBy"];
  if (r.screenshot?.trim()) b.screenshot = r.screenshot.trim();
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
    players: String(b.players),
    durLabel: b.durLabel,
    baseTotal: b.baseTotal != null ? String(b.baseTotal) : "",
    total: String(b.total),
    status: b.status,
    cancelledBy: b.cancelledBy ?? "",
    source: b.source ?? "",
    holdExpiresAt: b.holdExpiresAt ?? "",
    submittedAt: b.submittedAt ?? "",
    decidedBy: b.decidedBy ?? "",
    decidedAt: b.decidedAt ?? "",
    screenshot: b.screenshot ?? "",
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
  };
}

export function registrationFromRow(r: Row): Registration | null {
  if (!r.id || !r.eventId) return null;
  return {
    id: r.id.trim(),
    phone: normalizePhone(r.phone ?? ""),
    name: (r.name ?? "").trim(),
    eventName: r.eventId.trim(),
    createdAt: parseDate(r.createdAt ?? "") ?? "",
    status: oneOf(r.status ?? "", REG_STATUS, "confirmed"),
  };
}

export function registrationToRow(r: Registration): Row {
  return {
    id: r.id,
    createdAt: r.createdAt,
    eventId: r.eventName,
    phone: r.phone,
    name: r.name,
    status: r.status,
  };
}

// ── Config (Settings + Rates + Events + Maintenance tabs) ──

export interface ConfigTabs {
  settings: Row[];
  rates: Row[];
  events: Row[];
  maintenance: Row[];
}

const NUMERIC_SETTINGS = new Set(["tables", "openFrom", "openTo"]);
const PRICING_SETTINGS = new Set(["defaultRate", "membership", "coaching"]);
const SOCIAL_SETTINGS = new Set(["ig", "fb", "wa"]);
const TEXT_SETTINGS = new Set([
  "arena", "heroEyebrow", "heroSub", "footerBlurb", "hoursWeekday", "hoursWeekend",
  "contactPhone", "contactEmail", "address",
  "bankName", "bankAccountTitle", "bankAccountNumber",
]);

/** Build a full `Config` from the four config tabs; gaps fall back to defaults. */
export function configFromTabs(t: ConfigTabs): Config {
  const raw: Record<string, unknown> = {};
  const pricing: Record<string, unknown> = {};
  const social: Record<string, unknown> = {};
  for (const row of t.settings) {
    const key = (row.key ?? "").trim();
    const value = row.value ?? "";
    if (!key || value.trim() === "") continue;
    if (NUMERIC_SETTINGS.has(key)) raw[key] = Number(value);
    else if (PRICING_SETTINGS.has(key)) pricing[key] = parseInt0(value);
    else if (SOCIAL_SETTINGS.has(key)) social[key] = value.trim();
    else if (TEXT_SETTINGS.has(key)) raw[key] = value;
  }

  pricing.rules = t.rates
    .map((r): PriceRule | null => {
      const from = parseTime(r.from ?? "");
      const to = parseTime(r.to ?? "");
      if (!r.id || from == null || to == null) return null;
      return {
        id: r.id.trim(),
        label: (r.label ?? "").trim(),
        from,
        to,
        price: parseInt0(r.price ?? ""),
        tables: parseNumList(r.tables ?? ""),
        days: parseDays(r.days ?? ""),
      };
    })
    .filter((x): x is PriceRule => x !== null);

  raw.pricing = pricing;
  raw.social = social;
  raw.events = t.events
    .map((r): ArenaEvent | null => {
      const startMin = parseTime(r.start ?? "");
      const endMin = parseTime(r.end ?? "");
      if (!r.id || !r.title || startMin == null || endMin == null) return null;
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
      };
    })
    .filter((x): x is ArenaEvent => x !== null);
  raw.maintenance = t.maintenance
    .map((r): Maintenance | null => {
      const table = parseInt0(r.table ?? "");
      if (!r.id || table < 1) return null;
      return { id: r.id.trim(), table, dateISO: parseDate(r.date ?? ""), note: (r.note ?? "").trim() };
    })
    .filter((x): x is Maintenance => x !== null);

  const cfg = mergeConfig(raw);
  cfg.staffPass = ""; // never served from the sheet; the passcode lives in env
  return cfg;
}

/** Inverse of {@link configFromTabs}. */
export function configToTabs(c: Config): ConfigTabs {
  const settings: Row[] = [
    ...[...TEXT_SETTINGS].map((key) => ({ key, value: String(c[key as keyof Config] ?? "") })),
    ...[...NUMERIC_SETTINGS].map((key) => ({ key, value: String(c[key as keyof Config]) })),
    ...[...PRICING_SETTINGS].map((key) => ({
      key,
      value: String(c.pricing[key as "defaultRate" | "membership" | "coaching"]),
    })),
    ...[...SOCIAL_SETTINGS].map((key) => ({ key, value: c.social[key as "ig" | "fb" | "wa"] })),
  ];
  return {
    settings,
    rates: c.pricing.rules.map((r) => ({
      id: r.id,
      label: r.label,
      from: formatTime(r.from),
      to: formatTime(r.to),
      price: String(r.price),
      tables: formatNumList(r.tables),
      days: formatDays(r.days),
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
      date: e.dateISO ?? "",
    })),
    maintenance: c.maintenance.map((m) => ({
      id: m.id,
      table: String(m.table),
      date: m.dateISO ?? "",
      note: m.note,
    })),
  };
}
