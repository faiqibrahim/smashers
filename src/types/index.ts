import type { SiteImage } from "@/lib/images";
/**
 * Domain types for Smashers Arena.
 *
 * Ported from the design's `localStorage` shapes (see
 * `design-reference/smashers-data.js` and `docs/03-data-model.md`). These are the
 * canonical entities shared by the customer site and the staff portal. The future
 * REST API should serialize to/from these same shapes so the data-access seam
 * (`lib/data`) can swap adapters without touching the domain or UI.
 *
 * Conventions:
 * - Times are **day-minutes from midnight** (1020 = 17:00). `openTo`/`endMin` may
 *   exceed 1440 (1500 = 25:00 = 1 AM next day).
 * - Weekdays are JS `getDay()` numbers: 0 = Sunday … 6 = Saturday.
 * - Identity is the **phone number** (email is contact info only; no user id).
 * - Currency is integer PKR (Pakistani Rupees).
 */

/** JS `getDay()` weekday: 0 = Sunday … 6 = Saturday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** A date in `YYYY-MM-DD` form. */
export type DateISO = string;

/**
 * Booking lifecycle (docs/14-whatsapp-booking.md):
 * `held` (10-min hold, awaiting payment screenshot) → `awaiting` (staff to
 * approve on WhatsApp; auto-confirms after 15 min) → `confirmed` | `denied`.
 * Unpaid holds become `expired`. `cancelled` / `no-show` as before.
 */
export type BookingStatus =
  | "held"
  | "awaiting"
  | "confirmed"
  | "denied"
  | "expired"
  | "cancelled"
  | "no-show";
/** Who approved a payment: staff via WhatsApp, the 15-min auto-confirm, or staff directly. */
export type Decider = "admin" | "auto" | "staff";
/**
 * Event registration (League / Group Training): `awaiting` (payment screenshot
 * sent; stays pending until staff Confirm/Deny on WhatsApp — no hold, no
 * auto-confirm) → `confirmed` | `denied`; `cancelled` by the customer (≥ 24 h
 * before the event) or staff. Free events are confirmed straight away.
 */
export type RegistrationStatus = "awaiting" | "confirmed" | "denied" | "cancelled";
/** Who performed a destructive action (e.g. a cancellation). */
export type Actor = "admin" | "user";

/**
 * A bookable session type (Singles / Doubles / Mix). The customer picks one per
 * booking; the price is **per table, per hour** and bookings run in 30-minute
 * steps, so a half-hour costs half.
 */
export interface SessionType {
  id: string;
  label: string;
  /** Rs per table per hour. */
  price: number;
}

export interface Pricing {
  /** Session types in display order; the first is the default pick. */
  sessions: SessionType[];
}

/** A physical table: its number (1-based), display name and court size. */
export interface TableInfo {
  number: number;
  name: string;
  /** Free text, e.g. "15 ft × 28 ft". */
  size: string;
  /**
   * Optional photo (Tables `image`: a Drive file name / link / Images id, like
   * an event's image) → `/api/images/<id>`. Blank = the card without a photo.
   */
  image?: string;
  /**
   * Revenue account in the books (Chart of Accounts) that this table's sessions
   * are credited to, e.g. "Table 1". Blank = "Table <number>".
   */
  account?: string;
}

/**
 * One row of the opening-hours table. A weekday row sets that day's normal
 * hours; a dated row overrides that one date. `closeMin` may exceed 1440 (the
 * club closes after midnight, e.g. 1680 = 4 AM next morning).
 */
export interface HoursRule {
  /** Weekday this row applies to; `null` for a dated row. */
  day: Weekday | null;
  /** Specific date this row overrides; `null` for a weekday row. */
  dateISO: DateISO | null;
  /** Opening time, day-minutes. */
  openMin: number;
  /** Closing time, day-minutes (may exceed 1440). */
  closeMin: number;
  /** Closed all day (open/close ignored). */
  closed: boolean;
  note: string;
}

export interface ArenaEvent {
  id: string;
  title: string;
  desc: string;
  /** Display badge day, e.g. "03" (not used for scheduling). */
  day: string;
  /** Display badge month, e.g. "JUL" (not used for scheduling). */
  month: string;
  /** Accent / banner gradient color. */
  color: string;
  /** Display label, e.g. "FRI · 7PM" (not used for scheduling). */
  time: string;
  /** Display label, e.g. "Rs 500 entry" (free text, not used in pricing). */
  price: string;
  /** true = open registration; false = invite / teams only. */
  public: boolean;
  /** Max registrations; 0 = no cap. */
  capacity: number;
  /** Tables HELD (blocked on the booking grid) during the event. */
  tables: number[];
  /** Hold start, day-minutes. */
  startMin: number;
  /** Hold end, day-minutes. */
  endMin: number;
  /** Weekly recurrence (weekday numbers). Ignored when `dateISO` is set. */
  days: Weekday[];
  /** A specific date; takes priority over `days`. `null` = recurring. */
  dateISO: DateISO | null;
  /** Rs per participant per day (0 = free / not charged online). */
  fee: number;
  /** Revenue account in the books, e.g. "Leagues" / "Training Session" (blank = not posted). */
  account?: string;
  /** Banner photo: `/api/images/<driveFileId>` (Events `image` = an Images id or a Drive link); absent = colour banner. */
  image?: string;
  /**
   * Which WhatsApp texts its registrations use (Events `whatsapp`): the club's
   * own Ranking League / Group Training / Cup templates, or `general` (event
   * name, days and time filled in). Blank = decided from the id / title.
   */
  whatsapp?: "league" | "training" | "cup" | "general";
}

/**
 * A membership plan (the sheet's Plans tab). Nothing is sold online yet: staff
 * put a customer on a plan in the Customers tab (`plan` + `planUntil`), and the
 * plan's discounts then apply to that customer's bookings / event days. Active
 * plans are listed on the site; with none active the section stays hidden.
 */
export interface Plan {
  id: string;
  name: string;
  /** Rs per period. */
  price: number;
  /** e.g. "month". */
  period: string;
  desc: string;
  /** % off table bookings for members (0 = none). */
  discount: number;
  /** % off event / training days for members (0 = none). */
  eventDiscount: number;
  active: boolean;
}

/**
 * A manual table closure (the sheet's Maintenance tab): some or all tables,
 * on one date or every day, for the whole day or a time range.
 */
export interface Maintenance {
  id: string;
  /** Tables closed; empty = **all** tables. */
  tables: number[];
  /** Date of the closure; `null` = every day. */
  dateISO: DateISO | null;
  /** Closure start (day-minutes); `null` (with `endMin`) = the whole day. */
  startMin: number | null;
  /** Closure end (day-minutes, may exceed 1440); `null` = the whole day. */
  endMin: number | null;
  note: string;
}

export interface Social {
  ig: string;
  fb: string;
  yt: string;
  wa: string;
}

/**
 * The CMS object. `loadConfig()` deep-merges saved config over `DEFAULT_CONFIG`,
 * so fields added to defaults appear for existing records.
 */
export interface Config {
  arena: string;
  heroEyebrow: string;
  /** "Where Lahore comes to smash." — the last word is orange. */
  heroTagline: string;
  heroSub: string;
  /** Hero buttons: main (→ booking) and second (→ rates). */
  heroButton: string;
  heroButton2: string;
  /** Labels under the hero numbers (table count, opening hours). */
  heroStatTables: string;
  heroStatHours: string;
  footerBlurb: string;
  /** Table count — always `tableList.length`. */
  tables: number;
  /** Table names + court sizes, numbered 1..N. */
  tableList: TableInfo[];
  pricing: Pricing;
  /** Opening hours: weekday rows + dated overrides (see `lib/hours`). */
  hours: HoursRule[];
  /** Minutes before closing by which the last booking must end. */
  closingBuffer: number;
  /** Customers can cancel online until this many minutes before the start (default 90). */
  cancelCutoff: number;
  /**
   * Most WhatsApp sign-up / reset codes the whole site sends per day (default
   * 200): a cost cap against bots using many networks and numbers at once.
   */
  dailyCodeLimit: number;
  /** Most WhatsApp messages of any kind the site sends per day (default 1000; a review = 1 per staff number). */
  dailyMessageLimit: number;
  /** Most payment screenshots one customer can send per day (default 3). */
  dailyPaymentsPerCustomer: number;
  /** Club slideshow: seconds per photo (default 5). */
  slideshowSeconds: number;
  contactPhone: string;
  /** Blank = hidden. */
  contactEmail: string;
  /** `\n` becomes a line break when rendered. */
  address: string;
  /** Google Maps link to the club (address + "Get directions"). */
  mapsUrl: string;
  /** Query for the keyless Google Maps embed; blank hides the embed. */
  mapsEmbedQuery: string;
  /** Owner-entered Google rating (e.g. 4.8); `null` hides the rating line. */
  googleRating: number | null;
  /** Owner-entered Google review count; `null` = not shown. */
  googleReviews: number | null;
  /** Where "Google reviews" links to; blank = `mapsUrl`. */
  reviewsUrl: string;
  social: Social;
  /** Bank-transfer details shown when a customer pays for a held slot (blank = not set up). */
  bankName: string;
  bankAccountTitle: string;
  /** Account number or IBAN. */
  bankAccountNumber: string;
  /** IBAN (Settings `bankIban`; blank = not shown). */
  bankIban: string;
  /** Payment QR picture: an image URL (`/api/images/<id>`) from Settings `bankQr`; blank = none. */
  bankQr: string;
  /** Staff portal passcode. Plaintext in the design only — never persist client-side in the port. */
  staffPass: string;
  events: ArenaEvent[];
  maintenance: Maintenance[];
  /** Membership plans (none = no membership offered). */
  plans: Plan[];
  /** Site photos from the Images tab (active only; see `lib/images.ts`). */
  images: SiteImage[];
  /** Site texts from the sheet's Texts tab (key → text; only keys with a row). See `lib/texts.ts`. */
  texts: Partial<Record<string, string>>;
}

export interface Booking {
  id: string;
  /** Owner phone (links to a `User`). */
  phone: string;
  firstName: string;
  lastName: string;
  /** One or more table numbers. */
  tables: number[];
  dateISO: DateISO;
  startMin: number;
  endMin: number;
  /** Human duration label, e.g. "1 hr". */
  durLabel: string;
  /** Session type id (see `Pricing.sessions`). Blank on legacy rows. */
  session?: string;
  /** Party size, 1–4. Legacy (pre-session-types) bookings only. */
  players?: number;
  /** Rs charged. */
  total: number;
  /** Computed price before any discount. */
  baseTotal?: number;
  /** The discount / deal applied, e.g. "WELCOME10 · 10% off" (blank = none). */
  deal?: string;
  status: BookingStatus;
  /** Present when `status === 'cancelled'`. */
  cancelledBy?: Actor;
  /** Present for staff-created bookings, e.g. "walk-in". */
  source?: string;
  /** `YYYY-MM-DD` the booking was created. */
  createdAt?: DateISO;
  /** `held` only: ISO timestamp when the unpaid hold lapses. */
  holdExpiresAt?: string;
  /** ISO timestamp the payment screenshot was uploaded (`awaiting` from then). */
  submittedAt?: string;
  /** Who decided the payment (WhatsApp tap / 15-min auto / staff). */
  decidedBy?: Decider;
  /** ISO timestamp of that decision. */
  decidedAt?: string;
  /** Server: storage link to the payment screenshot. Owner sees only "uploaded". Never public. */
  screenshot?: string;
  /** ISO timestamp of the customer's last change of date / time / tables. */
  changedAt?: string;
  /** What it was before that change, e.g. "Fri 4 Dec, 6:00 PM – 7:00 PM · DC203". */
  changedFrom?: string;
}

export interface User {
  firstName: string;
  lastName: string;
  /** Unique key / identity. */
  phone: string;
  /** Demo mode only (plaintext in localStorage); always `null` from the API — hashes never leave the server. */
  password: string | null;
  /** Contact email (required at sign-up; older accounts may have none). */
  email?: string;
  /** Present when created by staff at the counter. */
  walkIn?: boolean;
}

export interface Registration {
  id: string;
  /** Links to a `User`. */
  phone: string;
  name: string;
  /**
   * Links to an event. The design links by event **title**; the port should
   * link by `event.id` (see `docs/11-observations.md`).
   */
  eventName: string;
  createdAt: DateISO;
  status: RegistrationStatus;
  /** The event days registered for (empty on older, undated registrations). */
  dates?: DateISO[];
  /** Rs due: event fee × number of days, less any discount. */
  total?: number;
  /** Price before any discount (only when a discount applied). */
  baseTotal?: number;
  /** The discount / deal applied (blank = none). */
  deal?: string;
  /** ISO timestamp the payment screenshot was uploaded. */
  submittedAt?: string;
  /** Who decided the payment (WhatsApp tap / staff). */
  decidedBy?: Decider;
  decidedAt?: string;
  /** Server: storage link to the payment screenshot. Owner sees only "uploaded". Never public. */
  screenshot?: string;
  /** Present when `status === 'cancelled'`. */
  cancelledBy?: Actor;
}

/** The logged-in customer. Role is always `user`; `null` when logged out. */
export interface Session {
  role: "user";
  phone: string;
  firstName: string;
  lastName: string;
}

// ── Leagues: rankings + results (sheet tabs Leagues / League Results, client 2026-12-25) ──

/** A league that was played (Leagues tab). */
export interface League {
  id: string;
  name: string;
  /** The day it was played (`YYYY-MM-DD`), "" when not given. */
  dateISO: string;
  /** Optional free text (format, venue note …). */
  note: string;
}

/** One player's final result in one league (League Results tab, typed by staff). */
export interface LeagueResult {
  leagueId: string;
  /** Final position (1 = winner); 0 when not given. */
  position: number;
  /** The player's name as typed. */
  player: string;
  /** Optional: links the row to the player's website account (and photo). */
  phone: string;
  /** Ranking points awarded in this league (decided by the club, typed by hand). */
  points: number;
}

/** A player as shown publicly: name, points, photo — never their phone. */
export interface RankedPlayer {
  /** 1-based rank; tied points share a rank (1, 2, 2, 4). */
  rank: number;
  name: string;
  points: number;
  /** Leagues this player has results in. */
  leagues: number;
  /** Best final position across leagues (0 = unknown). */
  best: number;
  /** Profile photo URL, when the player uploaded one. */
  photo?: string;
}

export interface LeagueStanding {
  position: number;
  name: string;
  points: number;
  photo?: string;
}

export interface LeagueSummary extends League {
  players: number;
  /** Position-1 player's name ("" when none). */
  winner: string;
  standings: LeagueStanding[];
}

/** Everything the Leagues page shows. */
export interface LeagueBoard {
  /** Every player, highest total first (the Top 5 are the first five). */
  ranking: RankedPlayer[];
  /** Leagues with results, newest first. */
  leagues: LeagueSummary[];
}
