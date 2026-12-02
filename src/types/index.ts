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
 * - Identity is the **phone number** (no email, no user id).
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
/** Who approved a payment: staff via WhatsApp, the 15-min auto-confirm, or the staff portal. */
export type Decider = "admin" | "auto" | "staff";
export type RegistrationStatus = "confirmed" | "cancelled";
/** Who performed a destructive action (e.g. a cancellation). */
export type Actor = "admin" | "user";

/**
 * A pricing rule: an ordered price window. The **first** matching rule wins
 * (see `rateAt`). An empty `tables`/`days` array means "applies to all".
 */
export interface PriceRule {
  id: string;
  label: string;
  /** Window start, day-minutes (inclusive). */
  from: number;
  /** Window end, day-minutes (exclusive). */
  to: number;
  /** Hourly rate in PKR while this window applies. */
  price: number;
  /** Table numbers this rule is scoped to; `[]` = all tables. */
  tables: number[];
  /** Weekdays this rule is scoped to; `[]` = every day. */
  days: Weekday[];
}

export interface Pricing {
  /** Rs/hour fallback when no rule matches. */
  defaultRate: number;
  /** Rs/month membership (flat, marketing display). */
  membership: number;
  /** Rs/hour coaching (flat, marketing display). */
  coaching: number;
  /** Ordered price windows; first match wins. */
  rules: PriceRule[];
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
}

export interface Maintenance {
  id: string;
  /** Table number blocked. */
  table: number;
  /** Date of the block; `null` = blocked every day. */
  dateISO: DateISO | null;
  note: string;
}

export interface Social {
  ig: string;
  fb: string;
  wa: string;
}

/**
 * The CMS object. `loadConfig()` deep-merges saved config over `DEFAULT_CONFIG`,
 * so fields added to defaults appear for existing records.
 */
export interface Config {
  arena: string;
  heroEyebrow: string;
  heroSub: string;
  footerBlurb: string;
  /** Table count (staff clamps 1–16). */
  tables: number;
  pricing: Pricing;
  hoursWeekday: string;
  hoursWeekend: string;
  /** Booking-grid start hour (24h). */
  openFrom: number;
  /** Booking-grid end hour; may exceed 24 (25 = 1 AM next day). */
  openTo: number;
  contactPhone: string;
  contactEmail: string;
  /** `\n` becomes a line break when rendered. */
  address: string;
  social: Social;
  /** Bank-transfer details shown when a customer pays for a held slot. */
  bankName: string;
  bankAccountTitle: string;
  /** Account number or IBAN. */
  bankAccountNumber: string;
  /** Staff portal passcode. Plaintext in the design only — never persist client-side in the port. */
  staffPass: string;
  events: ArenaEvent[];
  maintenance: Maintenance[];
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
  /** Party size, 1–4. */
  players: number;
  /** Rs charged. */
  total: number;
  /** Computed price before any staff discount. */
  baseTotal?: number;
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
  /** Who decided the payment, once `confirmed` / `denied` via the WhatsApp flow. */
  decidedBy?: Decider;
  /** ISO timestamp of that decision. */
  decidedAt?: string;
  /** Storage key of the payment screenshot (server-side only; never a public URL). */
  screenshot?: string;
}

export interface User {
  firstName: string;
  lastName: string;
  /** Unique key / identity. */
  phone: string;
  /** Plaintext in the design only; `null` for walk-ins. */
  password: string | null;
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
}

/** The logged-in customer. Role is always `user`; `null` when logged out. */
export interface Session {
  role: "user";
  phone: string;
  firstName: string;
  lastName: string;
}
