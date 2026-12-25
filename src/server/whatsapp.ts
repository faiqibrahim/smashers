/**
 * WhatsApp messaging for the booking flow (docs/14-whatsapp-booking.md).
 * `createCloudWhatsApp` talks to Meta's WhatsApp Cloud API using approved
 * templates; `createOutboxWhatsApp` records messages in storage instead (local
 * dev / before the Meta setup exists) so the whole flow can be exercised.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import type { Booking } from "@/types";
import { bookingTitle, isoLabel } from "@/lib/events";
import { clockLabel } from "@/lib/time";
import { fromISODate } from "@/lib/date";
import type { KV } from "./storage";

/** A booking as it goes into a message, with the club's table names resolved. */
export type BookingMessage = Booking & { tablesLabel?: string };

/** Which approved template family an event's messages use (by its id / title). */
export type EventKind = "league" | "training" | "tournament" | "other";

/** An event registration (League / Group Training / Cup) as it goes into a message. */
export interface RegistrationMessage {
  id: string;
  phone: string;
  name: string;
  /** Event title, e.g. "Ranking League". */
  event: string;
  kind: EventKind;
  /** Days + time, e.g. "Sat 12 Dec, Sun 13 Dec · 5:00 PM – 7:00 PM". */
  when: string;
  /** Days in full, e.g. "Saturday, December 12, 2026 & Sunday, December 13, 2026". */
  dates: string;
  /** "5:00 PM to 7:00 PM" (blank when the event is unknown). */
  time: string;
  /** Start / reporting time, "5:00 PM". */
  start: string;
  total: number;
}

/**
 * Which message family an event's registrations use. The Events `whatsapp`
 * column decides when set. Otherwise by id / title — except that a **dated**
 * one-off league or training gets the general texts (its own name, days and
 * time), because the club's League / Group Training templates describe the
 * regular weekend sessions (client, 2026-12-25).
 */
export function eventKindFor(e: { id: string; title: string; dateISO: string | null; whatsapp?: string }): EventKind {
  switch (e.whatsapp) {
    case "league": return "league";
    case "training": return "training";
    case "cup": return "tournament";
    case "general": return "other";
  }
  const kind = eventKind(e.id, e.title);
  return e.dateISO && (kind === "league" || kind === "training") ? "other" : kind;
}

/** "league" for a Ranking League, "training" for Group Training, "tournament" for a Cup. */
export function eventKind(id: string, title = ""): EventKind {
  const s = `${id} ${title}`.toLowerCase();
  if (s.includes("league")) return "league";
  if (s.includes("training")) return "training";
  if (/\b(cup|tournament)\b/.test(s)) return "tournament";
  return "other";
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Friday" */
export const dayName = (iso: string) => DAY_NAMES[fromISODate(iso).getDay()];
/** "December 4, 2026" */
export function monthDate(iso: string): string {
  const d = fromISODate(iso);
  return `${MONTH_NAMES[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
/** "Friday, December 4, 2026" */
export const longDate = (iso: string) => `${dayName(iso)}, ${monthDate(iso)}`;
/** "6:00 PM to 7:00 PM" */
export const timeRange = (startMin: number, endMin: number) => `${clockLabel(startMin)} to ${clockLabel(endMin)}`;

type Screenshot = { data: Uint8Array; contentType: string };

/** The cancellation policy line in the customer's booking confirmation. */
export const BOOKING_CANCEL_NOTE = "Bookings can only be cancelled at least 1 hour and 30 minutes before the scheduled time.";

export interface WhatsApp {
  readonly mode: "cloud" | "outbox";
  /** How many staff numbers get each review (a review = this many messages). */
  readonly staffCount: number;
  /** 6-digit code for sign-up / password reset. */
  sendLoginCode(to: string, code: string): Promise<void>;
  /** To every staff approver: screenshot + details + Confirm/Deny buttons. */
  sendPaymentReview(b: BookingMessage, screenshot: Screenshot): Promise<void>;
  sendConfirmed(b: BookingMessage): Promise<void>;
  sendDenied(b: BookingMessage): Promise<void>;
  /** The customer cancelled a confirmed booking (refund within 3 days). */
  sendBookingCancelled(b: BookingMessage): Promise<void>;
  /** The customer moved a confirmed booking (`b.changedFrom` = the old date / time / table). */
  sendBookingChanged(b: BookingMessage): Promise<void>;
  /** To every staff approver: a registration's screenshot + Confirm/Deny. */
  sendRegistrationReview(r: RegistrationMessage, screenshot: Screenshot): Promise<void>;
  sendRegistrationConfirmed(r: RegistrationMessage): Promise<void>;
  sendRegistrationDenied(r: RegistrationMessage): Promise<void>;
  sendRegistrationCancelled(r: RegistrationMessage): Promise<void>;
}

export type Decision = "confirm" | "deny";

/** Button payloads carry the decision + booking id, e.g. `confirm:b17…`. */
export const buttonPayload = (d: Decision, bookingId: string) => `${d}:${bookingId}`;

export function parseButtonPayload(p: string): { decision: Decision; bookingId: string } | null {
  const m = /^(confirm|deny):(.+)$/.exec(p.trim());
  return m ? { decision: m[1] as Decision, bookingId: m[2] } : null;
}

/** `WHATSAPP_ADMIN_NUMBERS` ("0300…, 0321…") → list of numbers. */
export function parseAdminNumbers(v: string | undefined): string[] {
  // Comma/semicolon/newline separated; spaces inside a number are fine ("0333 1111111").
  return (v ?? "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
}

/** Pakistani mobile `03XXXXXXXXX` → WhatsApp's international form `923XXXXXXXXX`. */
export function toWaId(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.startsWith("0") ? `92${d.slice(1)}` : d;
}

/** Human summary used in messages. */
export function bookingSummary(b: BookingMessage) {
  return {
    name: `${b.firstName} ${b.lastName}`.trim(),
    tables: b.tablesLabel || bookingTitle(b.tables),
    when: `${isoLabel(b.dateISO)}, ${clockLabel(b.startMin)} – ${clockLabel(b.endMin)}`,
    day: dayName(b.dateISO),
    date: monthDate(b.dateISO),
    longDate: longDate(b.dateISO),
    time: timeRange(b.startMin, b.endMin),
    amount: `Rs ${b.total.toLocaleString("en-US")}`,
  };
}

// ── Meta Cloud API ──

export interface CloudConfig {
  token: string;
  phoneNumberId: string;
  /** Staff numbers that receive Confirm/Deny requests (first tap wins). */
  adminNumbers: string[];
  /** Template language code (as approved in WhatsApp Manager). */
  lang?: string;
}

const GRAPH = "https://graph.facebook.com/v21.0";

/**
 * Template names in WhatsApp Manager, as approved there (docs/whatsapp-templates.md).
 * The club wrote its own texts (2026-12); the variables each one expects, in
 * order, are listed next to it — changing a template's variables in Meta
 * breaks the matching send below. No message shows a reference number; the
 * Confirm/Deny buttons carry the id in their hidden payload.
 */
export const TEMPLATES = {
  loginCode: "login_code", // code
  paymentReview: "payment_review", // [image] name, phone, table, day, date, time, amount + Confirm/Deny
  bookingConfirmed: "booking_confirmed", // table, "Fri 4 Dec, 6:00 PM – 7:00 PM"
  bookingDenied: "booking_denied", // name, long date, time
  bookingCancelled: "booking_cancelled", // name, table, long date, time
  bookingChanged: "booking_changed", // name, previous (date · time · table), table, long date, time
  registrationReview: "registration_review", // [image] name, phone, event, dates, time, amount + Confirm/Deny
  registrationDenied: "registration_denied", // name, event, dates
  leagueConfirmed: "league_confirmed", // name, dates, reporting time
  leagueCancelled: "league_cancellation", // name, dates
  trainingConfirmed: "group_training_confirmed", // name, dates, time
  trainingCancelled: "group_training_cancelled", // name, dates, time
  tournamentConfirmed: "smashers_tournament_confirmed", // name, dates
  registrationConfirmed: "registration_confirmed", // any other event: name, event, dates, time
  registrationCancelled: "registration_cancelled", // other events + Cup: name, event, dates
} as const;

/** The confirmation template + variables for a registration (by event kind). */
export function registrationConfirmedTemplate(r: RegistrationMessage): [string, string[]] {
  switch (r.kind) {
    case "league": return [TEMPLATES.leagueConfirmed, [r.name, r.dates, r.start || "See the events page"]];
    case "training": return [TEMPLATES.trainingConfirmed, [r.name, r.dates, r.time || "See the events page"]];
    case "tournament": return [TEMPLATES.tournamentConfirmed, [r.name, r.dates]];
    default: return [TEMPLATES.registrationConfirmed, [r.name, r.event, r.dates, r.time || "See the events page"]];
  }
}

/** The cancellation template + variables for a registration (by event kind). */
export function registrationCancelledTemplate(r: RegistrationMessage): [string, string[]] {
  switch (r.kind) {
    case "league": return [TEMPLATES.leagueCancelled, [r.name, r.dates]];
    case "training": return [TEMPLATES.trainingCancelled, [r.name, r.dates, r.time || "See the events page"]];
    default: return [TEMPLATES.registrationCancelled, [r.name, r.event, r.dates]];
  }
}

export function createCloudWhatsApp(cfg: CloudConfig): WhatsApp {
  const lang = { code: cfg.lang ?? "en" };
  const auth = { authorization: `Bearer ${cfg.token}` };

  async function send(to: string, template: object) {
    const res = await fetch(`${GRAPH}/${cfg.phoneNumberId}/messages`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: toWaId(to), type: "template", template }),
      // Fail fast with a clear error instead of hanging the request.
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`WhatsApp send failed ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const text = (...xs: string[]) => xs.map((t) => ({ type: "text", text: t }));
  /** A body-only template with positional variables. */
  const body = (name: string, vars: string[]) => ({
    name,
    language: lang,
    components: [{ type: "body", parameters: text(...vars) }],
  });

  /** Upload an image to WhatsApp media → its id (for an image header). */
  async function uploadMedia(shot: Screenshot): Promise<string> {
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", shot.contentType);
    form.append("file", new Blob([shot.data as BlobPart], { type: shot.contentType }), "payment");
    const up = await fetch(`${GRAPH}/${cfg.phoneNumberId}/media`, { method: "POST", headers: auth, body: form, signal: AbortSignal.timeout(20_000) });
    if (!up.ok) throw new Error(`WhatsApp media upload failed ${up.status}: ${(await up.text()).slice(0, 300)}`);
    return ((await up.json()) as { id: string }).id;
  }

  /** Screenshot + details + Confirm/Deny to every approver; the first tap decides. */
  async function review(template: string, mediaId: string, body: string[], id: string) {
    const results = await Promise.allSettled(cfg.adminNumbers.map((admin) => send(admin, {
      name: template,
      language: lang,
      components: [
        { type: "header", parameters: [{ type: "image", image: { id: mediaId } }] },
        { type: "body", parameters: text(...body) },
        { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: buttonPayload("confirm", id) }] },
        { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: buttonPayload("deny", id) }] },
      ],
    })));
    if (results.every((r) => r.status === "rejected")) throw (results[0] as PromiseRejectedResult).reason;
  }

  return {
    mode: "cloud",
    staffCount: cfg.adminNumbers.length,
    async sendLoginCode(to, code) {
      // Authentication templates: code in the body + the copy-code (URL) button.
      await send(to, {
        name: TEMPLATES.loginCode,
        language: lang,
        components: [
          { type: "body", parameters: text(code) },
          { type: "button", sub_type: "url", index: "0", parameters: text(code) },
        ],
      });
    },
    async sendPaymentReview(b, shot) {
      const s = bookingSummary(b);
      await review(TEMPLATES.paymentReview, await uploadMedia(shot), [s.name, b.phone, s.tables, s.day, s.date, s.time, s.amount], b.id);
    },
    async sendConfirmed(b) {
      const s = bookingSummary(b);
      await send(b.phone, body(TEMPLATES.bookingConfirmed, [s.tables, s.when]));
    },
    async sendDenied(b) {
      const s = bookingSummary(b);
      await send(b.phone, body(TEMPLATES.bookingDenied, [s.name, s.longDate, s.time]));
    },
    async sendBookingCancelled(b) {
      const s = bookingSummary(b);
      await send(b.phone, body(TEMPLATES.bookingCancelled, [s.name, s.tables, s.longDate, s.time]));
    },
    async sendBookingChanged(b) {
      const s = bookingSummary(b);
      await send(b.phone, body(TEMPLATES.bookingChanged, [s.name, b.changedFrom || "-", s.tables, s.longDate, s.time]));
    },
    async sendRegistrationReview(r, shot) {
      await review(TEMPLATES.registrationReview, await uploadMedia(shot), [r.name, r.phone, r.event, r.dates, r.time || "See the events page", money(r.total)], r.id);
    },
    async sendRegistrationConfirmed(r) {
      await send(r.phone, body(...registrationConfirmedTemplate(r)));
    },
    async sendRegistrationDenied(r) {
      await send(r.phone, body(TEMPLATES.registrationDenied, [r.name, r.event, r.dates]));
    },
    async sendRegistrationCancelled(r) {
      await send(r.phone, body(...registrationCancelledTemplate(r)));
    },
  };
}

const money = (n: number) => `Rs ${n.toLocaleString("en-US")}`;

// ── Dev outbox ──

export interface OutboxMessage {
  at: string;
  to: string;
  kind:
    | "login_code"
    | "payment_review"
    | "booking_confirmed"
    | "booking_denied"
    | "booking_cancelled"
    | "booking_changed"
    | "registration_review"
    | "registration_confirmed"
    | "registration_denied"
    | "registration_cancelled";
  text: string;
  /** Review messages only: the button payloads a tap would send. */
  buttons?: string[];
}

const OUTBOX_KEY = "dev/outbox";

export function createOutboxWhatsApp(kv: KV, adminNumbers: string[] = ["STAFF"]): WhatsApp {
  async function push(m: Omit<OutboxMessage, "at">) {
    const list = (await kv.getJSON<OutboxMessage[]>(OUTBOX_KEY)) ?? [];
    list.push({ ...m, at: new Date().toISOString() });
    await kv.setJSON(OUTBOX_KEY, list.slice(-100));
    console.info(`[whatsapp:outbox] → ${m.to} (${m.kind}) ${m.text.replace(/\n/g, " | ")}`);
  }
  return {
    mode: "outbox",
    staffCount: adminNumbers.length,
    sendLoginCode: (to, code) => push({ to, kind: "login_code", text: `${code} is your verification code.` }),
    async sendPaymentReview(b) {
      const s = bookingSummary(b);
      for (const to of adminNumbers) {
        await push({
          to,
          kind: "payment_review",
          text: `[screenshot] New booking payment to check\nCustomer: ${s.name}\nWhatsApp: ${b.phone}\nTable: ${s.tables}\nDay: ${s.day}\nDate: ${s.date}\nTime: ${s.time}\nAmount: ${s.amount}`,
          buttons: [buttonPayload("confirm", b.id), buttonPayload("deny", b.id)],
        });
      }
    },
    async sendConfirmed(b) {
      const s = bookingSummary(b);
      await push({
        to: b.phone,
        kind: "booking_confirmed",
        text: `Your Smashers booking is confirmed! ✅\nTable: ${s.tables}\nWhen: ${s.when}\n\nNote: ${BOOKING_CANCEL_NOTE}\n\nSee you at the club!`,
      });
    },
    async sendDenied(b) {
      const s = bookingSummary(b);
      await push({ to: b.phone, kind: "booking_denied", text: `We were unable to verify the payment for your Smashers booking.\nName: ${s.name}\nDate: ${s.longDate}\nTime: ${s.time}\n\nYour booking has been cancelled and the slot released.` });
    },
    async sendBookingCancelled(b) {
      const s = bookingSummary(b);
      await push({
        to: b.phone,
        kind: "booking_cancelled",
        text: `Your booking at Smashers has been cancelled.\nName: ${s.name}\nTable: ${s.tables}\nDay & Date: ${s.longDate}\nTime: ${s.time}\n\nKindly share your bank account details to process the refund (0–3 working days).`,
      });
    },
    async sendBookingChanged(b) {
      const s = bookingSummary(b);
      await push({
        to: b.phone,
        kind: "booking_changed",
        text: `Your Smashers booking has been changed.\nName: ${s.name}\nPrevious: ${b.changedFrom ?? "-"}\nNew table: ${s.tables}\nNew Day & Date: ${s.longDate}\nNew time: ${s.time}`,
      });
    },
    async sendRegistrationReview(r) {
      for (const to of adminNumbers) {
        await push({
          to,
          kind: "registration_review",
          text: `[screenshot] New event registration to check\nCustomer: ${r.name}\nWhatsApp: ${r.phone}\nEvent: ${r.event}\nDay & Date: ${r.dates}\nTime: ${r.time}\nAmount: ${money(r.total)}`,
          buttons: [buttonPayload("confirm", r.id), buttonPayload("deny", r.id)],
        });
      }
    },
    async sendRegistrationConfirmed(r) {
      await push({
        to: r.phone,
        kind: "registration_confirmed",
        text: `(${registrationConfirmedTemplate(r)[0]}) Your ${r.event} registration is confirmed! ✅\n${registrationConfirmedTemplate(r)[1].join("\n")}`,
      });
    },
    async sendRegistrationDenied(r) {
      await push({
        to: r.phone,
        kind: "registration_denied",
        text: `We were unable to verify the payment for your ${r.event} registration.\nName: ${r.name}\nDay & Date: ${r.dates}`,
      });
    },
    async sendRegistrationCancelled(r) {
      await push({
        to: r.phone,
        kind: "registration_cancelled",
        text: `(${registrationCancelledTemplate(r)[0]}) Your ${r.event} registration has been cancelled.\n${registrationCancelledTemplate(r)[1].join("\n")}`,
      });
    },
  };
}

export async function readOutbox(kv: KV): Promise<OutboxMessage[]> {
  return (await kv.getJSON<OutboxMessage[]>(OUTBOX_KEY)) ?? [];
}

// ── Webhook ──

/** Verify Meta's `X-Hub-Signature-256` (HMAC-SHA256 of the raw body with the app secret). */
export function verifyWebhookSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const got = header.slice(7);
  return got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

interface WebhookMessage {
  from?: string;
  type?: string;
  button?: { payload?: string };
  interactive?: { button_reply?: { id?: string } };
}

/** Button taps in a webhook payload: who tapped (wa id) and the payload. */
export function extractButtonTaps(body: unknown): { from: string; payload: string }[] {
  const out: { from: string; payload: string }[] = [];
  const entries = (body as { entry?: { changes?: { value?: { messages?: unknown[] } }[] }[] })?.entry ?? [];
  for (const e of entries)
    for (const c of e.changes ?? [])
      for (const m of (c.value?.messages ?? []) as WebhookMessage[]) {
        // Template quick-reply → type "button"; session interactive reply → "interactive".
        const payload = m.type === "button" ? m.button?.payload : m.interactive?.button_reply?.id;
        if (typeof payload === "string" && typeof m.from === "string") out.push({ from: m.from, payload });
      }
  return out;
}
