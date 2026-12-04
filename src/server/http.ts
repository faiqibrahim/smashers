/**
 * Glue between Next.js route handlers and the service: env config, the caller
 * (from signed httpOnly cookies), cookie issuing, and uniform JSON errors.
 * Server-only — never import from client components.
 */

import "server-only";
import { after, NextResponse, type NextRequest } from "next/server";
import type { Session } from "@/types";
import { createSheetsClient, createSheetsStore } from "./store";
import { createSheetsLedger } from "./ledger";
import { createService, HttpError, type Caller, type Service } from "./service";
import { signToken, verifyToken } from "./crypto";
import { whatsAppFromEnv } from "./whatsapp";

const CUSTOMER_COOKIE = "smashers_session";
const STAFF_COOKIE = "smashers_staff";
/** "Keep me logged in": a persistent 10-day cookie. */
const CUSTOMER_TTL = 60 * 60 * 24 * 10; // 10 days
/** Otherwise a browser-session cookie (gone when the browser closes), token valid ≤ 1 day. */
const CUSTOMER_SESSION_TTL = 60 * 60 * 24;
const STAFF_TTL = 60 * 60 * 12; // 12 hours

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v : undefined;
}

let service: Service | null = null;

/** The configured service, or a 503 if the Sheets backend isn't configured. */
export function getService(): Service {
  if (service) return service;
  const sheetId = env("GOOGLE_SHEETS_ID");
  const clientEmail = env("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const privateKey = env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");
  if (!sheetId || !clientEmail || !privateKey || !env("SESSION_SECRET")) {
    throw new HttpError(503, "backend-not-configured", "Backend is not configured");
  }
  const client = createSheetsClient({ sheetId, clientEmail, privateKey });
  service = createService({
    store: createSheetsStore(client),
    staffPasscode: env("STAFF_PASSCODE"),
    whatsapp: whatsAppFromEnv(),
    // The books live in the same spreadsheet; posting is still off until the
    // owner sets Settings accountingSync = TRUE + accountingFrom.
    ledger: createSheetsLedger(client),
    // Post to the books after the response so bookings don't wait on it.
    defer: (task) => after(task),
  });
  return service;
}

function secret(): string {
  const s = env("SESSION_SECRET");
  if (!s) throw new HttpError(503, "backend-not-configured", "Backend is not configured");
  return s;
}

export function getCaller(req: NextRequest): Caller {
  const s = secret();
  const customer = verifyToken<Session>(req.cookies.get(CUSTOMER_COOKIE)?.value, s);
  const staff = verifyToken<{ staff: true }>(req.cookies.get(STAFF_COOKIE)?.value, s);
  return {
    customer: customer
      ? { role: "user", phone: customer.phone, firstName: customer.firstName, lastName: customer.lastName }
      : null,
    staff: !!staff?.staff,
  };
}

const cookieBase = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

/**
 * Log the customer in with a signed httpOnly cookie (never the password).
 * `remember` = persistent for 10 days; otherwise a session cookie the browser
 * drops when it closes. `null` logs out.
 */
export function setCustomerCookie(res: NextResponse, session: Session | null, remember = false): NextResponse {
  if (!session) res.cookies.set(CUSTOMER_COOKIE, "", { ...cookieBase, maxAge: 0 });
  else if (remember)
    res.cookies.set(CUSTOMER_COOKIE, signToken(session, secret(), CUSTOMER_TTL), {
      ...cookieBase,
      maxAge: CUSTOMER_TTL,
    });
  else res.cookies.set(CUSTOMER_COOKIE, signToken(session, secret(), CUSTOMER_SESSION_TTL), cookieBase);
  return res;
}

export function setStaffCookie(res: NextResponse, unlocked: boolean): NextResponse {
  if (!unlocked) res.cookies.set(STAFF_COOKIE, "", { ...cookieBase, maxAge: 0 });
  else
    res.cookies.set(STAFF_COOKIE, signToken({ staff: true }, secret(), STAFF_TTL), {
      ...cookieBase,
      maxAge: STAFF_TTL,
    });
  return res;
}

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });

/** Read a JSON body or throw a 400. */
export async function body<T>(req: NextRequest): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "bad-request", "Invalid JSON body");
  }
}

/** Wrap a handler: HttpErrors become JSON `{ error, message }`; others a logged 500. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status);
      console.error("[api]", e);
      return json({ error: "server-error", message: "Something went wrong. Please try again." }, 500);
    }
  };
}
