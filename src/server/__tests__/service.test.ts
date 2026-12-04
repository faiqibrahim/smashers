import { describe, it, expect, beforeEach } from "vitest";
import {
  createService,
  HttpError,
  isValidEmail,
  CODE_MAX_ATTEMPTS,
  SENDS_PER_PHONE,
  type Caller,
} from "@/server/service";
import { createMemoryStore, TABS } from "@/server/store";
import { configToTabs } from "@/server/codec";
import { createMemoryKV } from "@/server/storage";
import { createOutboxWhatsApp, readOutbox, type OutboxMessage } from "@/server/whatsapp";
import { DEFAULT_CONFIG } from "@/lib/config";
import type { NewBooking } from "@/lib/data/types";
import type { Session } from "@/types";

// 2026-12-02 12:00 in Lahore (UTC+5) — a Wednesday.
const NOW = new Date(Date.UTC(2026, 11, 2, 7, 0));
const guest: Caller = { customer: null, staff: false };
const staff: Caller = { customer: null, staff: true };
const ali: Session = { role: "user", phone: "03001234567", firstName: "Ali", lastName: "Khan" };
const asAli: Caller = { customer: ali, staff: false };
const sara: Session = { role: "user", phone: "03119876543", firstName: "Sara", lastName: "Ahmed" };
const asSara: Caller = { customer: sara, staff: false };
const STAFF_PHONES = ["03330000000", "03440000000"];
const png = { data: new Uint8Array([137, 80, 78, 71]), contentType: "image/png" };

function setup(opts: { customers?: Record<string, string>[]; whatsapp?: boolean } = {}) {
  const tabs = configToTabs(DEFAULT_CONFIG);
  const store = createMemoryStore({
    [TABS.settings]: tabs.settings,
    [TABS.rates]: tabs.rates,
    [TABS.hours]: tabs.hours,
    [TABS.tables]: tabs.tables,
    [TABS.events]: tabs.events,
    [TABS.maintenance]: tabs.maintenance,
    ...(opts.customers ? { [TABS.customers]: opts.customers } : {}),
  });
  const kv = createMemoryKV();
  const clock = { t: NOW.getTime() };
  const svc = createService({
    store,
    staffPasscode: "letmein",
    now: () => new Date(clock.t),
    kv,
    whatsapp: opts.whatsapp === false ? undefined : createOutboxWhatsApp(kv, STAFF_PHONES),
    secret: "test",
  });
  const advance = (minutes: number) => (clock.t += minutes * 60_000);
  const outbox = () => readOutbox(kv);
  return { store, svc, kv, advance, outbox };
}

const last = (msgs: OutboxMessage[]) => msgs[msgs.length - 1];
const codeIn = (m: OutboxMessage) => /(\d{6})/.exec(m.text)![1];

/** Sign a new customer up the WhatsApp way (code → name + email). */
async function signUp(t: ReturnType<typeof setup>, phone: string, first: string, lastName: string, email = "x@example.com") {
  await t.svc.requestLoginCode(phone, "ip");
  await t.svc.verifyLoginCode(phone, codeIn(last(await t.outbox())));
  return t.svc.completeSignup(phone, { firstName: first, lastName, email });
}

const booking = (over: Partial<NewBooking> = {}): NewBooking => ({
  phone: "03119876543",
  firstName: "Sara",
  lastName: "Ahmed",
  tables: [1],
  dateISO: "2026-12-03", // Thursday — no events; open 3 PM – 1 AM
  startMin: 1080, // 6:00 PM
  endMin: 1140,
  durLabel: "1 hr",
  session: "singles", // Rs 1,000/hr per table
  total: 1, // client-supplied totals are ignored for non-staff
  status: "confirmed",
  ...over,
});

async function rejects(p: Promise<unknown>, status: number, code?: string) {
  const e = await p.then(() => null, (err: unknown) => err);
  expect(e).toBeInstanceOf(HttpError);
  expect((e as HttpError).status).toBe(status);
  if (code) expect((e as HttpError).code).toBe(code);
}

describe("bookings", () => {
  let svc: ReturnType<typeof setup>["svc"];
  let store: ReturnType<typeof setup>["store"];
  beforeEach(() => ({ svc, store } = setup()));

  it("requires an account: logged-out callers get 401 login-required", async () => {
    await rejects(svc.createBooking(guest, booking()), 401, "login-required");
    expect(store.dump(TABS.bookings)).toHaveLength(0);
  });

  it("customer booking: server computes the price and stores a row", async () => {
    const b = await svc.createBooking(asSara, booking());
    expect(b.total).toBe(1000);
    expect(b.session).toBe("singles");
    expect(b.createdAt).toBe("2026-12-02");
    expect(store.dump(TABS.bookings)).toHaveLength(1);
    expect(store.dump(TABS.bookings)[0]).toMatchObject({
      start: "6:00 PM", end: "7:00 PM", tables: "1", session: "singles", phone: sara.phone,
    });
  });

  it("prices by session type and table count, ignoring the client's total", async () => {
    const b = await svc.createBooking(asSara, booking({ session: "doubles", tables: [1, 2], endMin: 1110 }));
    expect(b.total).toBe(1400); // 2 tables × Rs 700 (30 min of Doubles)
  });

  it("falls back to the first session type for an unknown one", async () => {
    const b = await svc.createBooking(asSara, booking({ session: "vip" }));
    expect(b).toMatchObject({ session: "singles", total: 1000 });
  });

  it("any start minute: 6:06 PM for 1 hr 30 min of Doubles", async () => {
    const b = await svc.createBooking(asSara, booking({ startMin: 1086, endMin: 1176, session: "doubles", durLabel: "" }));
    expect(b.total).toBe(2100);
    expect(store.dump(TABS.bookings)[0]).toMatchObject({
      start: "6:06 PM", end: "7:36 PM", session: "doubles", total: "2100", durLabel: "1 hr 30 min",
    });
    // Overlap is exact: 7:36 PM onwards is free, 7:35 PM is not.
    await rejects(svc.createBooking(asAli, booking({ startMin: 1175, endMin: 1205 })), 409, "slot-taken");
    await svc.createBooking(asAli, booking({ startMin: 1176, endMin: 1206 }));
  });

  it("duration must be whole 30-minute steps, at least 30 minutes", async () => {
    await rejects(svc.createBooking(asSara, booking({ startMin: 1086, endMin: 1100 })), 400);
    await rejects(svc.createBooking(asSara, booking({ startMin: 1080, endMin: 1125 })), 400);
    await rejects(svc.createBooking(asSara, booking({ startMin: 1080, endMin: 1080 })), 400);
  });

  it("enforces daily hours: from 3 PM, the last booking may end at closing", async () => {
    await rejects(svc.createBooking(asSara, booking({ startMin: 840, endMin: 900 })), 400); // 2–3 PM
    const thuLast = await svc.createBooking(asSara, booking({ startMin: 1440, endMin: 1500 })); // Thu → ends 1 AM
    expect(thuLast.endMin).toBe(1500);
    await rejects(svc.createBooking(asSara, booking({ startMin: 1470, endMin: 1530, tables: [2] })), 400); // past 1 AM
    // Friday (2026-12-04) runs until 4 AM.
    const friLate = await svc.createBooking(asSara, booking({ dateISO: "2026-12-04", startMin: 1620, endMin: 1680 }));
    expect(store.dump(TABS.bookings).at(-1)).toMatchObject({ start: "3:00 AM", end: "4:00 AM" });
    expect(friLate.endMin).toBe(1680);
    await rejects(svc.createBooking(asSara, booking({ dateISO: "2026-12-04", startMin: 1650, endMin: 1710, tables: [2] })), 400);
  });

  it("rejects a double booking of the same table/slot with 409", async () => {
    await svc.createBooking(asSara, booking());
    await rejects(svc.createBooking(asAli, booking({ startMin: 1110, endMin: 1170 })), 409, "slot-taken");
    // a different table is fine
    await svc.createBooking(asAli, booking({ tables: [2] }));
  });

  it("rejects slots held by an event", async () => {
    // Group Training holds both tables 5–7 PM on Saturdays and Sundays.
    await rejects(svc.createBooking(asSara, booking({ dateISO: "2026-12-05", startMin: 1020, endMin: 1080 })), 409);
  });

  it("respects time-range closures from the Maintenance tab", async () => {
    await store.replaceAll(TABS.maintenance, [
      { id: "m1", tables: "1", date: "3 Dec 2026", start: "6:00 PM", end: "8:00 PM", note: "Re-netting" },
    ]);
    await rejects(svc.createBooking(asSara, booking({ startMin: 1170, endMin: 1230 })), 409, "slot-taken");
    await svc.createBooking(asSara, booking({ tables: [2] })); // other table open
    await svc.createBooking(asSara, booking({ startMin: 1200, endMin: 1260 })); // 8 PM: reopened
  });

  it("validates tables, times and dates", async () => {
    await rejects(svc.createBooking(asSara, booking({ tables: [99] })), 400);
    await rejects(svc.createBooking(asSara, booking({ startMin: 600, endMin: 660 })), 400); // before opening
    await rejects(svc.createBooking(asSara, booking({ dateISO: "2026-12-01" })), 400); // past
  });

  it("customers always book as themselves", async () => {
    const b = await svc.createBooking(asAli, booking({ phone: "03119999999", firstName: "Mallory" }));
    expect(b).toMatchObject({ phone: ali.phone, firstName: "Ali" });
  });

  it("staff can set a discounted total and a source", async () => {
    const b = await svc.createBooking(staff, booking({ total: 500, source: "walk-in" }));
    expect(b).toMatchObject({ total: 500, baseTotal: 1000, source: "walk-in" });
  });

  it("redacts other people's bookings for guests and customers, not staff", async () => {
    await svc.createBooking(asSara, booking());
    await svc.createBooking(asAli, booking({ tables: [2] }));
    const seenByAli = await svc.listBookings(asAli);
    // Others: the name (for the chart) but no phone and no amount.
    const sara = seenByAli.find((b) => b.tables[0] === 1)!;
    expect(sara).toMatchObject({ phone: "", firstName: "Sara", total: 0 });
    expect(sara.lastName).not.toBe("");
    expect(seenByAli.find((b) => b.tables[0] === 2)).toMatchObject({ phone: ali.phone, total: 1000 });
    expect((await svc.listBookings(guest)).every((b) => b.phone === "")).toBe(true);
    expect((await svc.listBookings(staff)).map((b) => b.firstName).sort()).toEqual(["Ali", "Sara"]);
  });

  it("customers can cancel only their own bookings; staff can patch any", async () => {
    const mine = await svc.createBooking(asAli, booking());
    const theirs = await svc.createBooking(asSara, booking({ tables: [2] }));
    await rejects(svc.updateBooking(asAli, theirs.id, { status: "cancelled" }), 403);
    await rejects(svc.updateBooking(asAli, mine.id, { total: 0 }), 403);
    await rejects(svc.updateBooking(guest, mine.id, { status: "cancelled" }), 403);
    expect(await svc.updateBooking(asAli, mine.id, { status: "cancelled" })).toMatchObject({
      status: "cancelled",
      cancelledBy: "user",
    });
    expect(await svc.updateBooking(staff, theirs.id, { status: "no-show" })).toMatchObject({ status: "no-show" });
    await rejects(svc.updateBooking(staff, "nope", {}), 404);
  });

  it("customers can cancel online until 1 hour before the start (Settings cancelCutoff)", async () => {
    // NOW = Wed 2 Dec 12:00 PM. A 1:30 PM start today is 90 min away; 12:45 PM is 45 min away.
    const ok = await svc.createBooking(staff, booking({ phone: ali.phone, firstName: "Ali", lastName: "Khan", dateISO: "2026-12-02", startMin: 810, endMin: 870 }));
    const late = await svc.createBooking(staff, booking({ phone: ali.phone, firstName: "Ali", lastName: "Khan", dateISO: "2026-12-02", startMin: 765, endMin: 825, tables: [2] }));
    const e = await svc.updateBooking(asAli, late.id, { status: "cancelled" }).catch((x) => x);
    expect((e as HttpError).status).toBe(403);
    expect((e as HttpError).message).toMatch(/up to 1 hour before the start/);
    expect(await svc.updateBooking(asAli, ok.id, { status: "cancelled" })).toMatchObject({ status: "cancelled" });
    // Staff can still cancel any time.
    expect(await svc.updateBooking(staff, late.id, { status: "cancelled" })).toMatchObject({ status: "cancelled" });
  });
});

describe("WhatsApp login codes + sign-up", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));

  it("accepts only Pakistani mobiles", async () => {
    expect(await t.svc.requestLoginCode("12345", "ip")).toMatchObject({ ok: false, error: "invalid-phone" });
    expect(await t.svc.requestLoginCode("+92 300 1234567", "ip")).toMatchObject({ ok: true, phone: "03001234567" });
  });

  it("new number: code → needsName → sign-up with name + email (no password stored)", async () => {
    await t.svc.requestLoginCode("03001234567", "ip");
    const v = await t.svc.verifyLoginCode("03001234567", codeIn(last(await t.outbox())));
    expect(v).toMatchObject({ ok: true, needsName: true });
    const s = await t.svc.completeSignup("03001234567", { firstName: "Ali", lastName: "Khan", email: "Ali@Example.com" });
    expect(s).toMatchObject({ phone: "03001234567", firstName: "Ali" });
    expect(t.store.dump(TABS.customers)).toEqual([
      expect.objectContaining({ phone: "03001234567", email: "ali@example.com", passwordHash: "", walkIn: "FALSE" }),
    ]);
  });

  it("sign-up requires a valid email", async () => {
    expect(isValidEmail("ali@example.com")).toBe(true);
    await rejects(t.svc.completeSignup("03001234567", { firstName: "Ali", lastName: "Khan", email: "nope" }), 400);
    await rejects(t.svc.completeSignup("03001234567", { firstName: "Ali", lastName: "", email: "a@b.co" }), 400);
  });

  it("known number: the code logs straight in; codes are single-use", async () => {
    await signUp(t, "03001234567", "Ali", "Khan");
    await t.svc.requestLoginCode("03001234567", "ip");
    const code = codeIn(last(await t.outbox()));
    expect(await t.svc.verifyLoginCode("03001234567", code)).toMatchObject({ ok: true, session: { firstName: "Ali" } });
    expect(await t.svc.verifyLoginCode("03001234567", code)).toMatchObject({ ok: false, error: "expired" });
  });

  it("a staff walk-in verifying their number is asked to complete the account (prefilled)", async () => {
    await t.svc.saveUser(staff, { firstName: "Walk", lastName: "In", phone: "03007776666", password: null });
    await t.svc.requestLoginCode("03007776666", "ip");
    const v = await t.svc.verifyLoginCode("03007776666", codeIn(last(await t.outbox())));
    expect(v).toMatchObject({ needsName: true, firstName: "Walk", lastName: "In" });
    await t.svc.completeSignup("03007776666", { firstName: "Walk", lastName: "In", email: "w@example.com" });
    expect(t.store.dump(TABS.customers)).toHaveLength(1);
    expect(t.store.dump(TABS.customers)[0]).toMatchObject({ walkIn: "FALSE", email: "w@example.com" });
  });

  it("wrong codes, attempt limit and expiry", async () => {
    await t.svc.requestLoginCode("03001234567", "ip");
    const code = codeIn(last(await t.outbox()));
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < CODE_MAX_ATTEMPTS; i++) {
      expect((await t.svc.verifyLoginCode("03001234567", wrong)).error).toBe("bad-code");
    }
    expect((await t.svc.verifyLoginCode("03001234567", code)).error).toBe("too-many-attempts");
    await t.svc.requestLoginCode("03001234567", "ip2");
    const fresh = codeIn(last(await t.outbox()));
    t.advance(11);
    expect((await t.svc.verifyLoginCode("03001234567", fresh)).error).toBe("expired");
  });

  it("rate-limits sends per number (every code costs money)", async () => {
    for (let i = 0; i < SENDS_PER_PHONE; i++) {
      expect((await t.svc.requestLoginCode("03001234567", `ip${i}`)).ok).toBe(true);
    }
    expect(await t.svc.requestLoginCode("03001234567", "ipX")).toMatchObject({ ok: false, error: "rate-limited" });
    t.advance(16);
    expect((await t.svc.requestLoginCode("03001234567", "ipY")).ok).toBe(true);
  });

  it("dev outbox reveals the code to the UI; without WhatsApp, login explains it's unavailable", async () => {
    expect((await t.svc.requestLoginCode("03001234567", "ip")).devCode).toMatch(/^\d{6}$/);
    await rejects(setup({ whatsapp: false }).svc.requestLoginCode("03001234567", "ip"), 503, "whatsapp-unavailable");
  });

  it("user listing is staff-only and never includes credentials", async () => {
    await signUp(t, "03001234567", "Ali", "Khan", "ali@example.com");
    await rejects(t.svc.listUsers(asAli), 403);
    expect(await t.svc.listUsers(staff)).toEqual([
      { firstName: "Ali", lastName: "Khan", phone: "03001234567", password: null, walkIn: false },
    ]);
  });

  it("staff passcode comes from env only", () => {
    expect(t.svc.verifyStaffPass("letmein")).toBe(true);
    expect(t.svc.verifyStaffPass("smash123")).toBe(false);
    expect(createService({ store: createMemoryStore() }).verifyStaffPass("")).toBe(false);
  });
});

describe("booking payment → WhatsApp approval", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));
  const held = () => t.svc.createBooking(asAli, booking());

  it("a customer booking is a 10-minute hold that blocks the slot until it lapses", async () => {
    const b = await held();
    expect(b).toMatchObject({ status: "held", phone: ali.phone, total: 1000 });
    expect(Date.parse(b.holdExpiresAt!) - NOW.getTime()).toBe(10 * 60_000);
    await rejects(t.svc.createBooking(asSara, booking()), 409, "slot-taken");
    t.advance(10);
    expect((await t.svc.listBookings(staff))[0].status).toBe("expired");
    await t.svc.createBooking(asSara, booking());
  });

  it("uploading the screenshot → awaiting; every staff approver gets Confirm/Deny", async () => {
    const b = await held();
    expect(await t.svc.submitPayment(asAli, b.id, png)).toMatchObject({ status: "awaiting", screenshot: "uploaded" });
    const reviews = (await t.outbox()).filter((m) => m.kind === "payment_review");
    expect(reviews.map((m) => m.to)).toEqual(STAFF_PHONES);
    expect(reviews[0].buttons).toEqual([`confirm:${b.id}`, `deny:${b.id}`]);
    expect(await t.svc.getScreenshot(b.id)).toMatchObject({ contentType: "image/png" });
  });

  it("only the owner pays, only images ≤ 5 MB, only while held", async () => {
    const b = await held();
    await rejects(t.svc.submitPayment(asSara, b.id, png), 403);
    await rejects(t.svc.submitPayment(guest, b.id, png), 401);
    await rejects(t.svc.submitPayment(asAli, b.id, { data: new Uint8Array(3), contentType: "application/pdf" }), 400);
    await rejects(t.svc.submitPayment(asAli, b.id, { data: new Uint8Array(5 * 1024 * 1024 + 1), contentType: "image/jpeg" }), 400);
    t.advance(11);
    await rejects(t.svc.submitPayment(asAli, b.id, png), 409, "hold-expired");
  });

  it("Confirm → confirmed + customer WhatsApp; a second tap does nothing", async () => {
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
    await t.svc.createBooking(asSara, booking());
  });

  it("no answer in 15 minutes → auto-confirmed; the sweep persists it and notifies once", async () => {
    const b = await held();
    await t.svc.submitPayment(asAli, b.id, png);
    t.advance(15);
    expect((await t.svc.listBookings(staff))[0]).toMatchObject({ status: "confirmed", decidedBy: "auto" });
    expect(await t.svc.sweep()).toEqual({ expired: 0, autoConfirmed: 1 });
    expect(t.store.dump(TABS.bookings)[0]).toMatchObject({ status: "confirmed", decidedBy: "auto" });
    expect(last(await t.outbox())).toMatchObject({ kind: "booking_confirmed" });
    expect(await t.svc.sweep()).toEqual({ expired: 0, autoConfirmed: 0 });
    expect((await t.svc.decide(b.id, "deny", "admin")).status).toBe("confirmed");
  });

  it("customers may drop a hold any time, but not a payment awaiting approval", async () => {
    const a = await held();
    expect((await t.svc.updateBooking(asAli, a.id, { status: "cancelled" })).status).toBe("cancelled");
    const b = await t.svc.createBooking(asAli, booking({ tables: [2] }));
    await t.svc.submitPayment(asAli, b.id, png);
    await rejects(t.svc.updateBooking(asAli, b.id, { status: "cancelled" }), 403);
  });
});

describe("registrations (by day)", () => {
  let svc: ReturnType<typeof setup>["svc"];
  let store: ReturnType<typeof setup>["store"];
  beforeEach(() => ({ svc, store } = setup()));
  const GT = "group-training"; // Sat & Sun, Rs 2,500 / day
  const SAT = "2026-12-05";
  const SUN = "2026-12-06";
  const reg = (dates: string[], eventName = GT) => ({ phone: "x", name: "x", eventName, dates });

  it("requires login, bills fee × days, stores dates + total, links by event id", async () => {
    await rejects(svc.createRegistration(guest, reg([SAT])), 401);
    const one = await svc.createRegistration(asAli, reg([SAT]));
    expect(one).toMatchObject({ phone: ali.phone, name: "Ali Khan", eventName: GT, dates: [SAT], total: 2500 });
    const both = await svc.createRegistration(asSara, { ...reg([SUN, SAT]), total: 1 } as never);
    expect(both).toMatchObject({ dates: [SAT, SUN], total: 5000 });
    expect(store.dump(TABS.registrations)[1]).toMatchObject({ dates: `${SAT},${SUN}`, total: "5000" });
  });

  it("only accepts real upcoming event days", async () => {
    await rejects(svc.createRegistration(asAli, reg([])), 400);
    await rejects(svc.createRegistration(asAli, reg(["2026-12-03"])), 400); // a Thursday
    await rejects(svc.createRegistration(asAli, reg(["2026-11-29"])), 400); // past Sunday
    await rejects(svc.createRegistration(asAli, reg(["2026-12-26"])), 400); // beyond the look-ahead
  });

  it("is idempotent per day and adds only new days", async () => {
    const a = await svc.createRegistration(asAli, reg([SAT]));
    expect((await svc.createRegistration(asAli, reg([SAT]))).id).toBe(a.id);
    const b = await svc.createRegistration(asAli, reg([SAT, SUN]));
    expect(b).toMatchObject({ dates: [SUN], total: 2500 });
  });

  it("blocks invite-only events for customers and enforces capacity per day", async () => {
    const teamsOnly = { ...DEFAULT_CONFIG.events[1], id: "teams", title: "Teams only", public: false };
    await svc.saveConfig(staff, { ...DEFAULT_CONFIG, events: [...DEFAULT_CONFIG.events, teamsOnly] });
    await rejects(svc.createRegistration(asAli, reg([SAT], "teams")), 403);
    const small = setup();
    const cfg = { ...DEFAULT_CONFIG, events: DEFAULT_CONFIG.events.map((e) => ({ ...e, capacity: 1 })) };
    await small.svc.saveConfig(staff, cfg);
    await small.svc.createRegistration(asAli, reg([SAT]));
    await rejects(small.svc.createRegistration(asSara, reg([SAT])), 409, "full");
    expect((await small.svc.createRegistration(asSara, reg([SUN]))).dates).toEqual([SUN]); // other day has room
  });

  it("a cancelled event (status column) can't be registered for", async () => {
    const rows = store.dump(TABS.events).map((r) => (r.id === GT ? { ...r, status: "cancelled" } : r));
    await store.replaceAll(TABS.events, rows);
    expect((await svc.getConfig()).events.map((e) => e.id)).not.toContain(GT);
    await rejects(svc.createRegistration(asAli, reg([SAT])), 404);
  });

  it("redacts other customers' registrations", async () => {
    await svc.createRegistration(asAli, reg([SAT]));
    expect((await svc.listRegistrations(guest))[0]).toMatchObject({ phone: "", name: "", eventName: GT });
    expect((await svc.listRegistrations(asAli))[0].phone).toBe(ali.phone);
  });
});

describe("imported customers (no phone) match by exact name at sign-up", () => {
  const imported = (firstName: string, lastName: string) => ({
    phone: "", firstName, lastName, passwordHash: "", walkIn: "TRUE", createdAt: "2025-07-01", source: "accounts-import",
  });

  it("claims the single exact match (extra spaces ignored), keeping its history", async () => {
    const t = setup({ customers: [imported("Ahmed", "Raza"), imported("Bilal", "Shah")] });
    await signUp(t, "03004445556", "Ahmed", "Raza  ");
    const rows = t.store.dump(TABS.customers);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ phone: "03004445556", source: "accounts-import", createdAt: "2025-07-01", walkIn: "FALSE" });
  });

  it("different spelling/case or ambiguous names stay separate", async () => {
    const t = setup({ customers: [imported("Ahmed", "Raza"), imported("Ali", "Khan"), imported("Ali", "Khan")] });
    await signUp(t, "03001110001", "Ahmad", "Raza");
    await signUp(t, "03001110002", "ahmed", "raza");
    await signUp(t, "03001110003", "Ali", "Khan");
    const rows = t.store.dump(TABS.customers);
    expect(rows).toHaveLength(6);
    expect(rows.slice(0, 3).every((r) => r.phone === "")).toBe(true);
  });

  it("phone-less rows never match a login", async () => {
    const t = setup({ customers: [imported("Zed", "Q")] });
    await t.svc.requestLoginCode("03007778889", "ip");
    expect(await t.svc.verifyLoginCode("03007778889", codeIn(last(await t.outbox())))).toMatchObject({ needsName: true });
  });
});
