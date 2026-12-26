import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import {
  buttonPayload,
  extractButtonTaps,
  parseAdminNumbers,
  parseButtonPayload,
  toWaId,
  verifyWebhookSignature,
} from "@/server/whatsapp";

describe("whatsapp helpers", () => {
  it("button payloads round-trip and reject junk", () => {
    expect(parseButtonPayload(buttonPayload("confirm", "b17-x"))).toEqual({ decision: "confirm", bookingId: "b17-x" });
    expect(parseButtonPayload("deny:b1")).toEqual({ decision: "deny", bookingId: "b1" });
    expect(parseButtonPayload("refund:b1")).toBeNull();
  });

  it("parses the approver list", () => {
    expect(parseAdminNumbers("03001234567, 0321-7654321;0333 1111111")).toEqual([
      "03001234567",
      "0321-7654321",
      "0333 1111111",
    ]);
    expect(parseAdminNumbers("0333 1111111").map(toWaId)).toEqual(["923331111111"]);
    expect(parseAdminNumbers(undefined)).toEqual([]);
  });

  it("converts local mobiles to WhatsApp ids", () => {
    expect(toWaId("03001234567")).toBe("923001234567");
    expect(toWaId("+92 300 1234567")).toBe("923001234567");
  });

  it("verifies Meta's X-Hub-Signature-256", () => {
    const body = '{"entry":[]}';
    const sig = `sha256=${createHmac("sha256", "s3cret").update(body).digest("hex")}`;
    expect(verifyWebhookSignature(body, sig, "s3cret")).toBe(true);
    expect(verifyWebhookSignature(body, sig, "other")).toBe(false);
    expect(verifyWebhookSignature(`${body} `, sig, "s3cret")).toBe(false);
    expect(verifyWebhookSignature(body, null, "s3cret")).toBe(false);
  });

  it("extracts template quick-reply and interactive button taps", () => {
    const hook = {
      entry: [{ changes: [{ value: { messages: [
        { from: "923330000000", type: "button", button: { payload: "confirm:b1", text: "Confirm" } },
        { from: "923330000000", type: "interactive", interactive: { button_reply: { id: "deny:b2" } } },
        { from: "923330000000", type: "text", text: { body: "hi" } },
      ] } }] }],
    };
    expect(extractButtonTaps(hook)).toEqual([
      { from: "923330000000", payload: "confirm:b1" },
      { from: "923330000000", payload: "deny:b2" },
    ]);
    expect(extractButtonTaps({})).toEqual([]);
  });
});

// ── The club's approved templates: names + variables in Meta's order ──
import { createCloudWhatsApp, eventKind, eventKindFor, type BookingMessage, type RegistrationMessage } from "@/server/whatsapp";

function fakeMeta() {
  const sent: { to: string; name: string; vars: string[]; header?: boolean }[] = [];
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith("/media")) return new Response(JSON.stringify({ id: "MEDIA1" }));
    const msg = JSON.parse(String(init?.body));
    const comps = msg.template.components as { type: string; parameters: { text?: string }[] }[];
    sent.push({
      to: msg.to,
      name: msg.template.name,
      vars: comps.find((c) => c.type === "body")!.parameters.map((p) => p.text!),
      header: comps.some((c) => c.type === "header"),
    });
    return new Response("{}");
  };
  return { sent, fetchImpl };
}

const booking: BookingMessage = {
  id: "b1", phone: "03001234567", firstName: "Ali", lastName: "Khan", tables: [2], tablesLabel: "Apollo Onyx 2",
  dateISO: "2026-12-04", startMin: 1080, endMin: 1140, durLabel: "1 hr", total: 1000, status: "awaiting",
};
const reg = (kind: RegistrationMessage["kind"], event: string): RegistrationMessage => ({
  id: "r1", phone: "03001234567", name: "Ali Khan", event, kind, when: "Sat 12 Dec · 5:00 PM – 7:00 PM",
  dates: "Saturday, December 12, 2026", time: "5:00 PM to 7:00 PM", start: "5:00 PM", total: 2500,
});

describe("cloud WhatsApp → the club's approved templates", () => {
  async function run(f: (wa: ReturnType<typeof createCloudWhatsApp>) => Promise<void>) {
    const meta = fakeMeta();
    const orig = globalThis.fetch;
    globalThis.fetch = meta.fetchImpl as typeof fetch;
    try {
      await f(createCloudWhatsApp({ token: "t", phoneNumberId: "p", adminNumbers: ["03330000000"] }));
    } finally {
      globalThis.fetch = orig;
    }
    return meta.sent;
  }
  const shot = { data: new Uint8Array([1]), contentType: "image/jpeg" };

  it("bookings: review (7 vars + image), confirmed, denied, cancelled", async () => {
    const sent = await run(async (wa) => {
      await wa.sendPaymentReview(booking, shot);
      await wa.sendConfirmed(booking);
      await wa.sendDenied(booking);
      await wa.sendBookingCancelled(booking);
    });
    expect(sent).toEqual([
      { to: "923330000000", name: "payment_review", header: true,
        vars: ["Ali Khan", "03001234567", "Apollo Onyx 2", "Friday", "December 4, 2026", "6:00 PM to 7:00 PM", "Rs 1,000"] },
      { to: "923001234567", name: "booking_confirmed", header: false, vars: ["Apollo Onyx 2", "Fri 4 Dec, 6:00 PM – 7:00 PM"] },
      { to: "923001234567", name: "booking_denied", header: false, vars: ["Ali Khan", "Friday, December 4, 2026", "6:00 PM to 7:00 PM"] },
      { to: "923001234567", name: "booking_cancelled", header: false,
        vars: ["Ali Khan", "Apollo Onyx 2", "Friday, December 4, 2026", "6:00 PM to 7:00 PM"] },
    ]);
  });

  it("registrations pick the League / Group Training / Cup template, else the generic one", async () => {
    const sent = await run(async (wa) => {
      for (const [k, t] of [["league", "Ranking League"], ["training", "Group Training"], ["tournament", "Smashers Cup"], ["other", "Open Day"]] as const) {
        await wa.sendRegistrationConfirmed(reg(k, t));
        await wa.sendRegistrationCancelled(reg(k, t));
      }
      await wa.sendRegistrationReview(reg("training", "Group Training"), shot);
      await wa.sendRegistrationDenied(reg("league", "Ranking League"));
    });
    const d = "Saturday, December 12, 2026";
    expect(sent.map((s) => [s.name, s.vars])).toEqual([
      ["league_confirmed", ["Ali Khan", d, "5:00 PM"]],
      ["league_cancellation", ["Ali Khan", d]],
      ["group_training_confirmed", ["Ali Khan", d, "5:00 PM to 7:00 PM"]],
      ["group_training_cancelled", ["Ali Khan", d, "5:00 PM to 7:00 PM"]],
      ["smashers_tournament_confirmed", ["Ali Khan", d]],
      ["registration_cancelled", ["Ali Khan", "Smashers Cup", d]],
      ["registration_confirmed", ["Ali Khan", "Open Day", d, "5:00 PM to 7:00 PM"]],
      ["registration_cancelled", ["Ali Khan", "Open Day", d]],
      ["registration_review", ["Ali Khan", "03001234567", "Group Training", d, "5:00 PM to 7:00 PM", "Rs 2,500"]],
      ["registration_denied", ["Ali Khan", "Ranking League", d]],
    ]);
  });

  it("event kind from id / title", () => {
    expect(eventKind("league", "Smashers Table Tennis Ranking League")).toBe("league");
    expect(eventKind("group-training", "Group Training")).toBe("training");
    expect(eventKind("smashers-tournament", "Smashers Cup")).toBe("tournament");
    expect(eventKind("open-day", "Open Day")).toBe("other");
  });
});

describe("eventKindFor (which texts an event's registrations get)", () => {
  const ev = (over: Partial<{ id: string; title: string; dateISO: string | null; whatsapp: string }>) => ({
    id: "ranking-league", title: "Ranking League", dateISO: null, ...over,
  });
  it("the regular weekly league / training use the club's own templates", () => {
    expect(eventKindFor(ev({}))).toBe("league");
    expect(eventKindFor(ev({ id: "group-training", title: "Group Training" }))).toBe("training");
  });
  it("a dated one-off league gets the general texts with its own name, days and time", () => {
    expect(eventKindFor(ev({ id: "new-year-league", title: "New Year League", dateISO: "2027-01-01" }))).toBe("other");
    expect(eventKindFor(ev({ id: "smashers-cup", title: "Smashers Cup", dateISO: "2027-01-01" }))).toBe("tournament");
  });
  it("the Events whatsapp column decides when set", () => {
    expect(eventKindFor(ev({ whatsapp: "general" }))).toBe("other");
    expect(eventKindFor(ev({ id: "x", title: "Open Day", dateISO: "2027-01-01", whatsapp: "league" }))).toBe("league");
  });
});
