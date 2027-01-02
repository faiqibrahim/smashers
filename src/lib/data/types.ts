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

import type { CodeStatus } from "@/lib/discounts";
import type {
  Booking,
  Config,
  LeagueBoard,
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
  codeStatus: CodeStatus;
}

/** Sign-up form (production fields + the WhatsApp code that proves the number). */
export interface NewUser {
  firstName: string;
  lastName: string;
  phone: string;
  /** Required for new accounts (contact info; login is phone + password). */
  email: string;
  password: string;
  /** 6-digit code sent to the phone on WhatsApp. */
  code: string;
}

/** The logged-in customer's own details (Profile tab). The phone is the login and can't be changed here. */
export interface Profile {
  phone: string;
  firstName: string;
  lastName: string;
  /** "" on older accounts. */
  email: string;
  /** ISO date the account was created ("" when unknown). */
  memberSince: string;
  /** Profile picture URL (absent = none yet). */
  photo?: string;
}

/** Editable profile fields. */
export interface ProfileUpdate {
  firstName: string;
  lastName: string;
  email: string;
}

/** Result of a profile change. Field errors (blank name, bad email, short password) throw with a message. */
export interface ProfileResult {
  ok: boolean;
  profile?: Profile;
  /** The refreshed session (new name) after a profile update. */
  session?: Session;
  /** Change password: the current password is wrong. */
  error?: "bad-password";
}

/** What a WhatsApp code is for: proving a new number, or resetting a password. */
export type CodePurpose = "signup" | "reset";

/** Result of the auth steps (login, send code, sign up, reset). */
export interface LoginResult {
  ok: boolean;
  /** Logged in. */
  session?: Session;
  phone?: string;
  error?:
    | "invalid-phone"
    | "rate-limited"
    /** The club-wide daily limit on WhatsApp codes is used up (Settings `dailyCodeLimit`). */
    | "busy"
    | "bad-code"
    | "expired"
    | "too-many-attempts"
    /** Sign-up: this number already has an account. */
    | "exists"
    /** Forgot password: no account with this number. */
    | "not-found"
    /** Login: wrong number or password. */
    | "bad-login"
    /** Login: the account has no password yet (use Forgot password). */
    | "no-password";
  /** Dev/demo only: the code, shown on screen instead of sent. */
  devCode?: string;
}

/** A customer's change to a confirmed booking: new date, start and tables. */
export interface BookingChange {
  dateISO: string;
  startMin: number;
  tables: number[];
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
  /** Move the customer's own confirmed booking (same length, session + number of tables). */
  changeBooking(id: string, change: BookingChange): Promise<Booking>;

  /** Price with any discount the logged-in customer gets (deals, promo code, membership). */
  quote(input: QuoteRequest): Promise<Quote>;

  // ── Users (identity = phone) ──
  listUsers(): Promise<User[]>;
  getUser(phone: string): Promise<User | null>;
  /** Upsert by phone (register, walk-in, staff edit). */
  saveUser(user: User): Promise<User>;

  // ── Event registrations ──
  listRegistrations(): Promise<Registration[]>;
  /**
   * Register for event days. A paid registration attaches the bank-transfer
   * screenshot (`file`) and stays `awaiting` until staff approve.
   */
  createRegistration(input: NewRegistration, file?: Blob): Promise<Registration>;
  updateRegistration(
    id: string,
    patch: Partial<Registration>,
  ): Promise<Registration>;

  // ── Customer auth (phone + password; WhatsApp code only to sign up / reset) + session ──
  /** `remember` = stay logged in on this device for 30 days (else until the browser closes). */
  login(phone: string, password: string, remember?: boolean): Promise<LoginResult>;
  /** Whether this phone already has an account (sign-up form validation). */
  phoneRegistered(phone: string): Promise<boolean>;
  /** Send a 6-digit WhatsApp code to sign up (number must be new) or reset (must exist). */
  requestCode(phone: string, purpose: CodePurpose): Promise<LoginResult>;
  /** Sign-up form + code → account created and logged in. */
  register(input: NewUser, remember?: boolean): Promise<LoginResult>;
  /** Forgot password step 2: check the code (unlocks step 3 for 15 minutes). */
  verifyResetCode(phone: string, code: string): Promise<LoginResult>;
  /** Forgot password step 3: the new password for the verified number → logged in. */
  resetPassword(password: string, remember?: boolean): Promise<LoginResult>;
  getSession(): Promise<Session | null>;
  setSession(session: Session | null): Promise<void>;

  // ── Profile (logged-in customer) ──
  /** The caller's own details, or `null` when logged out. */
  getProfile(): Promise<Profile | null>;
  /** Change name / email (phone stays). Returns the refreshed profile + session. */
  updateProfile(update: ProfileUpdate): Promise<ProfileResult>;
  /** Change the password: current one first, then the new one (≥ 6 characters). */
  changePassword(current: string, next: string): Promise<ProfileResult>;
  /** Upload / replace the profile picture (saved to the club's Google Drive). */
  uploadPhoto(file: Blob): Promise<Profile>;
  removePhoto(): Promise<Profile>;

  // ── Leagues (public) ──
  /** Overall ranking + every league's standings (from the sheet's Leagues / League Results tabs). */
  getLeagues(): Promise<LeagueBoard>;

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
