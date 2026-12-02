import { describe, it, expect, beforeEach } from "vitest";
import { createService, HttpError, CODE_MAX_ATTEMPTS, SENDS_PER_PHONE, type Caller } from "@/server/service";
import { createMemoryStore, TABS } from "@/server/store";
import { configToTabs } from "@/server/codec";
import { createMemoryKV } from "@/server/storage";
import { createOutboxWhatsApp, readOutbox, type OutboxMessage } from "@/server/whatsapp";
import { DEFAULT_CONFIG } from "@/lib/config";
import type { NewBooking } from "@/lib/data/types";
import type { Session } from "@/types";

// 2026-12-02 12:00 in Lahore (UTC+5) — a Wednesday.
const START = Date.UTC(2026, 11, 2, 7, 0);
const guest: Caller = { customer: null, staff: false };
const staff: Caller = { customer: null, staff: true };
const ali: Session = { role: "user", phone: "03001234567", firstName: "Ali", lastName: "Khan" };
const asAli: Caller = { customer: ali, staff: false };
const sara: Session = { role: "user", phone: "03119876543", firstName: "Sara", lastName: "Ahmed" };
const asSara: Caller = { customer: sara, staff: false };
const png = { data: new Uint8Array([137, 80, 78, 71]), contentType: "image/png" };

function setup(customers: Record<string, string>[] = []) {
  const tabs = configToTabs(DEFAULT_CONFIG);
  const store = createMemoryStore({
    [TABS.settings]: tabs.settings,
    [TABS.rates]: tabs.rates,
    [TABS.events]: tabs.events,
    [TABS.maintenance]: tabs.maintenance,
    [TABS.customers]: customers,
  });
  const kv = createMemoryKV();
  const clock = { t: START };
  const svc = createService({
    store,
    kv,
    whatsapp: createOutboxWhatsApp(kv, ["03330000000", "03440000000"]),
    staffPasscode: "letmein",
    secret: "test",
    now: () => new Date(clock.t),
  });
  const advance = (minutes: number) => (clock.t += minutes * 60_000);
  const outbox = () => readOutbox(kv);
  return { store, kv, svc, advance, outbox };
}

const booking = (over: Partial<NewBooking> = {}): NewBooking => ({
  phone: "",
  firstName: "",
  lastName: "",
  tables: [1],
  dateISO: "2026-12-03", // Thursday — no event holds table 1 then
  startMin: 600, // 10:00, off-peak (Rs 600/hr)
  endMin: 660,
  durLabel: "1 hr",
  players: 2,
  total: 1, // client-supplied totals are ignored for customers
  status: "held",
  ...over,
});

async function rejects(p: Promise<unknown>, status: number, code?: string) {
  const e = await p.then(() => null, (err: unknown) => err);
  expect(e).toBeInstanceOf(HttpError);
  expect((e as HttpError).status).toBe(status);
  if (code) expect((e as HttpError).code).toBe(code);
}

const last = (msgs: OutboxMessage[]) => msgs[msgs.length - 1];

describe("holding a slot", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));

  it("requires a logged-in customer (WhatsApp-verified)", async () => {
    await rejects(t.svc.createBooking(guest, booking()), 401, "login-required");
  });

  it("creates a 10-minute hold priced by the server, as the session's customer", async () => {
    const b = await t.svc.createBooking(asAli, booking({ phone: "03119999999", firstName: "Mallory" }));
    expect(b).toMatchObject({ status: "held", total: 600, phone: ali.phone, firstName: "Ali", createdAt: "2026-12-02" });
    expect(Date.parse(b.holdExpiresAt!) - START).toBe(10 * 60_000);
    expect(t.store.dump(TABS.bookings)[0]).toMatchObject({ status: "held", start: "10:00", tables: "1" });
  });

  it("a hold blocks the slot for others; it frees up when the hold expires", async () => {
    await t.svc.createBooking(asAli, booking());
    await rejects(t.svc.createBooking(asSara, booking({ startMin: 630, endMin: 690 })), 409, "slot-taken");
    t.advance(10);
    expect((await t.svc.listBookings(staff))[0].status).toBe("expired");
    await t.svc.createBooking(asSara, booking());
  });

  it("rejects event-held slots and invalid input", async () => {
    // Friday Night Smash holds tables 1–8, 19:00–22:00 on Fridays.
    await rejects(t.svc.createBooking(asAli, booking({ dateISO: "2026-12-04", startMin: 1140, endMin: 1200 })), 409);
    await rejects(t.svc.createBooking(asAli, booking({ tables: [99] })), 400);
    await rejects(t.svc.createBooking(asAli, booking({ startMin: 615, endMin: 675 })), 400);
    await rejects(t.svc.createBooking(asAli, booking({ startMin: 300, endMin: 360 })), 400);
    await rejects(t.svc.createBooking(asAli, booking({ dateISO: "2026-12-01" })), 400);
  });

  it("staff walk-ins are confirmed immediately, with discount + source", async () => {
    const b = await t.svc.createBooking(
      staff,
      booking({ phone: "03004445556", firstName: "W", lastName: "I", total: 500, source: "walk-in" }),
    );
    expect(b).toMatchObject({ status: "confirmed", total: 500, baseTotal: 600, source: "walk-in", decidedBy: "staff" });
  });
});

describe("payment → WhatsApp approval", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));
  const held = () => t.svc.createBooking(asAli, booking());

  it("uploading the screenshot → awaiting, every staff approver gets the review with Confirm/Deny", async () => {
    const b = await held();
    const after = await t.svc.submitPayment(asAli, b.id, png);
    expect(after).toMatchObject({ status: "awaiting", screenshot: "uploaded" }); // owner never sees storage keys
    const reviews = (await t.outbox()).filter((m) => m.kind === "payment_review");
    expect(reviews.map((m) => m.to)).toEqual(["03330000000", "03440000000"]);
    expect(reviews[0].buttons).toEqual([`confirm:${b.id}`, `deny:${b.id}`]);
    expect(await t.svc.getScreenshot(b.id)).toMatchObject({ contentType: "image/png" });
  });

  it("only the owner can pay, only images up to 5 MB, only while held", async () => {
    const b = await held();
    await rejects(t.svc.submitPayment(asSara, b.id, png), 403);
    await rejects(t.svc.submitPayment(guest, b.id, png), 401);
    await rejects(t.svc.submitPayment(asAli, b.id, { data: new Uint8Array(3), contentType: "application/pdf" }), 400);
    await rejects(
      t.svc.submitPayment(asAli, b.id, { data: new Uint8Array(5 * 1024 * 1024 + 1), contentType: "image/jpeg" }),
      400,
    );
    t.advance(11);
    await rejects(t.svc.submitPayment(asAli, b.id, png), 409, "hold-expired");
  });

  it("Confirm → confirmed + customer WhatsApp; a second tap is a no-op", async () => {
    const b = await held();
    await t.svc.submitPayment(asAli, b.id, png);
    expect(await t.svc.decide(b.id, "confirm", "admin")).toMatchObject({ status: "confirmed", decidedBy: "admin" });
    expect(last(await t.outbox())).toMatchObject({ to: ali.phone, kind: "booking_confirmed" });
    const n = (await t.outbox()).length;
    expect((await t.svc.decide(b.id, "deny", "admin")).status).toBe("confirmed");
    expect((await t.outbox()).length).toBe(n);
  });

  it("Deny → denied (slot released) + customer told about the refund", async () => {
    const b = await held();
    await t.svc.submitPayment(asAli, b.id, png);
    expect((await t.svc.decide(b.id, "deny", "admin")).status).toBe("denied");
    expect(last(await t.outbox())).toMatchObject({ to: ali.phone, kind: "booking_denied" });
    await t.svc.createBooking(asSara, booking()); // slot is free again
  });

  it("no answer in 15 minutes → auto-confirmed; the sweep persists it and notifies once", async () => {
    const b = await held();
    await t.svc.submitPayment(asAli, b.id, png);
    t.advance(14);
    expect((await t.svc.listBookings(staff))[0].status).toBe("awaiting");
    t.advance(1);
    expect((await t.svc.listBookings(staff))[0]).toMatchObject({ status: "confirmed", decidedBy: "auto" });
    expect(await t.svc.sweep()).toEqual({ expired: 0, autoConfirmed: 1 });
    expect(t.store.dump(TABS.bookings)[0]).toMatchObject({ status: "confirmed", decidedBy: "auto" });
    expect(last(await t.outbox())).toMatchObject({ kind: "booking_confirmed" });
    expect(await t.svc.sweep()).toEqual({ expired: 0, autoConfirmed: 0 });
    // A late tap after the auto-confirm changes nothing.
    expect((await t.svc.decide(b.id, "deny", "admin")).status).toBe("confirmed");
  });

  it("the sweep persists expired holds", async () => {
    await held();
    t.advance(10);
    expect(await t.svc.sweep()).toEqual({ expired: 1, autoConfirmed: 0 });
    expect(t.store.dump(TABS.bookings)[0].status).toBe("expired");
  });

  it("customers cancel held/confirmed upcoming bookings, not ones awaiting approval", async () => {
    const a = await held();
    expect((await t.svc.updateBooking(asAli, a.id, { status: "cancelled" })).status).toBe("cancelled");
    const b = await t.svc.createBooking(asAli, booking({ tables: [2] }));
    await t.svc.submitPayment(asAli, b.id, png);
    await rejects(t.svc.updateBooking(asAli, b.id, { status: "cancelled" }), 403);
    await rejects(t.svc.updateBooking(asSara, b.id, { status: "cancelled" }), 403);
    await t.svc.decide(b.id, "confirm", "admin");
    expect((await t.svc.updateBooking(asAli, b.id, { status: "cancelled" })).cancelledBy).toBe("user");
    expect((await t.svc.updateBooking(staff, a.id, { status: "no-show" })).status).toBe("no-show");
  });

  it("redacts other people's bookings for non-staff", async () => {
    await t.svc.createBooking(asAli, booking());
    await t.svc.createBooking(asSara, booking({ tables: [2] }));
    const seen = await t.svc.listBookings(asAli);
    expect(seen.find((b) => b.tables[0] === 2)).toMatchObject({ phone: "", firstName: "", total: 0, status: "held" });
    expect(seen.find((b) => b.tables[0] === 1)).toMatchObject({ phone: ali.phone, total: 600 });
    expect((await t.svc.listBookings(guest)).every((b) => b.phone === "")).toBe(true);
  });
});

describe("WhatsApp login codes", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));
  const codeFrom = async () => /(\d{6})/.exec(last(await t.outbox()).text)![1];

  it("accepts only Pakistani mobiles", async () => {
    expect(await t.svc.requestLoginCode("12345", "ip")).toMatchObject({ ok: false, error: "invalid-phone" });
    expect(await t.svc.requestLoginCode("+92 300 1234567", "ip")).toMatchObject({ ok: true, phone: "03001234567" });
  });

  it("new number: code → needsName → sign-up creates the customer (no password)", async () => {
    await t.svc.requestLoginCode("03001234567", "ip");
    expect(await t.svc.verifyLoginCode("03001234567", await codeFrom())).toMatchObject({ ok: true, needsName: true });
    expect(await t.svc.completeSignup("03001234567", "Ali", "Khan")).toMatchObject({ phone: "03001234567", firstName: "Ali" });
    expect(t.store.dump(TABS.customers)).toEqual([expect.objectContaining({ phone: "03001234567", passwordHash: "" })]);
  });

  it("known number: the code logs straight in; codes are single-use", async () => {
    await t.svc.completeSignup("03001234567", "Ali", "Khan");
    await t.svc.requestLoginCode("03001234567", "ip");
    const code = await codeFrom();
    expect(await t.svc.verifyLoginCode("03001234567", code)).toMatchObject({ ok: true, session: { firstName: "Ali" } });
    expect(await t.svc.verifyLoginCode("03001234567", code)).toMatchObject({ ok: false, error: "expired" });
  });

  it("wrong codes, attempt limit and expiry", async () => {
    await t.svc.requestLoginCode("03001234567", "ip");
    const code = await codeFrom();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < CODE_MAX_ATTEMPTS; i++) {
      expect((await t.svc.verifyLoginCode("03001234567", wrong)).error).toBe("bad-code");
    }
    expect((await t.svc.verifyLoginCode("03001234567", code)).error).toBe("too-many-attempts");
    await t.svc.requestLoginCode("03001234567", "ip2");
    const fresh = await codeFrom();
    t.advance(11);
    expect((await t.svc.verifyLoginCode("03001234567", fresh)).error).toBe("expired");
  });

  it("rate-limits sends per number", async () => {
    for (let i = 0; i < SENDS_PER_PHONE; i++) {
      expect((await t.svc.requestLoginCode("03001234567", `ip${i}`)).ok).toBe(true);
    }
    expect(await t.svc.requestLoginCode("03001234567", "ipX")).toMatchObject({ ok: false, error: "rate-limited" });
    t.advance(16);
    expect((await t.svc.requestLoginCode("03001234567", "ipY")).ok).toBe(true);
  });

  it("outbox (dev) mode reveals the code to the UI", async () => {
    expect((await t.svc.requestLoginCode("03001234567", "ip")).devCode).toMatch(/^\d{6}$/);
  });
});

describe("imported customers (no phone) match by exact name at sign-up", () => {
  const imported = (firstName: string, lastName: string) => ({
    phone: "", firstName, lastName, passwordHash: "", walkIn: "TRUE", createdAt: "2025-07-01", source: "accounts-import",
  });

  it("claims the single exact match (extra spaces ignored)", async () => {
    const t = setup([imported("Ahmed", "Raza"), imported("Bilal", "Shah")]);
    await t.svc.completeSignup("03004445556", "Ahmed", "Raza  ");
    const rows = t.store.dump(TABS.customers);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ phone: "03004445556", source: "accounts-import", createdAt: "2025-07-01" });
  });

  it("different spelling/case or ambiguous names stay separate", async () => {
    const t = setup([imported("Ahmed", "Raza"), imported("Ali", "Khan"), imported("Ali", "Khan")]);
    await t.svc.completeSignup("03001110001", "Ahmad", "Raza");
    await t.svc.completeSignup("03001110002", "ahmed", "raza");
    await t.svc.completeSignup("03001110003", "Ali", "Khan");
    const rows = t.store.dump(TABS.customers);
    expect(rows).toHaveLength(6);
    expect(rows.slice(0, 3).every((r) => r.phone === "")).toBe(true);
  });

  it("phone-less rows never match a login", async () => {
    const t = setup([imported("Zed", "Q")]);
    await t.svc.requestLoginCode("03007778889", "ip");
    const code = /(\d{6})/.exec(last(await t.outbox()).text)![1];
    expect(await t.svc.verifyLoginCode("03007778889", code)).toMatchObject({ needsName: true });
  });
});

describe("staff, users, config, registrations", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));
  const e1 = DEFAULT_CONFIG.events[0].id;
  const teamsOnly = DEFAULT_CONFIG.events.find((e) => !e.public)!.id;

  it("staff passcode comes from env only", () => {
    expect(t.svc.verifyStaffPass("letmein")).toBe(true);
    expect(t.svc.verifyStaffPass("smash123")).toBe(false);
    expect(createService({ store: createMemoryStore() }).verifyStaffPass("")).toBe(false);
  });

  it("user listing is staff-only and never includes credentials", async () => {
    await t.svc.completeSignup("03001234567", "Ali", "Khan");
    await rejects(t.svc.listUsers(asAli), 403);
    expect(await t.svc.listUsers(staff)).toEqual([
      { firstName: "Ali", lastName: "Khan", phone: "03001234567", password: null, walkIn: false },
    ]);
  });

  it("config is staff-writable only, hides the passcode, carries bank details", async () => {
    expect((await t.svc.getConfig()).staffPass).toBe("");
    await rejects(t.svc.saveConfig(asAli, DEFAULT_CONFIG), 403);
    const saved = await t.svc.saveConfig(staff, { ...DEFAULT_CONFIG, tables: 6, bankAccountNumber: "PK00" });
    expect(saved).toMatchObject({ tables: 6, bankAccountNumber: "PK00" });
  });

  it("registrations: login required, idempotent, invite-only blocked, capacity enforced, redacted", async () => {
    await rejects(t.svc.createRegistration(guest, { phone: "", name: "", eventName: e1 }), 401);
    const a = await t.svc.createRegistration(asAli, { phone: "x", name: "x", eventName: e1 });
    expect((await t.svc.createRegistration(asAli, { phone: "x", name: "x", eventName: e1 })).id).toBe(a.id);
    expect(a).toMatchObject({ phone: ali.phone, name: "Ali Khan" });
    await rejects(t.svc.createRegistration(asAli, { phone: "", name: "", eventName: teamsOnly }), 403);
    expect((await t.svc.listRegistrations(guest))[0]).toMatchObject({ phone: "", name: "" });
    await t.svc.saveConfig(staff, { ...DEFAULT_CONFIG, events: DEFAULT_CONFIG.events.map((e) => ({ ...e, capacity: 1 })) });
    await rejects(t.svc.createRegistration(asSara, { phone: "", name: "", eventName: e1 }), 409, "full");
  });
});
