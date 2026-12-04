/**
 * The data-access seam. Both surfaces talk to the app **only** through
 * `SmashersRepository` — never `localStorage` or `fetch` directly (CLAUDE.md).
 * Today the `localAdapter` implements it over `localStorage`; later a
 * `restAdapter` implements the same interface over the API, and nothing in the
 * UI changes (docs/02-architecture.md, docs/10-port-plan.md Phase 2).
 *
 * Methods are async on purpose: the local adapter resolves immediately, but the
 * contract already matches a networked backend.
 */

import type {
  Booking,
  Config,
  Registration,
  Session,
  User,
} from "@/types";

/** A booking to create; the repository assigns `id` (and `createdAt` if absent). */
export type NewBooking = Omit<Booking, "id"> & {
  id?: string;
  /** Promo code typed at checkout (the server decides the discount). */
  promoCode?: string;
};

/** A registration to create; the repository assigns `id`, `createdAt`, `status`. */
export type NewRegistration = Omit<
  Registration,
  "id" | "createdAt" | "status"
> & { status?: Registration["status"]; promoCode?: string };

/** Ask the server for the price of a booking or event registration (with discounts). */
export type QuoteRequest =
  | {
      kind: "booking";
      tables: number[];
      dateISO: string;
      startMin: number;
      endMin: number;
      session: string;
      promoCode?: string;
    }
  | { kind: "event"; eventId: string; dates: string[]; promoCode?: string };

export interface Quote {
  /** Price before discount, Rs. */
  base: number;
  /** Rs off (0 = none). */
  discount: number;
  total: number;
  /** e.g. "WELCOME10 · 10% off" ("" = no discount). */
  label: string;
  /** What happened to the promo code: none typed / applied / not valid here / a better discount won. */
  codeStatus: "none" | "applied" | "invalid" | "not-better";
}

/** New-account details, asked once a WhatsApp number is verified. */
export interface NewUser {
  firstName: string;
  lastName: string;
  /** Required for new accounts (contact only — login is by WhatsApp code). */
  email: string;
}

/** Result of the WhatsApp login steps (request code → verify → maybe sign up). */
export interface LoginResult {
  ok: boolean;
  /** Known customer → logged in. */
  session?: Session;
  /** Verified number with no account yet → ask for name + email. */
  needsName?: boolean;
  phone?: string;
  /** Prefill for the name step (e.g. a walk-in staff already know). */
  firstName?: string;
  lastName?: string;
  error?: "invalid-phone" | "rate-limited" | "bad-code" | "expired" | "too-many-attempts";
  /** Dev/demo only: the code, shown on screen instead of sent. */
  devCode?: string;
}

export interface SmashersRepository {
  // ── Config (the staff-managed CMS) ──
  getConfig(): Promise<Config>;
  saveConfig(config: Config): Promise<Config>;

  // ── Bookings ──
  listBookings(): Promise<Booking[]>;
  createBooking(input: NewBooking): Promise<Booking>;
  /** Patch a booking (status change, edit, cancel). Throws if id is unknown. */
  updateBooking(id: string, patch: Partial<Booking>): Promise<Booking>;
  /** Upload the bank-transfer screenshot for a held booking → `awaiting`. */
  submitPayment(id: string, file: Blob): Promise<Booking>;

  /** Price with any discount the logged-in customer gets (deals, promo code, membership). */
  quote(input: QuoteRequest): Promise<Quote>;

  // ── Users (identity = phone) ──
  listUsers(): Promise<User[]>;
  getUser(phone: string): Promise<User | null>;
  /** Upsert by phone (register, walk-in, staff edit). */
  saveUser(user: User): Promise<User>;

  // ── Event registrations ──
  listRegistrations(): Promise<Registration[]>;
  createRegistration(input: NewRegistration): Promise<Registration>;
  updateRegistration(
    id: string,
    patch: Partial<Registration>,
  ): Promise<Registration>;

  // ── Customer login (WhatsApp one-time code) + session ──
  /** Send a 6-digit login code to a WhatsApp number. */
  requestLoginCode(phone: string): Promise<LoginResult>;
  /**
   * Check the code: logs in a known customer, or returns `needsName`.
   * `remember` = stay logged in on this device for 30 days (else until the browser closes).
   */
  verifyLoginCode(phone: string, code: string, remember?: boolean): Promise<LoginResult>;
  /** Name + email step for a just-verified new number → logged in. */
  completeSignup(input: NewUser, remember?: boolean): Promise<LoginResult>;
  getSession(): Promise<Session | null>;
  setSession(session: Session | null): Promise<void>;

  // ── Staff passcode gate ──
  verifyStaffPass(pass: string): Promise<boolean>;
  getStaffAuth(): Promise<boolean>;
  setStaffAuth(unlocked: boolean): Promise<void>;
}

/** Minimal `localStorage`-shaped contract (so adapters are injectable/testable). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Canonical storage keys (design parity — docs/03-data-model.md). */
export const STORAGE_KEYS = {
  config: "smashers_config",
  bookings: "smashers_bookings",
  users: "smashers_users",
  regs: "smashers_regs",
  session: "smashers_session",
  staffAuth: "smashers_staff_auth",
} as const;
