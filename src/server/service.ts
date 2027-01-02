/**
 * Backend business logic + authorization, independent of HTTP and of Google
 * Sheets (it runs on any `TableStore`). The capability matrix in
 * docs/06-user-roles.md is the spec; every guard lives here so route handlers
 * stay thin and the rules are unit-testable.
 */

import { errorText, type Alert } from "./alerts";
import { buildDriveNames, isDriveFileId, mayBeFileName } from "@/lib/images";
import type { Booking, Config, Decider, Registration, Session, User } from "@/types";
import { createHash, randomInt } from "node:crypto";
import type {
  BookingChange, CodePurpose, LoginResult, NewBooking, NewRegistration, NewUser, Profile, ProfileResult, ProfileUpdate, Quote, QuoteRequest,
} from "@/lib/data/types";
import { effectiveBooking, holdExpiry } from "@/lib/bookingStatus";
import { activePlan, bestDiscount, codeMessage, codeRejected, type Deal, type Discount } from "@/lib/discounts";
import {
  bookingTitle,
  cutoffLabel,
  eventOccurrences,
  isoLabel,
  registeredDates,
  regCancelOpen,
  registrationStart,
  registrationTotal,
  spotsLeft,
} from "@/lib/events";
import { computeTotal, sessionFor } from "@/lib/pricing";
import { businessNow, dayWindow } from "@/lib/hours";
import { unavailabilityReason } from "@/lib/occupancy";
import { clockLabel, SLOT_MINUTES } from "@/lib/time";
import { addDaysISO, arenaClock, minutesUntil, todayISO, weekdayOf } from "@/lib/date";
import {
  bookingFromRow,
  bookingToRow,
  configFromTabs,
  configToTabs,
  customerFromRow,
  customerToRow,
  leagueFromRow,
  leagueResultFromRow,
  dealFromRow,
  isWhatsAppMobile,
  matchName,
  normalizePhone,
  registrationFromRow,
  registrationToRow,
  type CustomerRecord,
  type Row,
} from "./codec";
import type { Ledger } from "./ledger";
import {
  accountingSettings,
  bookingSale,
  customerAccountName,
  idTime,
  paidOnline,
  receipt,
  refund,
  registrationSales,
  reversal,
  type AccountingSettings,
} from "./accounting";
import { TABS, type TableStore } from "./store";
import { hashPassword, safeEqual, verifyPassword } from "./crypto";
import type { KV } from "./storage";
import { createAppPhotos, photoId, type Photo, type PhotoStore } from "./photos";
import { buildLeagueBoard } from "@/lib/leagues";
import type { League, LeagueBoard, LeagueResult } from "@/types";
import type { BookingMessage, Decision, RegistrationMessage, WhatsApp } from "./whatsapp";
import { eventKind, eventKindFor, longDate, timeRange } from "./whatsapp";

/** How old the shared public bookings list may be (ms); the grid polls every few seconds anyway. */
const LIST_MAX_AGE_MS = 4000;

/** WhatsApp codes for sign-up and password reset (docs/14-whatsapp-booking.md). */

export const CODE_TTL_MS = 10 * 60_000;
export const CODE_MAX_ATTEMPTS = 5;
export const SENDS_PER_PHONE = 3; // per 15 minutes
export const SENDS_PER_IP = 10; // per hour (kept for reference; the IP guard below is stricter)

/**
 * IP-level protection (client, 2026-12-07): every action that sends a paid
 * WhatsApp message — plus wrong passwords — is counted per connection (IP). Too
 * many within the window → that IP is blocked from all of them for IP_BLOCK_MS.
 */
export const IP_LIMITS = {
  /** Sign-up / forgot-password codes. */
  code: { max: 5, windowMs: 15 * 60_000 },
  /** Booking payment screenshots (each sends a review to every staff number). */
  payment: { max: 10, windowMs: 60 * 60_000 },
  /** League / Group Training registrations (each sends a staff review). */
  registration: { max: 10, windowMs: 60 * 60_000 },
  /** Wrong passwords at login (brute force). */
  login: { max: 10, windowMs: 15 * 60_000 },
  /** Customers moving a booking (each sends a WhatsApp notice). */
  change: { max: 10, windowMs: 60 * 60_000 },
} as const;
export type IpAction = keyof typeof IP_LIMITS;
export const IP_BLOCK_MS = 60 * 60_000;

const tooManyFromIp = (minutes: number) =>
  new HttpError(
    429,
    "rate-limited",
    `Too many requests from your network. Please try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
  );

interface CodeState {
  hash: string;
  exp: number;
  attempts: number;
}

const screenshotKey = (bookingId: string) => `screenshots/${bookingId}`;
const otpKey = (purpose: CodePurpose, phone: string) => `otp/${purpose}/${phone}`;

/** A payment screenshot: an image, at most 5 MB. */
function checkScreenshot(file: { data: Uint8Array; contentType: string }) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.contentType)) {
    throw bad("Please upload a screenshot image (JPG, PNG, WebP or HEIC).");
  }
  if (file.data.byteLength > 5 * 1024 * 1024) throw bad("That image is too large (max 5 MB).");
}

/** New passwords: at least 6 characters. */
export const MIN_PASSWORD = 6;
function checkPassword(pw: string) {
  if (pw.length < MIN_PASSWORD) throw bad(`Choose a password of at least ${MIN_PASSWORD} characters.`);
  if (pw.length > 200) throw bad("Password too long.");
}

/**
 * A real account (can log in / owns the number): it has a password, or it was
 * created by sign-up (not a walk-in or an imported, phone-less customer).
 */
function isAccount(c: CustomerRecord): boolean {
  return !!c.passwordHash || (!c.walkIn && !!c.email && c.source !== "accounts-import");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** A plausible email address (light check — it's contact info, not a login). */
export function isValidEmail(v: string): boolean {
  return v.length <= 200 && EMAIL_RE.test(v);
}

/** A fresh customer record with every field present. */
export function newCustomer(over: Partial<CustomerRecord> & { phone: string }): CustomerRecord {
  return {
    firstName: "",
    lastName: "",
    passwordHash: "",
    walkIn: false,
    createdAt: "",
    source: "",
    email: "",
    resetHash: "",
    resetExpires: "",
    resetAttempts: 0,
    resetSent: [],
    account: "",
    discount: 0,
    plan: "",
    planUntil: "",
    updatedAt: "",
    updatedWhat: "",
    photo: "",
    ...over,
  };
}

/** Who is calling: an optional customer session and/or an unlocked staff gate. */
export interface Caller {
  customer: Session | null;
  staff: boolean;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const forbidden = (msg = "Not allowed") => new HttpError(403, "forbidden", msg);
const bad = (msg: string) => new HttpError(400, "bad-request", msg);

/** "Today" for business rules is the arena's date (same helper as the UI). */
export function arenaToday(now: Date): string {
  return todayISO(now);
}

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function durationText(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
}

function newId(prefix: string, now: Date): string {
  return `${prefix}${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toSession(c: CustomerRecord): Session {
  return { role: "user", phone: c.phone, firstName: c.firstName, lastName: c.lastName };
}

const STAMP_FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Karachi",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** Customers `updatedAt`: readable arena time for the owner, e.g. "6 Dec 2026, 4:35 PM". */
export function changeStamp(d: Date): string {
  return STAMP_FMT.format(d).replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
}

/** The public URL of a stored profile picture (`/api/photos/<id>`). */
export const photoUrl = (ref: string) => (ref ? `/api/photos/${encodeURIComponent(photoId(ref))}` : undefined);

function toProfile(c: CustomerRecord): Profile {
  const photo = photoUrl(c.photo);
  return {
    phone: c.phone, firstName: c.firstName, lastName: c.lastName, email: c.email, memberSince: c.createdAt,
    ...(photo ? { photo } : {}),
  };
}

/**
 * Hide other people's personal data: no phone and no amount. The name stays so
 * the booking chart can show who booked each slot (client request, 2026-12-05).
 */
export function redactBooking(b: Booking): Booking {
  return {
    id: b.id,
    phone: "",
    firstName: b.firstName,
    lastName: b.lastName,
    tables: b.tables,
    dateISO: b.dateISO,
    startMin: b.startMin,
    endMin: b.endMin,
    durLabel: b.durLabel,
    session: b.session,
    total: 0,
    status: b.status,
    // Not personal: lets the grid show "On hold" with a countdown.
    ...(b.status === "held" && b.holdExpiresAt ? { holdExpiresAt: b.holdExpiresAt } : {}),
  };
}

/** The owner's own booking: storage links are replaced by a flag. */
function forOwner(b: Booking): Booking {
  return { ...b, screenshot: b.screenshot ? "uploaded" : undefined };
}

export function redactRegistration(r: Registration): Registration {
  return { ...r, phone: "", name: "", screenshot: undefined, decidedBy: undefined };
}

/** The owner's own registration: the storage link becomes a flag. */
function regForOwner(r: Registration): Registration {
  return { ...r, screenshot: r.screenshot ? "uploaded" : undefined };
}


export interface ServiceOptions {
  store: TableStore;
  /** Staff passcode from env; when unset the staff gate can never unlock. */
  staffPasscode?: string;
  now?: () => Date;
  /** Private storage: payment screenshots, login codes, rate limits. */
  kv?: KV;
  /** WhatsApp sender (Meta Cloud API, or the dev outbox). Absent = login codes unavailable. */
  whatsapp?: WhatsApp;
  /** Mixed into login-code hashes (SESSION_SECRET). */
  secret?: string;
  /** Staff-facing link to a booking's screenshot, written to the sheet's `screenshot` column. */
  screenshotLink?: (bookingId: string) => string;
  /**
   * The books (General Entries + Chart of Accounts). Absent = no accounting
   * sync. Even when present, nothing is posted unless Settings
   * `accountingSync` = TRUE and `accountingFrom` is set.
   */
  ledger?: Ledger;
  /**
   * Run a task after the response is sent (Next's `after`). Absent = run it
   * inline (tests). Accounting failures are logged, never shown to customers.
   */
  defer?: (task: () => Promise<void>) => void;
  /** Photo files shared with the app's Google account (lets sheet cells name a photo, e.g. `league.jpg`). */
  photos?: { listImages(): Promise<{ id: string; name: string }[]> };
  /** Where players' profile pictures are kept (Drive when set up, else app storage on `kv`). */
  playerPhotos?: PhotoStore;
  /** Email the club when something breaks (server/alerts.ts); never throws. */
  alert?: Alert;
}

export function createService({
  store,
  staffPasscode,
  now = () => new Date(),
  kv,
  whatsapp: rawWhatsApp,
  secret = "dev",
  screenshotLink,
  ledger,
  defer,
  photos,
  playerPhotos,
  alert = async () => {},
}: ServiceOptions) {
  const pictures = playerPhotos ?? (kv ? createAppPhotos(kv) : null);

  // ── Club-wide WhatsApp budget (client, 2026-12-25) ──
  // Every message is billed, so the whole site sends at most Settings
  // `dailyMessageLimit` per arena day (a staff review counts once per staff
  // number). Actions that would send one check `messagesLeft` first and refuse
  // with "busy"; anything still over the budget is dropped (and logged once).
  const messageKey = () => `rate/global/messages/${arenaToday(now())}`;
  async function messagesLeft(n: number): Promise<boolean> {
    if (!kv) return true;
    const cap = (await getConfig()).dailyMessageLimit;
    return ((await kv.getJSON<number>(messageKey())) ?? 0) + n <= cap;
  }
  async function spendMessages(n: number, what: string): Promise<boolean> {
    if (!kv) return true;
    const cap = (await getConfig()).dailyMessageLimit;
    const key = messageKey();
    const used = (await kv.getJSON<number>(key)) ?? 0;
    if (used + n > cap) {
      const flag = `${key}/logged`;
      if (!(await kv.getJSON<boolean>(flag))) {
        await alert("WhatsApp daily message limit reached", `Limit ${cap} (Settings dailyMessageLimit). No WhatsApp messages (codes, confirmations, staff reviews) go out until tomorrow. Last one held back: ${what}.`);
        await kv.setJSON(flag, true);
      }
      return false;
    }
    await kv.setJSON(key, used + n);
    return true;
  }
  const REVIEWS = new Set(["sendPaymentReview", "sendRegistrationReview"]);
  const whatsapp: WhatsApp | undefined = rawWhatsApp
    ? new Proxy(rawWhatsApp, {
        get(target, prop, receiver) {
          const value = Reflect.get(target, prop, receiver);
          if (typeof prop !== "string" || !prop.startsWith("send") || typeof value !== "function") return value;
          return async (...args: unknown[]) => {
            const n = REVIEWS.has(prop) ? Math.max(1, target.staffCount) : 1;
            if (!(await spendMessages(n, prop))) return;
            return (value as (...a: unknown[]) => Promise<void>).apply(target, args);
          };
        },
      })
    : undefined;
  const busyMessages = () =>
    new HttpError(429, "busy", "We can't take this online right now — please try again later, or WhatsApp us.");

  /**
   * Per customer: payment screenshots (bookings + registrations together) per
   * arena day, Settings `dailyPaymentsPerCustomer` (default 3). Staff aren't limited.
   */
  async function paymentAllowance(phone: string): Promise<void> {
    if (!kv) return;
    const cap = (await getConfig()).dailyPaymentsPerCustomer;
    const key = `rate/customer/payments/${phone}/${arenaToday(now())}`;
    const used = (await kv.getJSON<number>(key)) ?? 0;
    if (used >= cap) {
      throw new HttpError(
        429,
        "too-many-payments",
        `You've already sent ${cap} payment screenshot${cap === 1 ? "" : "s"} today. Please WhatsApp us if you need help.`,
      );
    }
    await kv.setJSON(key, used + 1);
  }
  /** The public Leagues page, kept a minute per server (Customers is a big tab). */
  let boardCache: { at: number; board: LeagueBoard } | null = null;
  const needKV = () => {
    if (!kv) throw new HttpError(503, "backend-not-configured", "Storage is not configured");
    return kv;
  };
  /** Minutes this IP is still blocked for (0 = not blocked). No storage / IP → never blocked. */
  async function ipBlockedFor(ip: string | undefined): Promise<number> {
    if (!kv || !ip) return 0;
    const until = (await kv.getJSON<{ until: number }>(`block/ip/${ip}`))?.until ?? 0;
    const left = until - now().getTime();
    return left > 0 ? Math.ceil(left / 60_000) : 0;
  }

  /**
   * Count one `action` from this IP. Returns the minutes it is blocked for
   * (0 = go ahead). Going over the action's limit blocks the IP for IP_BLOCK_MS.
   */
  async function ipGuard(action: IpAction, ip: string | undefined): Promise<number> {
    if (!kv || !ip) return 0;
    const blocked = await ipBlockedFor(ip);
    if (blocked) return blocked;
    const { max, windowMs } = IP_LIMITS[action];
    const t = now().getTime();
    const key = `rate/ip/${action}/${ip}`;
    const hits = [...((await kv.getJSON<number[]>(key)) ?? []).filter((x) => x > t - windowMs), t];
    await kv.setJSON(key, hits);
    if (hits.length > max) {
      await kv.setJSON(`block/ip/${ip}`, { until: t + IP_BLOCK_MS, action });
      console.warn(`[ip-guard] blocked ${ip} for ${IP_BLOCK_MS / 60_000} min after ${hits.length} ${action} requests`);
      return Math.ceil(IP_BLOCK_MS / 60_000);
    }
    return 0;
  }

  const needWA = () => {
    if (!whatsapp) {
      throw new HttpError(503, "whatsapp-unavailable", "WhatsApp codes aren't available right now. Please try again later.");
    }
    return whatsapp;
  };
  const codeHash = (phone: string, code: string) =>
    createHash("sha256").update(`${secret}:${phone}:${code}`).digest("hex");

  /** Check (and consume) a WhatsApp code; returns the error, or null when it's right. */
  async function checkCode(phone: string, rawCode: unknown, purpose: CodePurpose): Promise<LoginResult["error"] | null> {
    const code = str(rawCode, 10).replace(/\D/g, "");
    const store_ = needKV();
    const key = otpKey(purpose, phone);
    const state = await store_.getJSON<CodeState>(key);
    if (!state || state.exp < now().getTime()) return "expired";
    if (state.attempts >= CODE_MAX_ATTEMPTS) return "too-many-attempts";
    if (!safeEqual(codeHash(phone, code), state.hash)) {
      await store_.setJSON(key, { ...state, attempts: state.attempts + 1 });
      return "bad-code";
    }
    await store_.delete(key); // single use
    return null;
  }
  // ── Readers ──
  async function getConfig(): Promise<Config> {
    // Hours / Tables are newer tabs: if a sheet doesn't have them yet, use the defaults.
    const optional = (tab: (typeof TABS)[keyof typeof TABS]) => store.read(tab).catch(() => []);
    const [settings, rates, hours, tables, events, maintenance, plans, images, texts] = await Promise.all([
      store.read(TABS.settings),
      store.read(TABS.rates),
      optional(TABS.hours),
      optional(TABS.tables),
      store.read(TABS.events),
      store.read(TABS.maintenance),
      optional(TABS.plans),
      optional(TABS.images),
      optional(TABS.texts),
    ]);
    const rows = (xs: { row: Record<string, string> }[]) => xs.map((x) => x.row);
    // Only ask Drive for file names when a cell looks like one (links / ids need no lookup).
    const qrRow = settings.find((x) => /^(bankqr|qr|qrcode|bankqrcode)$/i.test((x.row.key ?? "").trim()));
    const cells = [...events.map((x) => x.row.image), ...tables.map((x) => x.row.image), ...images.map((x) => x.row.link), qrRow?.row.value];
    const driveNames =
      photos && cells.some((v) => mayBeFileName(v ?? "") && !isDriveFileId((v ?? "").trim()))
        ? buildDriveNames(await photos.listImages().catch(() => []))
        : undefined;
    return configFromTabs({
      settings: rows(settings),
      rates: rows(rates),
      hours: rows(hours),
      tables: rows(tables),
      events: rows(events),
      maintenance: rows(maintenance),
      plans: rows(plans),
      images: rows(images),
      texts: rows(texts),
      driveNames,
    });
  }

  /** Deals tab (server-only). A sheet without the tab simply has no deals. */
  async function readDeals(): Promise<Deal[]> {
    const rows = await store.read(TABS.deals).catch(() => []);
    return rows.map((x) => dealFromRow(x.row)).filter((d): d is Deal => d !== null);
  }

  /**
   * Bookings with the hold / approval timers applied as of now: `value` is the
   * effective booking (expired holds, auto-confirms), `stored` is the sheet row.
   */
  /** Bookings, always fresh — `maxAgeMs` only for the public list (listBookings), never before a write. */
  async function readBookings(opts: { maxAgeMs?: number } = {}) {
    const t = now();
    return (await store.read(TABS.bookings, opts.maxAgeMs ? { maxAgeMs: opts.maxAgeMs } : { fresh: true }))
      .map((s) => ({ rowNumber: s.rowNumber, raw: s.row, stored: bookingFromRow(s.row) }))
      .filter((x): x is { rowNumber: number; raw: Row; stored: Booking } => x.stored !== null)
      .map((x) => ({ ...x, value: effectiveBooking(x.stored, t) }));
  }

  type BookingHit = Awaited<ReturnType<typeof readBookings>>[number];

  /**
   * Two customers can pass the availability check in the same second (the
   * sheet has no locks). So after writing, re-read: if a booking in an
   * EARLIER row now takes any of our tables at that time, the earlier row won
   * and ours must give way. Every writer applies the same rule, so exactly one
   * of two clashing bookings survives.
   */
  async function lostRace(cfg: Config, b: Booking): Promise<boolean> {
    const rows = await readBookings();
    const mine = rows.find((x) => x.value.id === b.id);
    if (!mine) return false;
    const earlier = rows.filter((x) => x.rowNumber < mine.rowNumber).map((x) => x.value);
    const dow = weekdayOf(b.dateISO);
    return b.tables.some(
      (table) =>
        unavailabilityReason({ config: cfg, bookings: earlier, table, dateISO: b.dateISO, dow, startMin: b.startMin, endMin: b.endMin, now: now(), ignoreBookingId: b.id }) === "booking",
    );
  }
  const raceLost = () =>
    new HttpError(409, "slot-taken", "Sorry — someone booked that slot a moment before you. Please pick another slot.");

  /** Update a booking row, keeping columns the app doesn't own (voucher, reversal…). */
  async function writeBooking(hit: Pick<BookingHit, "rowNumber" | "raw">, b: Booking) {
    await store.update(TABS.bookings, hit.rowNumber, { ...hit.raw, ...bookingToRow(b) });
  }

  /** Resolve the club's table names (e.g. "DC203") for a WhatsApp message. */
  async function forMessage(b: Booking): Promise<BookingMessage> {
    const cfg = await getConfig().catch(() => null);
    return { ...b, tablesLabel: bookingTitle(b.tables, cfg?.tableList ?? []) };
  }

  /** Run after the response is sent when the host supports it (Next `after`), else inline (tests). */
  async function afterResponse(task: () => Promise<void>): Promise<void> {
    if (defer) defer(task);
    else await task();
  }

  /** Notify without failing the request: a WhatsApp outage must not undo a decision. */
  async function notify(fn: () => Promise<void>, what: string) {
    try {
      await fn();
    } catch (e) {
      await alert("A WhatsApp message could not be sent", `${what}: ${errorText(e)}`);
    }
  }

  /** Post the sale for a booking that just became confirmed (once; after the response). */
  async function postConfirmed(b: Booking, raw: Row) {
    if (vouchers(raw.voucher).length) return;
    await later(async () => {
      const acc = await accounting();
      if (acc && b.createdAt && b.createdAt >= acc.from) await postBooking(await getConfig(), b, acc);
    });
  }

  /**
   * Apply a staff Confirm/Deny tap once (idempotent: only an `awaiting` booking
   * or registration changes). Registration ids start with "r".
   */
  async function decide(id: string, decision: Decision, by: Decider): Promise<Booking | Registration> {
    if (id.startsWith("r")) return decideRegistration(id, decision, by);
    return decideBooking(id, decision, by);
  }

  async function decideBooking(id: string, decision: Decision, by: Decider): Promise<Booking> {
    const hit = (await readBookings()).find((x) => x.value.id === id);
    if (!hit) throw new HttpError(404, "not-found", "Booking not found");
    // Already decided — including an auto-confirm that happened first — is a no-op.
    if (hit.stored.status !== "awaiting" || hit.value.status !== "awaiting") return hit.value;
    const updated: Booking = {
      ...hit.stored,
      status: decision === "confirm" ? "confirmed" : "denied",
      decidedBy: by,
      decidedAt: now().toISOString(),
    };
    await writeBooking(hit, updated);
    if (updated.status === "confirmed") await postConfirmed(updated, hit.raw);
    const wa = whatsapp;
    if (wa) {
      await notify(
        async () => {
          const m = await forMessage(updated);
          await (decision === "confirm" ? wa.sendConfirmed(m) : wa.sendDenied(m));
        },
        `notify ${decision} ${id}`,
      );
    }
    return updated;
  }

  /** Event title + "days · time" for a registration's WhatsApp messages. */
  function regMessage(r: Registration, cfg: Config | null): RegistrationMessage {
    const event = cfg?.events.find((e) => e.id === r.eventName);
    const days = (r.dates ?? []).map(isoLabel).join(", ");
    const time = event ? `${clockLabel(event.startMin)} – ${clockLabel(event.endMin)}` : "";
    return {
      id: r.id,
      phone: r.phone,
      name: r.name,
      event: event?.title ?? r.eventName,
      kind: event ? eventKindFor(event) : eventKind(r.eventName),
      when: [days, time].filter(Boolean).join(" · ") || "See the events page",
      dates: (r.dates ?? []).map(longDate).join(" & ") || "See the events page",
      time: event ? timeRange(event.startMin, event.endMin) : "",
      start: event ? clockLabel(event.startMin) : "",
      total: r.total ?? 0,
    };
  }

  /** Staff decision on a registration's payment; a confirmation posts the sale. */
  async function decideRegistration(id: string, decision: Decision, by: Decider): Promise<Registration> {
    const hit = (await readRegistrations()).find((x) => x.value.id === id);
    if (!hit) throw new HttpError(404, "not-found", "Registration not found");
    if (hit.value.status !== "awaiting") return hit.value; // already decided / cancelled
    const updated: Registration = {
      ...hit.value,
      status: decision === "confirm" ? "confirmed" : "denied",
      decidedBy: by,
      decidedAt: now().toISOString(),
    };
    await store.update(TABS.registrations, hit.rowNumber, { ...hit.raw, ...registrationToRow(updated) });
    const cfg = await getConfig().catch(() => null);
    if (updated.status === "confirmed" && cfg) await postRegistrationOnce(cfg, updated, hit.raw);
    const wa = whatsapp;
    if (wa) {
      const m = regMessage(updated, cfg);
      await notify(
        () => (decision === "confirm" ? wa.sendRegistrationConfirmed(m) : wa.sendRegistrationDenied(m)),
        `notify registration ${decision} ${id}`,
      );
    }
    return updated;
  }

  /** Post a confirmed registration's sales (once; after the response). */
  async function postRegistrationOnce(cfg: Config, r: Registration, raw: Row) {
    if (vouchers(raw.voucher).length) return;
    await later(async () => {
      const acc = await accounting();
      if (acc && r.createdAt >= acc.from) await postRegistration(cfg, r, acc);
    });
  }

  async function readCustomers() {
    return (await store.read(TABS.customers, { fresh: true }))
      .map((s) => ({ rowNumber: s.rowNumber, raw: s.row, value: customerFromRow(s.row) }))
      .filter((x): x is { rowNumber: number; raw: Row; value: CustomerRecord } => x.value !== null);
  }

  async function readRegistrations() {
    return (await store.read(TABS.registrations, { fresh: true }))
      .map((s) => ({ rowNumber: s.rowNumber, raw: s.row, value: registrationFromRow(s.row) }))
      .filter((x): x is { rowNumber: number; raw: Row; value: Registration } => x.value !== null);
  }

  type CustomerHit = { rowNumber: number; raw?: Row; value: CustomerRecord };

  async function findCustomer(phone: string, list?: CustomerHit[]): Promise<CustomerHit | null> {
    const p = normalizePhone(phone);
    if (!p) return null;
    return (list ?? (await readCustomers())).find((c) => c.value.phone === p) ?? null;
  }

  /**
   * A phone-less (imported) customer whose name matches **exactly** (spelling and
   * case; extra spaces ignored). Ambiguous names (2+ candidates) never match.
   */
  function findByExactName(list: CustomerHit[], first: string, last: string): CustomerHit | null {
    const want = matchName(first, last);
    const hits = list.filter(
      (c) => !c.value.phone && matchName(c.value.firstName, c.value.lastName) === want,
    );
    return hits.length === 1 ? hits[0] : null;
  }

  // ── Discounts ──
  /** The best discount for this customer (deals, promo code, personal %, membership). */
  async function discountFor(
    cfg: Config,
    phone: string,
    ctx: { kind: "booking" | "event"; base: number; dateISO: string; startMin?: number; session?: string; eventId?: string; code: string },
  ): Promise<Discount> {
    const [deals, customer] = await Promise.all([readDeals(), findCustomer(phone)]);
    const c = customer?.value;
    return bestDiscount(deals, {
      ...ctx,
      dow: weekdayOf(ctx.dateISO),
      phone,
      personalPercent: c?.discount ?? 0,
      plan: c ? activePlan(cfg.plans, c.plan, c.planUntil, ctx.dateISO) : null,
    });
  }

  const codeError = (d: Discount, code: string, what = "booking") =>
    codeRejected(d.codeStatus) ? bad(`${codeMessage(d.codeStatus, code.toUpperCase(), what)} Remove it or try another.`) : null;

  // ── Accounting sync (append-only; see src/server/accounting.ts) ──
  /** Run after the response (or inline in tests); failures are logged and retried by `syncAccounting`. */
  async function later(task: () => Promise<void>): Promise<void> {
    const run = () => task().catch((e) => alert("Accounting post failed (it will retry)", errorText(e)));
    if (defer) defer(run);
    else await run();
  }

  /** Accounting settings when the sync is switched on (and a ledger is attached), else null. */
  async function accounting(): Promise<AccountingSettings | null> {
    if (!ledger) return null;
    const rows = (await store.read(TABS.settings)).map((x) => x.row);
    const acc = accountingSettings(rows);
    return acc.enabled ? acc : null;
  }

  /**
   * The customer's account in the Chart of Accounts, creating it on first use
   * (and remembering it in the Customers `account` column).
   */
  async function customerAccount(phone: string, first: string, last: string, acc: AccountingSettings): Promise<string> {
    const hit = await findCustomer(phone);
    if (hit?.value.account) return hit.value.account;
    const c = hit?.value;
    // Their exact name is theirs if they came from the books, or signed up before
    // the sync started (the accountant opened their account by hand).
    const owns = !!c && (c.source === "accounts-import" || (!!c.createdAt && c.createdAt < acc.from));
    const { name, isNew } = customerAccountName(
      c?.firstName || first,
      c?.lastName || last,
      phone,
      await ledger!.accountNames(),
      owns,
    );
    if (isNew) await ledger!.addAccount(name, acc.customerCategory);
    // Re-read just before writing: the ledger calls above take seconds, and the
    // customer may have changed their details / password meanwhile — only the
    // `account` cell is ours to set.
    const fresh = await findCustomer(phone);
    if (fresh?.raw && !fresh.value.account) {
      await store.update(TABS.customers, fresh.rowNumber, { ...fresh.raw, account: name });
    }
    return name;
  }

  /** Write ledger bookkeeping columns (voucher / reversal) onto a row, keeping everything else. */
  async function markRow(tab: typeof TABS.bookings | typeof TABS.registrations, id: string, cols: Row) {
    const rows = await store.read(tab, { fresh: true });
    const hit = rows.find((x) => (x.row.id ?? "").trim() === id);
    if (hit) await store.update(tab, hit.rowNumber, { ...hit.row, ...cols });
  }

  const vouchers = (v: string | undefined) =>
    (v ?? "").split(/[,;\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0);

  // Bank receipts (BRV) — client, 2026-12-25. Bookkeeping columns on the row:
  // `receipt` = the BRV number ("pending" while it's due but not posted yet, e.g.
  // no Settings receiptAccount or the post failed — the sync retries it), and
  // `refund` = the JV that reversed it. A BRV is only ever posted together with
  // (right after) its SJV, so rows from before this change never get one.

  /** The BRV for a paid booking / registration (dated the day it was confirmed). */
  function receiptFor(x: Booking | Registration, saleNos: number[], customer: string, acc: AccountingSettings) {
    const booking = "tables" in x;
    return receipt({
      dateISO: x.decidedAt ? todayISO(new Date(x.decidedAt)) : arenaToday(now()),
      amount: x.total ?? 0,
      bankAccount: acc.receiptAccount,
      customerAccount: customer,
      saleNos,
      what: booking ? "online booking" : "online registration",
      ref: x.id,
    });
  }

  /** Post a due BRV right after its SJV(s); returns the `receipt` cell to store. */
  async function postReceipt(x: Booking | Registration, saleNos: number[], customer: string, acc: AccountingSettings): Promise<string> {
    if (!paidOnline(x)) return "";
    if (!acc.receiptAccount) {
      console.warn(`[accounting] ${x.id}: paid online but Settings receiptAccount is blank — BRV left pending`);
      return "pending";
    }
    try {
      const [no] = await ledger!.post([receiptFor(x, saleNos, customer, acc)]);
      return String(no);
    } catch (e) {
      await alert("Bank receipt (BRV) post failed — will retry", `${x.id}: ${errorText(e)}`);
      return "pending";
    }
  }

  /** Reverse a posted BRV (refund JV), once. */
  async function refundReceipt(x: Booking | Registration, raw: Row, customer: string, acc: AccountingSettings): Promise<Row> {
    const brvNo = vouchers(raw.receipt)[0];
    if (!brvNo || vouchers(raw.refund).length || !acc.receiptAccount) return {};
    const brv = receiptFor(x, vouchers(raw.voucher), customer, acc);
    const why = "tables" in x ? "booking cancelled" : "registration cancelled";
    const [no] = await ledger!.post([refund(brv, brvNo, arenaToday(now()), why)]);
    return { refund: String(no) };
  }

  /** Post the SJV (and, when paid online, the BRV) for a confirmed booking that hasn't been posted yet. */
  async function postBooking(cfg: Config, b: Booking, acc: AccountingSettings) {
    const account = await customerAccount(b.phone, b.firstName, b.lastName, acc);
    const [no] = await ledger!.post([bookingSale(cfg, b, account)]);
    const brv = await postReceipt(b, [no], account, acc);
    await markRow(TABS.bookings, b.id, { voucher: String(no), ...(brv ? { receipt: brv } : {}) });
  }

  /** Reverse a posted booking (JV), once — and its bank receipt (refund). */
  async function reverseBooking(cfg: Config, b: Booking, saleNo: number, acc: AccountingSettings, raw: Row = {}) {
    const account = await customerAccount(b.phone, b.firstName, b.lastName, acc);
    const sale = bookingSale(cfg, { ...b, status: "confirmed" }, account);
    const [no] = await ledger!.post([reversal(sale, saleNo, arenaToday(now()), "booking cancelled")]);
    const back = await refundReceipt(b, raw, account, acc);
    await markRow(TABS.bookings, b.id, { reversal: String(no), ...back });
  }

  async function postRegistration(cfg: Config, r: Registration, acc: AccountingSettings) {
    const event = cfg.events.find((e) => e.id === r.eventName);
    if (!event) return;
    const account = await customerAccount(r.phone, r.name, "", acc);
    const sales = registrationSales(event, r, account);
    if (!sales.length) return;
    const nos = await ledger!.post(sales);
    const brv = await postReceipt(r, nos, account, acc);
    await markRow(TABS.registrations, r.id, { voucher: nos.join(","), ...(brv ? { receipt: brv } : {}) });
  }

  async function reverseRegistration(cfg: Config, r: Registration, saleNos: number[], acc: AccountingSettings, raw: Row = {}) {
    const event = cfg.events.find((e) => e.id === r.eventName);
    if (!event) return;
    const account = await customerAccount(r.phone, r.name, "", acc);
    const sales = registrationSales(event, r, account);
    if (sales.length !== saleNos.length) return; // edited since — leave it to the accountant
    const today = arenaToday(now());
    const nos = await ledger!.post(sales.map((v, i) => reversal(v, saleNos[i], today, "registration cancelled")));
    const back = await refundReceipt(r, raw, account, acc);
    await markRow(TABS.registrations, r.id, { reversal: nos.join(","), ...back });
  }

  /** Sync: post a BRV left pending (Settings receiptAccount filled in later, or a failed post). */
  async function postPendingReceipt(x: Booking | Registration, raw: Row, acc: AccountingSettings): Promise<boolean> {
    if ((raw.receipt ?? "").trim() !== "pending" || !acc.receiptAccount) return false;
    const booking = "tables" in x;
    const account = booking
      ? await customerAccount(x.phone, x.firstName, x.lastName, acc)
      : await customerAccount(x.phone, x.name, "", acc);
    const [no] = await ledger!.post([receiptFor(x, vouchers(raw.voucher), account, acc)]);
    raw.receipt = String(no);
    await markRow(booking ? TABS.bookings : TABS.registrations, x.id, { receipt: String(no) });
    return true;
  }

  return {
    arenaToday: () => arenaToday(now()),

    // ── Config ──
    getConfig,

    async saveConfig(caller: Caller, config: Config): Promise<Config> {
      if (!caller.staff) throw forbidden();
      const tabs = configToTabs(config);
      await store.replaceAll(TABS.settings, tabs.settings);
      await store.replaceAll(TABS.rates, tabs.rates);
      await store.replaceAll(TABS.hours, tabs.hours);
      await store.replaceAll(TABS.tables, tabs.tables);
      await store.replaceAll(TABS.events, tabs.events);
      await store.replaceAll(TABS.maintenance, tabs.maintenance);
      return getConfig();
    },

    // ── Bookings ──
    async listBookings(caller: Caller): Promise<Booking[]> {
      // Busy times (client, 2026-12-28): everyone looking at the grid within a few seconds
      // shares one sheet read; booking, paying and cancelling still read fresh.
      const all = (await readBookings({ maxAgeMs: LIST_MAX_AGE_MS })).map((x) => x.value);
      if (caller.staff) return all;
      const mine = caller.customer?.phone;
      return all.map((b) => (mine && b.phone === mine ? forOwner(b) : redactBooking(b)));
    },

    /**
     * Customers **hold** a slot (`held`, 10 minutes to upload the bank-transfer
     * screenshot — docs/14-whatsapp-booking.md). Staff walk-ins are confirmed
     * (and posted to the books) straight away.
     */
    async createBooking(caller: Caller, input: NewBooking): Promise<Booking> {
      // Every online booking belongs to an account (staff may book for anyone).
      if (!caller.staff && !caller.customer) {
        throw new HttpError(401, "login-required", "Please log in or create an account to book.");
      }
      const [cfg, bookingRows] = await Promise.all([getConfig(), readBookings()]);
      const tables = Array.isArray(input.tables) ? [...new Set(input.tables)] : [];
      const { startMin, endMin } = input;
      const dateISO = str(input.dateISO, 10);
      if (!tables.length || !tables.every((t) => isInt(t) && t >= 1 && t <= cfg.tables)) {
        throw bad("Choose at least one valid table.");
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) throw bad("Invalid date.");
      // Any start minute (e.g. 6:06 PM); the length is whole 30-minute steps, at least 30 min.
      if (
        !isInt(startMin) || !isInt(endMin) || endMin - startMin < SLOT_MINUTES ||
        (endMin - startMin) % SLOT_MINUTES !== 0
      ) {
        throw bad("Invalid time range.");
      }
      // Within that day's opening hours, ending by the last-booking time.
      const window = dayWindow(cfg, dateISO, weekdayOf(dateISO));
      if (!caller.staff) {
        if (!window) throw bad("The club is closed on that day.");
        if (startMin < window.openMin || endMin > window.lastEndMin) {
          throw bad("That time is outside booking hours. Please pick another slot.");
        }
      }
      const session = sessionFor(cfg, str(input.session, 40));
      if (!session) throw bad("Please choose a session type.");

      // Business day: after midnight until last night's closing it is still last night.
      const today = businessNow(cfg, arenaClock(now())).dateISO;
      if (!caller.staff && (dateISO < today || dateISO > addDaysISO(today, 13))) {
        throw bad("That date can't be booked online.");
      }
      // A start time that has already passed (5 min grace for clock drift).
      if (!caller.staff && minutesUntil(dateISO, startMin, arenaClock(now())) < -5) {
        throw bad("That time has already passed. Please pick a later slot.");
      }

      // Identity: customers book as themselves; staff book for anyone.
      let phone: string, firstName: string, lastName: string;
      if (caller.staff) {
        phone = normalizePhone(str(input.phone));
        firstName = str(input.firstName);
        lastName = str(input.lastName);
      } else {
        ({ phone, firstName, lastName } = caller.customer!);
      }

      // Re-check availability against fresh data right before writing.
      const bookings = bookingRows.map((x) => x.value);
      const dow = weekdayOf(dateISO);
      const reasons = tables.map((table) => ({
        table,
        reason: unavailabilityReason({ config: cfg, bookings, table, dateISO, dow, startMin, endMin, now: now() }),
      }));
      const clash = reasons.filter((r) => r.reason !== null);
      if (clash.length) {
        const names = clash.map((r) => r.table).join(", ");
        const closed = clash.every((r) => r.reason === "maintenance");
        throw new HttpError(
          409,
          "slot-taken",
          closed
            ? `Sorry — table ${names} is closed at that time. Please pick another slot.`
            : `Sorry — table ${names} was just taken. Please pick another slot.`,
        );
      }

      const computed = computeTotal(cfg, session.id, tables, (endMin - startMin) / SLOT_MINUTES);
      // Customers get the best discount they qualify for (staff set the total themselves).
      let discount: Discount = { amount: 0, label: "", codeStatus: "none" };
      if (!caller.staff) {
        discount = await discountFor(cfg, phone, {
          kind: "booking", base: computed, dateISO, startMin, session: session.id, code: str(input.promoCode, 40),
        });
        const err = codeError(discount, str(input.promoCode, 40));
        if (err) throw err;
      }
      const booking: Booking = {
        id: newId("b", now()),
        phone,
        firstName,
        lastName,
        tables,
        dateISO,
        startMin,
        endMin,
        durLabel: str(input.durLabel, 40) || durationText(endMin - startMin),
        session: session.id,
        total: caller.staff && isInt(input.total) ? input.total : computed - discount.amount,
        status: caller.staff ? "confirmed" : "held",
        createdAt: today,
      };
      if (caller.staff) booking.decidedBy = "staff";
      else booking.holdExpiresAt = holdExpiry(now());
      if (discount.amount > 0) {
        booking.baseTotal = computed;
        booking.deal = discount.label;
      }
      if (caller.staff) {
        booking.baseTotal = computed;
        const source = str(input.source, 40);
        if (source) booking.source = source;
      }
      await store.append(TABS.bookings, bookingToRow(booking));
      if (!caller.staff && (await lostRace(cfg, booking))) {
        // Give way: release our row (never paid — it was only just held).
        const hit = (await readBookings()).find((x) => x.value.id === booking.id);
        if (hit) await store.update(TABS.bookings, hit.rowNumber, { ...hit.raw, ...bookingToRow({ ...booking, status: "expired" }) });
        throw raceLost();
      }
      // Only a confirmed booking is a sale: holds post when they're approved.
      if (booking.status === "confirmed") await postConfirmed(booking, {});
      return booking;
    },

    /** Owner uploads the bank-transfer screenshot for a live hold → `awaiting` + staff notified. */
    async submitPayment(
      caller: Caller,
      id: string,
      file: { data: Uint8Array; contentType: string },
      ip?: string,
    ): Promise<Booking> {
      if (!caller.customer) throw new HttpError(401, "login-required", "Please log in first.");
      const blocked = await ipGuard("payment", ip);
      if (blocked) throw tooManyFromIp(blocked);
      const hit = (await readBookings()).find((x) => x.value.id === id);
      if (!hit) throw new HttpError(404, "not-found", "Booking not found");
      if (hit.value.phone !== caller.customer.phone) throw forbidden();
      if (hit.value.status === "expired") {
        throw new HttpError(409, "hold-expired", "Your 10-minute hold expired — please pick the slot again.");
      }
      if (hit.value.status !== "held") throw new HttpError(409, "not-held", "This booking isn't waiting for payment.");
      checkScreenshot(file);
      if (whatsapp && !(await messagesLeft(Math.max(1, whatsapp.staffCount)))) throw busyMessages();
      await paymentAllowance(caller.customer.phone);
      await needKV().putFile(screenshotKey(id), file.data, file.contentType);
      const updated: Booking = {
        ...hit.stored,
        status: "awaiting",
        holdExpiresAt: undefined,
        submittedAt: now().toISOString(),
        screenshot: screenshotLink ? screenshotLink(id) : screenshotKey(id),
      };
      await writeBooking(hit, updated);
      // Send the staff review after the response: uploading the image to WhatsApp
      // and messaging every approver can take several seconds, and keeping the
      // customer's request open that long can hit the host's time limit (which
      // shows up as a generic "Something went wrong"). The 15-minute
      // auto-confirm still applies if the message fails.
      const wa = whatsapp;
      if (wa) await afterResponse(() => notify(async () => wa.sendPaymentReview(await forMessage(updated), file), `payment review ${id}`));
      return forOwner(updated);
    },

    /** A staff Confirm/Deny tap on WhatsApp (webhook / dev outbox). */
    decide,

    /** Staff-only access to a payment screenshot (the route checks staff / signed link). */
    async getScreenshot(id: string) {
      const has = id.startsWith("r")
        ? (await readRegistrations()).find((x) => x.value.id === id)?.value.screenshot
        : (await readBookings()).find((x) => x.value.id === id)?.stored.screenshot;
      if (!has) return null;
      return needKV().getFile(screenshotKey(id));
    },

    /**
     * Persist the lazy timers (expired holds, 15-minute auto-confirms), post
     * auto-confirmed sales and send their WhatsApps. Run every minute.
     */
    async sweep(): Promise<{ expired: number; autoConfirmed: number; receipts: number }> {
      let expired = 0;
      let autoConfirmed = 0;
      let receipts = 0;
      const bookings = await readBookings();
      for (const x of bookings) {
        if (x.stored.status === x.value.status) continue;
        if (x.value.status === "expired") {
          await writeBooking(x, x.value);
          expired++;
        } else if (x.value.status === "confirmed" && x.stored.status === "awaiting") {
          await writeBooking(x, x.value);
          autoConfirmed++;
          await postConfirmed(x.value, x.raw);
          const wa = whatsapp;
          if (wa) await notify(async () => wa.sendConfirmed(await forMessage(x.value)), `auto-confirm ${x.value.id}`);
        }
      }
      // A BRV left "pending" (no Settings receiptAccount yet, or a failed post)
      // is posted on the next sweep — once: its number then replaces "pending".
      try {
        const acc = await accounting();
        if (acc?.receiptAccount) {
          for (const x of bookings) {
            if ((x.raw.receipt ?? "").trim() === "pending" && vouchers(x.raw.voucher).length && (await postPendingReceipt(x.value, x.raw, acc))) receipts++;
          }
          for (const { raw, value } of await readRegistrations()) {
            if ((raw.receipt ?? "").trim() === "pending" && vouchers(raw.voucher).length && (await postPendingReceipt(value, raw, acc))) receipts++;
          }
        }
      } catch (e) {
        console.error("[accounting] pending BRV retry failed", e);
      }
      return { expired, autoConfirmed, receipts };
    },

    /**
     * A customer moves their own **confirmed** booking to another date / time /
     * tables (docs/14 "Changing a booking"): up to `cancelCutoff` minutes
     * before the current start, keeping the same length, session and number of
     * tables, so the price never changes and nothing new is paid.
     */
    async changeBooking(caller: Caller, id: string, input: BookingChange, ip?: string): Promise<Booking> {
      if (!caller.customer) throw new HttpError(401, "login-required", "Please log in.");
      const hit = (await readBookings()).find((x) => x.value.id === id);
      if (!hit || hit.value.phone !== caller.customer.phone) throw new HttpError(404, "not-found", "Booking not found");
      const old = hit.value;
      if (old.status !== "confirmed") throw forbidden("Only a confirmed booking can be changed online.");
      const cfg = await getConfig();
      const cutoff = cfg.cancelCutoff;
      if (minutesUntil(old.dateISO, old.startMin, arenaClock(now())) < cutoff) {
        throw forbidden(`Bookings can be changed online up to ${cutoffLabel(cutoff)} before the start. Please call or WhatsApp us.`);
      }

      const dateISO = str(input?.dateISO, 10);
      const startMin = input?.startMin;
      const tables = Array.isArray(input?.tables) ? [...new Set(input.tables)].sort((a, b) => a - b) : [];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !isInt(startMin)) throw bad("Please pick a date and a start time.");
      const endMin = startMin + (old.endMin - old.startMin);
      if (tables.length !== old.tables.length || !tables.every((t) => cfg.tableList.some((x) => x.number === t))) {
        throw bad(`Please pick ${old.tables.length === 1 ? "one table" : `${old.tables.length} tables`}.`);
      }
      if (dateISO === old.dateISO && startMin === old.startMin && tables.join() === [...old.tables].sort((a, b) => a - b).join()) {
        throw bad("That's the same date, time and table as now.");
      }
      const window = dayWindow(cfg, dateISO, weekdayOf(dateISO));
      if (!window) throw bad("The club is closed on that day.");
      if (startMin < window.openMin || endMin > window.lastEndMin) throw bad("That time is outside booking hours. Please pick another slot.");
      const today = businessNow(cfg, arenaClock(now())).dateISO;
      if (dateISO < today || dateISO > addDaysISO(today, 13)) throw bad("That date can't be booked online.");
      if (minutesUntil(dateISO, startMin, arenaClock(now())) < 0) throw bad("That time has already passed. Please pick a later slot.");

      const blocked = await ipGuard("change", ip);
      if (blocked) throw tooManyFromIp(blocked);

      const others = (await readBookings()).map((x) => x.value);
      const dow = weekdayOf(dateISO);
      const clash = tables.filter(
        (table) => unavailabilityReason({ config: cfg, bookings: others, table, dateISO, dow, startMin, endMin, now: now(), ignoreBookingId: id }) !== null,
      );
      if (clash.length) {
        throw new HttpError(409, "slot-taken", `Sorry — table ${clash.map((t) => bookingTitle([t], cfg.tableList)).join(", ")} isn't free then. Please pick another time.`);
      }

      const from = `${isoLabel(old.dateISO)}, ${clockLabel(old.startMin)} – ${clockLabel(old.endMin)} · ${bookingTitle(old.tables, cfg.tableList)}`;
      const updated: Booking = { ...old, dateISO, startMin, endMin, tables, changedAt: now().toISOString(), changedFrom: from };
      await writeBooking(hit, updated);
      if (await lostRace(cfg, updated)) {
        await writeBooking(hit, old); // put it back where it was
        throw raceLost();
      }
      const wa = whatsapp;
      if (wa) await afterResponse(() => notify(async () => wa.sendBookingChanged(await forMessage(updated)), `change ${id}`));
      return forOwner(updated);
    },

    async updateBooking(caller: Caller, id: string, patch: Partial<Booking>): Promise<Booking> {
      const hit = (await readBookings()).find((x) => x.value.id === id);
      if (!hit) throw new HttpError(404, "not-found", "Booking not found");
      let updated: Booking;
      if (caller.staff) {
        updated = { ...hit.value, ...patch, id: hit.value.id };
      } else {
        const own = caller.customer && caller.customer.phone === hit.value.phone;
        const isCancel = patch.status === "cancelled";
        if (!own || !isCancel) throw forbidden();
        // An unpaid hold can be dropped any time. Paid-but-pending bookings go
        // through staff (refunds are manual); confirmed ones respect the cutoff.
        const held = hit.value.status === "held";
        if (!held && hit.value.status !== "confirmed") {
          throw forbidden("This booking can't be cancelled online. Please call or WhatsApp us.");
        }
        const cutoff = (await getConfig()).cancelCutoff;
        if (!held && minutesUntil(hit.value.dateISO, hit.value.startMin, arenaClock(now())) < cutoff) {
          throw forbidden(
            `Bookings can be cancelled online up to ${cutoffLabel(cutoff)} before the start. Please call or WhatsApp us.`,
          );
        }
        updated = { ...hit.value, status: "cancelled", cancelledBy: "user" };
      }
      await writeBooking(hit, updated);
      // A paid (confirmed) booking cancelled by its customer: confirm it on
      // WhatsApp (refund within 3 days). Dropping an unpaid hold sends nothing.
      const wa = whatsapp;
      if (wa && !caller.staff && updated.status === "cancelled" && hit.value.status === "confirmed") {
        await afterResponse(() => notify(async () => wa.sendBookingCancelled(await forMessage(updated)), `cancel ${id}`));
      }
      // Staff confirming a booking by hand makes it a sale too.
      if (updated.status === "confirmed" && hit.stored.status !== "confirmed") await postConfirmed(updated, hit.raw);
      const saleNo = vouchers(hit.raw.voucher)[0];
      if (updated.status === "cancelled" && saleNo && !vouchers(hit.raw.reversal).length) {
        await later(async () => {
          const acc = await accounting();
          if (acc) await reverseBooking(await getConfig(), hit.value, saleNo, acc, hit.raw);
        });
      }
      return updated;
    },

    // ── Prices (with discounts) ──
    async quote(caller: Caller, input: QuoteRequest): Promise<Quote> {
      if (!caller.customer) throw new HttpError(401, "login-required", "Log in to see your price.");
      const cfg = await getConfig();
      const phone = caller.customer.phone;
      const code = str(input?.promoCode, 40);
      let base: number;
      let discount: Discount;
      if (input?.kind === "event") {
        const event = cfg.events.find((e) => e.id === str(input.eventId));
        if (!event) throw new HttpError(404, "not-found", "Event not found");
        const clock = arenaClock(now());
        const offered = eventOccurrences(event, clock.dateISO, undefined, undefined, clock.minutes);
        const dates = (Array.isArray(input.dates) ? input.dates : []).filter((d) => offered.includes(d)).sort();
        base = registrationTotal(event, dates.length);
        discount = dates.length && base > 0
          ? await discountFor(cfg, phone, { kind: "event", base, dateISO: dates[0], eventId: event.id, code: "" }) // no promo codes for events
          : { amount: 0, label: "", codeStatus: "none" };
      } else if (input?.kind === "booking") {
        const session = sessionFor(cfg, str(input.session, 40));
        const tables = Array.isArray(input.tables) ? [...new Set(input.tables)].filter((t) => isInt(t)) : [];
        const dateISO = str(input.dateISO, 10);
        if (!session || !tables.length || !isInt(input.startMin) || !isInt(input.endMin) || !/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
          throw bad("Invalid booking.");
        }
        base = computeTotal(cfg, session.id, tables, Math.max(0, input.endMin - input.startMin) / SLOT_MINUTES);
        discount = await discountFor(cfg, phone, {
          kind: "booking", base, dateISO, startMin: input.startMin, session: session.id, code,
        });
      } else {
        throw bad("Invalid quote request.");
      }
      return {
        base,
        discount: discount.amount,
        total: base - discount.amount,
        label: discount.label,
        codeStatus: discount.codeStatus,
      };
    },

    // ── Accounting ──
    /**
     * Catch-up: post anything the after-response sync missed (e.g. a Sheets
     * error) — SJVs for confirmed bookings / registrations, reversals for
     * cancelled ones, accounts for sign-ups. Staff only; append-only; safe to re-run.
     */
    async syncAccounting(caller: Caller): Promise<{ enabled: boolean; posted: number; reversed: number }> {
      if (!caller.staff) throw forbidden();
      const acc = await accounting();
      if (!acc) return { enabled: false, posted: 0, reversed: 0 };
      const cfg = await getConfig();
      const settled = (id: string) => (idTime(id) ?? 0) < now().getTime() - 2 * 60_000;
      let posted = 0;
      let reversed = 0;
      for (const { raw, value: b } of await readBookings()) {
        if (!b.createdAt || b.createdAt < acc.from || !settled(b.id)) continue;
        const sale = vouchers(raw.voucher)[0];
        if (sale && (await postPendingReceipt(b, raw, acc))) posted++;
        if (!sale && b.status === "confirmed") {
          await postBooking(cfg, b, acc);
          posted++;
        } else if (sale && b.status === "cancelled" && !vouchers(raw.reversal).length) {
          await reverseBooking(cfg, b, sale, acc, raw);
          reversed++;
        }
      }
      for (const { raw, value: r } of await readRegistrations()) {
        if (!r.createdAt || r.createdAt < acc.from || !settled(r.id)) continue;
        const sales = vouchers(raw.voucher);
        if (sales.length && (await postPendingReceipt(r, raw, acc))) posted++;
        if (!sales.length && r.status === "confirmed") {
          await postRegistration(cfg, r, acc);
          posted++;
        } else if (sales.length && r.status === "cancelled" && !vouchers(raw.reversal).length) {
          await reverseRegistration(cfg, r, sales, acc, raw);
          reversed++;
        }
      }
      return { enabled: true, posted, reversed };
    },

    // ── Users ──
    async listUsers(caller: Caller): Promise<User[]> {
      if (!caller.staff) throw forbidden();
      return (await readCustomers()).map(({ value: c }) => ({
        firstName: c.firstName,
        lastName: c.lastName,
        phone: c.phone,
        password: null, // password hashes never leave the server
        walkIn: c.walkIn,
      }));
    },

    async saveUser(caller: Caller, user: User): Promise<User> {
      if (!caller.staff) throw forbidden();
      const phone = normalizePhone(str(user.phone));
      if (!phone) throw bad("Phone is required.");
      const hit = await findCustomer(phone);
      const record: CustomerRecord = newCustomer({
        ...hit?.value,
        phone,
        firstName: str(user.firstName),
        lastName: str(user.lastName),
        walkIn: hit ? hit.value.walkIn : true,
        createdAt: hit?.value.createdAt || arenaToday(now()),
      });
      if (hit) await store.update(TABS.customers, hit.rowNumber, { ...hit.raw, ...customerToRow(record) });
      else await store.append(TABS.customers, customerToRow(record));
      return { ...user, phone, password: null, walkIn: record.walkIn };
    },

    // ── Registrations ──
    async listRegistrations(caller: Caller): Promise<Registration[]> {
      const all = (await readRegistrations()).map((x) => x.value);
      if (caller.staff) return all;
      const mine = caller.customer?.phone;
      return all.map((r) => (mine && r.phone === mine ? regForOwner(r) : redactRegistration(r)));
    },

    /**
     * Register for event days. A customer paying for a League / Group Training
     * day attaches the bank-transfer screenshot: the registration is `awaiting`
     * (no hold, no auto-confirm) until staff Confirm/Deny on WhatsApp. Free
     * days, and registrations staff enter, are confirmed straight away.
     */
    async createRegistration(
      caller: Caller,
      input: NewRegistration,
      file?: { data: Uint8Array; contentType: string },
      ip?: string,
    ): Promise<Registration> {
      if (!caller.customer && !caller.staff) {
        throw new HttpError(401, "login-required", "Log in to register for events");
      }
      if (!caller.staff) {
        const blocked = await ipGuard("registration", ip);
        if (blocked) throw tooManyFromIp(blocked);
      }
      const cfg = await getConfig();
      const event = cfg.events.find((e) => e.id === str(input.eventName));
      if (!event) throw new HttpError(404, "not-found", "Event not found");
      if (!caller.staff && !event.public) throw forbidden("This event is invite only.");

      const phone = caller.customer && !caller.staff ? caller.customer.phone : normalizePhone(str(input.phone));
      const name = caller.customer && !caller.staff
        ? `${caller.customer.firstName} ${caller.customer.lastName}`
        : str(input.name);
      const regs = (await readRegistrations()).map((x) => x.value);

      // Registration is per event day: only real upcoming days — today too, until the event starts.
      const today = arenaToday(now());
      const offered = eventOccurrences(event, today, undefined, undefined, arenaClock(now()).minutes);
      const asked = Array.isArray(input.dates)
        ? [...new Set(input.dates.map((d) => str(d, 10)))].sort()
        : [];
      if (!asked.length) throw bad("Choose at least one day.");
      if (asked.some((d) => !offered.includes(d))) {
        throw bad("One of those days isn't available any more. Please choose again.");
      }
      const already = registeredDates(regs, event.id, phone, asked);
      const dates = asked.filter((d) => !already.includes(d));
      if (!dates.length) {
        // Idempotent: a double-click doesn't double-register.
        const mine = regs.find(
          (r) => r.eventName === event.id && r.phone === phone && (r.status === "confirmed" || r.status === "awaiting"),
        );
        if (mine) return regForOwner(mine);
      }
      const full = dates.filter((d) => spotsLeft(event, regs, d) <= 0);
      if (full.length) {
        throw new HttpError(409, "full", `Sorry, ${full.length === dates.length ? "this event is" : "one of those days is"} full.`);
      }
      const base = registrationTotal(event, dates.length); // never the client's number
      let discount: Discount = { amount: 0, label: "", codeStatus: "none" };
      if (!caller.staff && base > 0) {
        // Promo codes are for table bookings only (client, 2026-12-06); automatic
        // deals, personal and member discounts still apply to events.
        discount = await discountFor(cfg, phone, {
          kind: "event", base, dateISO: dates[0], eventId: event.id, code: "",
        });
      }
      const total = base - discount.amount;
      // A customer paying online sends the screenshot with the registration.
      const needsPayment = !caller.staff && total > 0;
      if (needsPayment) {
        if (!file) throw bad("Please attach your payment screenshot.");
        checkScreenshot(file);
      }
      const reg: Registration = {
        id: newId("r", now()),
        phone,
        name,
        eventName: event.id,
        createdAt: today,
        status: needsPayment ? "awaiting" : "confirmed",
        dates,
        total,
      };
      if (discount.amount > 0) {
        reg.baseTotal = base;
        reg.deal = discount.label;
      }
      if (needsPayment) {
        if (whatsapp && !(await messagesLeft(Math.max(1, whatsapp.staffCount)))) throw busyMessages();
        await paymentAllowance(phone);
        await needKV().putFile(screenshotKey(reg.id), file!.data, file!.contentType);
        reg.submittedAt = now().toISOString();
        reg.screenshot = screenshotLink ? screenshotLink(reg.id) : screenshotKey(reg.id);
      }
      await store.append(TABS.registrations, registrationToRow(reg));
      const wa = whatsapp;
      if (needsPayment) {
        // Staff review (screenshot + Confirm/Deny) after the response.
        if (wa) await afterResponse(() => notify(() => wa.sendRegistrationReview(regMessage(reg, cfg), file!), `registration review ${reg.id}`));
      } else {
        await postRegistrationOnce(cfg, reg, {});
        if (wa && !caller.staff) await afterResponse(() => notify(() => wa.sendRegistrationConfirmed(regMessage(reg, cfg)), `registration ${reg.id}`));
      }
      return regForOwner(reg);
    },

    async updateRegistration(caller: Caller, id: string, patch: Partial<Registration>): Promise<Registration> {
      const hit = (await readRegistrations()).find((x) => x.value.id === id);
      if (!hit) throw new HttpError(404, "not-found", "Registration not found");
      let updated: Registration;
      if (caller.staff) {
        updated = { ...hit.value, ...patch, id: hit.value.id };
      } else {
        const own = caller.customer && caller.customer.phone === hit.value.phone;
        if (!own || patch.status !== "cancelled") throw forbidden();
        if (hit.value.status !== "confirmed" && hit.value.status !== "awaiting") {
          throw forbidden("This registration can't be cancelled.");
        }
        // Until the day before the (first) event day; closed on the day itself.
        const cfg = await getConfig();
        const start = registrationStart(hit.value, cfg);
        if (start && !regCancelOpen(start.dateISO, arenaToday(now()))) {
          throw forbidden("Registrations can only be cancelled until the day before the event. Please call or WhatsApp us.");
        }
        updated = { ...hit.value, status: "cancelled", cancelledBy: "user" };
      }
      await store.update(TABS.registrations, hit.rowNumber, { ...hit.raw, ...registrationToRow(updated) });
      const wa = whatsapp;
      if (wa && !caller.staff && updated.status === "cancelled") {
        await afterResponse(async () => {
          const cfg = await getConfig().catch(() => null);
          await notify(() => wa.sendRegistrationCancelled(regMessage(updated, cfg)), `registration cancel ${id}`);
        });
      }
      const saleNos = vouchers(hit.raw.voucher);
      if (updated.status === "cancelled" && saleNos.length && !vouchers(hit.raw.reversal).length) {
        await later(async () => {
          const acc = await accounting();
          if (acc) await reverseRegistration(await getConfig(), hit.value, saleNos, acc, hit.raw);
        });
      }
      return updated;
    },

    // ── Customer auth: phone + password; a WhatsApp code only to sign up / reset ──
    async login(rawPhone: string, password: string, ip?: string): Promise<LoginResult> {
      // A blocked IP can't try passwords at all; only wrong passwords count toward the block.
      if (await ipBlockedFor(ip)) return { ok: false, error: "rate-limited" };
      const phone = normalizePhone(str(rawPhone));
      const hit = phone ? await findCustomer(phone) : null;
      if (hit && !hit.value.passwordHash && isAccount(hit.value)) return { ok: false, error: "no-password" };
      if (!hit?.value.passwordHash || !(await verifyPassword(String(password ?? ""), hit.value.passwordHash))) {
        if (await ipGuard("login", ip)) return { ok: false, error: "rate-limited" };
        return { ok: false, error: "bad-login" };
      }
      return { ok: true, phone, session: toSession(hit.value) };
    },

    /** Whether a phone already belongs to an account (walk-ins / imported customers don't count). */
    async phoneRegistered(rawPhone: string): Promise<boolean> {
      const hit = await findCustomer(str(rawPhone));
      return !!hit && isAccount(hit.value);
    },

    /**
     * Send a 6-digit code on WhatsApp: `signup` needs a number with no account,
     * `reset` one that has an account. Rate-limited (every message is billed).
     */
    async requestCode(rawPhone: string, purpose: CodePurpose, ip: string): Promise<LoginResult> {
      const phone = normalizePhone(str(rawPhone));
      if (!isWhatsAppMobile(phone)) return { ok: false, error: "invalid-phone" };
      if (purpose !== "signup" && purpose !== "reset") throw bad("Invalid request.");
      const hit = await findCustomer(phone);
      const registered = !!hit && isAccount(hit.value);
      if (purpose === "signup" && registered) return { ok: false, phone, error: "exists" };
      if (purpose === "reset" && !registered) return { ok: false, phone, error: "not-found" };
      const store_ = needKV();
      const wa = needWA();
      const t = now().getTime();
      const limited = async (key: string, max: number, windowMs: number) => {
        const sends = ((await store_.getJSON<number[]>(key)) ?? []).filter((x) => x > t - windowMs);
        if (sends.length >= max) return true;
        await store_.setJSON(key, [...sends, t]);
        return false;
      };
      if ((await ipGuard("code", ip || "unknown")) ||
          (await limited(`rate/phone/${phone}`, SENDS_PER_PHONE, 15 * 60_000))) {
        return { ok: false, error: "rate-limited" };
      }
      // Club-wide cap per arena day (client, 2026-12-25): a bot with many
      // networks + numbers can't run up the WhatsApp bill past this.
      if (!(await messagesLeft(1))) return { ok: false, error: "busy" };
      const cap = (await getConfig()).dailyCodeLimit;
      const dayKey = `rate/global/codes/${arenaToday(now())}`;
      const sentToday = (await store_.getJSON<number>(dayKey)) ?? 0;
      if (sentToday >= cap) {
        if (sentToday === cap) {
          await alert("Daily sign-up / reset code limit reached", `Limit ${cap} (Settings dailyCodeLimit). New sign-ups and password resets are paused until tomorrow.`);
          await store_.setJSON(dayKey, cap + 1); // log once
        }
        return { ok: false, error: "busy" };
      }
      await store_.setJSON(dayKey, sentToday + 1);
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      await store_.setJSON(otpKey(purpose, phone), {
        hash: codeHash(phone, code), exp: t + CODE_TTL_MS, attempts: 0,
      } satisfies CodeState);
      await wa.sendLoginCode(phone, code);
      return { ok: true, phone, ...(wa.mode === "outbox" ? { devCode: code } : {}) };
    },

    /** Check a code (single use). The reset route then unlocks the new-password step. */
    async verifyCode(rawPhone: string, rawCode: string, purpose: CodePurpose): Promise<LoginResult> {
      const phone = normalizePhone(str(rawPhone));
      const error = await checkCode(phone, rawCode, purpose);
      return error ? { ok: false, phone, error } : { ok: true, phone };
    },

    /**
     * Sign up with the production form (name, phone, email, password) plus the
     * WhatsApp code. A walk-in with this phone is upgraded in place; an imported
     * customer with exactly this name and no phone yet is claimed. A number that
     * already has an account can't register again.
     */
    async register(input: NewUser): Promise<LoginResult> {
      const phone = normalizePhone(str(input?.phone));
      const firstName = str(input?.firstName, 60);
      const lastName = str(input?.lastName, 60);
      const email = str(input?.email).toLowerCase();
      const password = typeof input?.password === "string" ? input.password : "";
      if (!phone || !firstName || !lastName || !email || !password) throw bad("Please fill in every field.");
      if (!isWhatsAppMobile(phone)) return { ok: false, error: "invalid-phone" };
      if (!isValidEmail(email)) throw bad("Please enter a valid email address.");
      checkPassword(password);
      const customers = await readCustomers();
      const byPhone = await findCustomer(phone, customers);
      if (byPhone && isAccount(byPhone.value)) return { ok: false, phone, error: "exists" };
      const error = await checkCode(phone, input.code, "signup");
      if (error) return { ok: false, phone, error };
      const hit = byPhone ?? findByExactName(customers, firstName, lastName);
      const record: CustomerRecord = newCustomer({
        ...hit?.value,
        phone,
        firstName,
        lastName,
        email,
        passwordHash: await hashPassword(password),
        walkIn: false,
        createdAt: hit?.value.createdAt || arenaToday(now()),
        updatedAt: changeStamp(now()),
        updatedWhat: "signed up",
      });
      if (hit) await store.update(TABS.customers, hit.rowNumber, { ...hit.raw, ...customerToRow(record) });
      else await store.append(TABS.customers, customerToRow(record));
      // Open their account in the Chart of Accounts (when the accounting sync is on).
      await later(async () => {
        const acc = await accounting();
        if (acc) await customerAccount(phone, firstName, lastName, acc);
      });
      return { ok: true, phone, session: toSession(record) };
    },

    /** New password for a number whose reset code was verified (the route checks the signed cookie). */
    async resetPassword(verifiedPhone: string, password: unknown): Promise<LoginResult> {
      const pw = typeof password === "string" ? password : "";
      checkPassword(pw);
      const hit = await findCustomer(verifiedPhone);
      if (!hit || !isAccount(hit.value)) return { ok: false, error: "not-found" };
      const record: CustomerRecord = {
        ...hit.value,
        passwordHash: await hashPassword(pw),
        updatedAt: changeStamp(now()),
        updatedWhat: "password reset",
      };
      await store.update(TABS.customers, hit.rowNumber, { ...hit.raw, ...customerToRow(record) });
      return { ok: true, phone: record.phone, session: toSession(record) };
    },

    // ── Profile (the logged-in customer's own record) ──
    // ── Leagues: rankings + results (public; no phones leave the server) ──
    async getLeagueBoard(): Promise<LeagueBoard> {
      if (boardCache && now().getTime() - boardCache.at < 60_000) return boardCache.board;
      const readOr = async (tab: (typeof TABS)[keyof typeof TABS]) =>
        (await store.read(tab).catch(() => [])).map((x) => x.row); // tab not made yet → empty
      const leagues = (await readOr(TABS.leagues)).map(leagueFromRow).filter((x): x is League => x !== null);
      const results = (await readOr(TABS.leagueResults)).map(leagueResultFromRow).filter((x): x is LeagueResult => x !== null);
      // Photos: by phone; a row without a phone by the account's exact full name (only when one account has it).
      const byPhone = new Map<string, string>();
      const byName = new Map<string, string | null>();
      if (results.length) {
        for (const { value: c } of await readCustomers()) {
          const url = photoUrl(c.photo);
          if (!url) continue;
          if (c.phone) byPhone.set(c.phone, url);
          const name = `${c.firstName} ${c.lastName}`.trim().replace(/\s+/g, " ").toLowerCase();
          if (name) byName.set(name, byName.has(name) ? null : url);
        }
      }
      const board = buildLeagueBoard(leagues, results, (r) =>
        r.phone ? byPhone.get(r.phone) : byName.get(r.player.trim().replace(/\s+/g, " ").toLowerCase()) ?? undefined,
      );
      boardCache = { at: now().getTime(), board };
      return board;
    },

    /** Upload / replace the caller's profile picture; the old one is removed. */
    async setPhoto(caller: Caller, file: Photo): Promise<Profile> {
      if (!caller.customer) throw new HttpError(401, "login-required", "Please log in first.");
      if (!pictures) throw new HttpError(503, "backend-not-configured", "Photo storage is not configured");
      if (!/^image\/(jpeg|png|webp)$/.test(file.contentType)) throw bad("Please choose a photo (JPG, PNG or WebP).");
      if (file.data.byteLength > 3 * 1024 * 1024) throw bad("That photo is too large (max 3 MB).");
      const hit = await findCustomer(caller.customer.phone);
      if (!hit) throw new HttpError(404, "not-found", "Account not found.");
      const c = hit.value;
      const ext = file.contentType === "image/png" ? "png" : file.contentType === "image/webp" ? "webp" : "jpg";
      const ref = await pictures.put(file, `${`${c.firstName} ${c.lastName}`.trim() || "Player"} (${c.phone.slice(-4)}) ${arenaToday(now())}.${ext}`);
      const fresh = (await findCustomer(c.phone)) ?? hit;
      const old = fresh.value.photo;
      const record: CustomerRecord = { ...fresh.value, photo: ref, updatedAt: changeStamp(now()), updatedWhat: "photo" };
      await store.update(TABS.customers, fresh.rowNumber, { ...fresh.raw, ...customerToRow(record) });
      boardCache = null;
      if (old && old !== ref) await pictures.remove(old).catch((e) => console.error("[photos] remove old", e));
      return toProfile(record);
    },

    async removePhoto(caller: Caller): Promise<Profile> {
      if (!caller.customer) throw new HttpError(401, "login-required", "Please log in first.");
      const hit = await findCustomer(caller.customer.phone);
      if (!hit) throw new HttpError(404, "not-found", "Account not found.");
      const old = hit.value.photo;
      const record: CustomerRecord = { ...hit.value, photo: "", updatedAt: changeStamp(now()), updatedWhat: "photo removed" };
      await store.update(TABS.customers, hit.rowNumber, { ...hit.raw, ...customerToRow(record) });
      boardCache = null;
      if (old && pictures) await pictures.remove(old).catch((e) => console.error("[photos] remove", e));
      return toProfile(record);
    },

    /** A profile picture by its public id — only one a customer currently uses. */
    async getPhoto(id: string): Promise<Photo | null> {
      if (!pictures || !/^[\w-]{6,200}$/.test(id)) return null;
      const owner = (await readCustomers()).find(({ value: c }) => c.photo && photoId(c.photo) === id);
      return owner ? pictures.get(owner.value.photo) : null;
    },

    async getProfile(caller: Caller): Promise<Profile | null> {
      if (!caller.customer) return null;
      const hit = await findCustomer(caller.customer.phone);
      return hit ? toProfile(hit.value) : null;
    },

    /**
     * Change name / email. The phone is the login (and the WhatsApp number), so
     * it can't change here. Past bookings keep the name they were made with.
     */
    async updateProfile(caller: Caller, update: ProfileUpdate): Promise<ProfileResult> {
      if (!caller.customer) throw new HttpError(401, "login-required", "Please log in first.");
      const firstName = str(update?.firstName, 60);
      const lastName = str(update?.lastName, 60);
      const email = str(update?.email).toLowerCase();
      if (!firstName || !lastName) throw bad("Please enter your first and last name.");
      if (!email) throw bad("Please enter your email address.");
      if (!isValidEmail(email)) throw bad("Please enter a valid email address.");
      const hit = await findCustomer(caller.customer.phone);
      if (!hit) throw new HttpError(404, "not-found", "Account not found.");
      const changed = [
        firstName !== hit.value.firstName || lastName !== hit.value.lastName ? "name" : "",
        email !== hit.value.email ? "email" : "",
      ].filter(Boolean);
      const record: CustomerRecord = {
        ...hit.value,
        firstName,
        lastName,
        email,
        ...(changed.length ? { updatedAt: changeStamp(now()), updatedWhat: changed.join(", ") } : {}),
      };
      if (changed.length) await store.update(TABS.customers, hit.rowNumber, { ...hit.raw, ...customerToRow(record) });
      return { ok: true, profile: toProfile(record), session: toSession(record) };
    },

    /** Change the password: the current one must match (accounts without one use Forgot password). */
    async changePassword(caller: Caller, current: unknown, next: unknown): Promise<ProfileResult> {
      if (!caller.customer) throw new HttpError(401, "login-required", "Please log in first.");
      const pw = typeof next === "string" ? next : "";
      checkPassword(pw);
      const hit = await findCustomer(caller.customer.phone);
      if (!hit) throw new HttpError(404, "not-found", "Account not found.");
      if (!hit.value.passwordHash || !(await verifyPassword(String(current ?? ""), hit.value.passwordHash))) {
        return { ok: false, error: "bad-password" };
      }
      const record: CustomerRecord = {
        ...hit.value,
        passwordHash: await hashPassword(pw),
        updatedAt: changeStamp(now()),
        updatedWhat: "password",
      };
      await store.update(TABS.customers, hit.rowNumber, { ...hit.raw, ...customerToRow(record) });
      return { ok: true, profile: toProfile(record) };
    },

    // ── Staff gate ──
    verifyStaffPass(pass: string): boolean {
      return !!staffPasscode && typeof pass === "string" && safeEqual(pass, staffPasscode);
    },
  };
}

export type Service = ReturnType<typeof createService>;
