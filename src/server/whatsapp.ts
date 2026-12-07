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
import type { KV } from "./storage";

/** A booking as it goes into a message, with the club's table names resolved. */
export type BookingMessage = Booking & { tablesLabel?: string };

/** An event registration (League / Group Training) as it goes into a message. */
export interface RegistrationMessage {
  id: string;
  phone: string;
  name: string;
  /** Event title, e.g. "Ranking League". */
  event: string;
  /** Days + time, e.g. "Sat 12 Dec, Sun 13 Dec · 5:00 PM – 7:00 PM". */
  when: string;
  total: number;
}

type Screenshot = { data: Uint8Array; contentType: string };

/** The cancellation policy line in the customer's booking confirmation. */
export const BOOKING_CANCEL_NOTE = "Bookings can only be cancelled at least 1 hour and 30 minutes before the scheduled time.";
export const REGISTRATION_CANCEL_NOTE = "Registrations cannot be cancelled within 24 hours of the event.";

export interface WhatsApp {
  readonly mode: "cloud" | "outbox";
  /** 6-digit code for sign-up / password reset. */
  sendLoginCode(to: string, code: string): Promise<void>;
  /** To every staff approver: screenshot + details + Confirm/Deny buttons. */
  sendPaymentReview(b: BookingMessage, screenshot: Screenshot): Promise<void>;
  sendConfirmed(b: BookingMessage): Promise<void>;
  sendDenied(b: BookingMessage): Promise<void>;
  /** The customer cancelled a confirmed booking (refund within 3 days). */
  sendBookingCancelled(b: BookingMessage): Promise<void>;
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
 * Template names in WhatsApp Manager (docs/whatsapp-templates.md). No message
 * shows a reference number (2026-12-06); the Confirm/Deny buttons still carry
 * the id in their hidden payload.
 */
export const TEMPLATES = {
  loginCode: "login_code",
  paymentReview: "payment_review",
  bookingConfirmed: "booking_confirmed",
  bookingDenied: "booking_denied",
  bookingCancelled: "booking_cancelled",
  registrationReview: "registration_review",
  registrationConfirmed: "registration_confirmed",
  registrationDenied: "registration_denied",
  registrationCancelled: "registration_cancelled",
} as const;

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
  const body = (name: string, ...vars: string[]) => ({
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
      await review(TEMPLATES.paymentReview, await uploadMedia(shot), [s.name, b.phone, s.tables, s.when, s.amount], b.id);
    },
    async sendConfirmed(b) {
      const s = bookingSummary(b);
      await send(b.phone, body(TEMPLATES.bookingConfirmed, s.tables, s.when));
    },
    async sendDenied(b) {
      const s = bookingSummary(b);
      await send(b.phone, body(TEMPLATES.bookingDenied, s.tables, s.when));
    },
    async sendBookingCancelled(b) {
      const s = bookingSummary(b);
      await send(b.phone, body(TEMPLATES.bookingCancelled, s.tables, s.when));
    },
    async sendRegistrationReview(r, shot) {
      await review(TEMPLATES.registrationReview, await uploadMedia(shot), [r.name, r.phone, r.event, r.when, money(r.total)], r.id);
    },
    async sendRegistrationConfirmed(r) {
      await send(r.phone, body(TEMPLATES.registrationConfirmed, r.event, r.when));
    },
    async sendRegistrationDenied(r) {
      await send(r.phone, body(TEMPLATES.registrationDenied, r.event, r.when));
    },
    async sendRegistrationCancelled(r) {
      await send(r.phone, body(TEMPLATES.registrationCancelled, r.event, r.when));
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
    sendLoginCode: (to, code) => push({ to, kind: "login_code", text: `${code} is your verification code.` }),
    async sendPaymentReview(b) {
      const s = bookingSummary(b);
      for (const to of adminNumbers) {
        await push({
          to,
          kind: "payment_review",
          text: `[screenshot] New booking payment to check\nCustomer: ${s.name}\nWhatsApp: ${b.phone}\nTable: ${s.tables}\nWhen: ${s.when}\nAmount: ${s.amount}`,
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
      await push({ to: b.phone, kind: "booking_denied", text: `We couldn't verify the payment for your Smashers booking (${s.tables}, ${s.when}), so the slot has been released. Our team will contact you about the refund.` });
    },
    async sendBookingCancelled(b) {
      const s = bookingSummary(b);
      await push({
        to: b.phone,
        kind: "booking_cancelled",
        text: `Your Smashers booking has been cancelled.\nTable: ${s.tables}\nWhen: ${s.when}\n\nYour refund will be processed within up to 3 days.`,
      });
    },
    async sendRegistrationReview(r) {
      for (const to of adminNumbers) {
        await push({
          to,
          kind: "registration_review",
          text: `[screenshot] New event registration to check\nCustomer: ${r.name}\nWhatsApp: ${r.phone}\nEvent: ${r.event}\nWhen: ${r.when}\nAmount: ${money(r.total)}`,
          buttons: [buttonPayload("confirm", r.id), buttonPayload("deny", r.id)],
        });
      }
    },
    async sendRegistrationConfirmed(r) {
      await push({
        to: r.phone,
        kind: "registration_confirmed",
        text: `Your Smashers registration is confirmed! ✅\nEvent: ${r.event}\nWhen: ${r.when}\n\nNote: ${REGISTRATION_CANCEL_NOTE}\n\nSee you at the club!`,
      });
    },
    async sendRegistrationDenied(r) {
      await push({
        to: r.phone,
        kind: "registration_denied",
        text: `We couldn't verify the payment for your ${r.event} registration (${r.when}). Our team will contact you about the refund.`,
      });
    },
    async sendRegistrationCancelled(r) {
      await push({
        to: r.phone,
        kind: "registration_cancelled",
        text: `Your Smashers registration has been cancelled.\nEvent: ${r.event}\nWhen: ${r.when}\n\nAny payment will be refunded within up to 3 days.`,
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
