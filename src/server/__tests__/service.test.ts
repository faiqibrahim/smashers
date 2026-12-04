import { describe, it, expect, beforeEach } from "vitest";
import { createService, HttpError, isValidEmail, RESET, type Caller } from "@/server/service";
import type { WhatsAppMessage, WhatsAppSender } from "@/server/whatsapp";
import { createMemoryStore, TABS } from "@/server/store";
import { configToTabs } from "@/server/codec";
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
const aliSignup = { ...ali, email: "ali@example.com" };

function fakeWhatsApp(available = true) {
  const sent: WhatsAppMessage[] = [];
  const sender: WhatsAppSender = {
    mode: available ? "outbox" : "off",
    available,
    async send(m) {
      sent.push(m);
    },
  };
  return { sender, sent };
}

function setup(opts: { now?: () => Date; whatsapp?: WhatsAppSender } = {}) {
  const tabs = configToTabs(DEFAULT_CONFIG);
  const store = createMemoryStore({
    [TABS.settings]: tabs.settings,
    [TABS.rates]: tabs.rates,
    [TABS.hours]: tabs.hours,
    [TABS.tables]: tabs.tables,
    [TABS.events]: tabs.events,
    [TABS.maintenance]: tabs.maintenance,
  });
  let n = 0;
  const svc = createService({
    store,
    staffPasscode: "letmein",
    now: opts.now ?? (() => NOW),
    whatsapp: opts.whatsapp,
    makeCode: () => String(482913 + n++),
  });
  return { store, svc };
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

describe("customers & auth", () => {
  let svc: ReturnType<typeof setup>["svc"];
  let store: ReturnType<typeof setup>["store"];
  beforeEach(() => ({ svc, store } = setup()));

  it("register stores a hash (never the password) plus the email, and logs in", async () => {
    const res = await svc.register({ ...aliSignup, email: " Ali@Example.com ", password: "s3cret" });
    expect(res).toMatchObject({ ok: true, session: { phone: ali.phone } });
    const row = store.dump(TABS.customers)[0];
    expect(row.passwordHash).toMatch(/^scrypt\$/);
    expect(row.email).toBe("ali@example.com");
    expect(JSON.stringify(row)).not.toContain("s3cret");
    expect((await svc.login("3001234567", "s3cret")).ok).toBe(true); // leading 0 dropped by Sheets
    expect(await svc.login(ali.phone, "wrong")).toMatchObject({ ok: false, error: "bad-password" });
    expect(await svc.login("03000000000", "x")).toMatchObject({ ok: false, error: "not-found" });
    expect((await svc.register({ ...aliSignup, password: "again" })).error).toBe("exists");
  });

  it("sign-up requires a valid email; older accounts without one still log in", async () => {
    await rejects(svc.register({ ...ali, email: "", password: "pw" }), 400);
    await rejects(svc.register({ ...ali, email: "not-an-email", password: "pw" }), 400);
    expect(isValidEmail("a@b.pk")).toBe(true);
    expect(isValidEmail("a@b")).toBe(false);
    // A legacy row (no email column at all) logs in fine.
    const { svc: s2, store: st2 } = setup();
    await s2.register({ ...aliSignup, password: "pw" });
    const legacy = { ...st2.dump(TABS.customers)[0] };
    delete (legacy as Record<string, string>).email;
    await st2.replaceAll(TABS.customers, [legacy]);
    expect((await s2.login(ali.phone, "pw")).ok).toBe(true);
  });

  it("a staff-created walk-in can later register in place", async () => {
    await svc.saveUser(staff, { ...ali, password: null });
    expect((await svc.login(ali.phone, "")).ok).toBe(false);
    expect((await svc.register({ ...aliSignup, password: "pw" })).ok).toBe(true);
    expect(store.dump(TABS.customers)).toHaveLength(1);
  });

  it("user listing is staff-only and never includes credentials", async () => {
    await svc.register({ ...aliSignup, password: "pw" });
    await rejects(svc.listUsers(asAli), 403);
    const users = await svc.listUsers(staff);
    expect(users).toEqual([
      { firstName: "Ali", lastName: "Khan", phone: ali.phone, password: null, walkIn: false },
    ]);
  });

  it("staff passcode comes from env only", () => {
    expect(svc.verifyStaffPass("letmein")).toBe(true);
    expect(svc.verifyStaffPass("smash123")).toBe(false);
    const noPass = createService({ store: createMemoryStore(), now: () => NOW });
    expect(noPass.verifyStaffPass("")).toBe(false);
  });

  it("config is staff-writable only and hides the passcode", async () => {
    expect((await svc.getConfig()).staffPass).toBe("");
    await rejects(svc.saveConfig(asAli, DEFAULT_CONFIG), 403);
    const tableList = [...DEFAULT_CONFIG.tableList, { number: 3, name: "Practice", size: "" }];
    const saved = await svc.saveConfig(staff, { ...DEFAULT_CONFIG, tableList });
    expect(saved.tables).toBe(3);
    expect(saved.tableList[2].name).toBe("Practice");
  });
});

describe("forgot password (WhatsApp code)", () => {
  async function withAccount(opts: { whatsapp?: WhatsAppSender; now?: () => Date } = {}) {
    const wa = fakeWhatsApp();
    const t = setup({ whatsapp: opts.whatsapp ?? wa.sender, now: opts.now });
    await t.svc.register({ ...aliSignup, password: "old" });
    return { ...t, sent: wa.sent };
  }

  it("sends a 6-digit code (hash stored only) and resets the password", async () => {
    const { svc, store, sent } = await withAccount();
    const res = await svc.requestPasswordReset("+92 300 1234567");
    expect(res.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: ali.phone, template: { name: "password_reset", params: ["482913"] } });
    expect(sent[0].text).toContain("482913");
    const row = store.dump(TABS.customers)[0];
    expect(row.resetHash).toMatch(/^scrypt\$/);
    expect(JSON.stringify(row)).not.toContain("482913");
    expect(await svc.resetPassword(ali.phone, "000000", "new")).toMatchObject({ ok: false, error: "bad-code" });
    const ok = await svc.resetPassword(ali.phone, "482913", "new");
    expect(ok).toMatchObject({ ok: true, session: { phone: ali.phone } });
    expect((await svc.login(ali.phone, "new")).ok).toBe(true);
    expect((await svc.login(ali.phone, "old")).ok).toBe(false);
    // The code is single-use.
    expect((await svc.resetPassword(ali.phone, "482913", "again")).ok).toBe(false);
  });

  it("answers the same for unknown phones (no account enumeration) and sends nothing", async () => {
    const { svc, sent } = await withAccount();
    const known = await svc.requestPasswordReset(ali.phone);
    const unknown = await svc.requestPasswordReset("03110000000");
    expect(unknown).toEqual(known);
    expect(sent).toHaveLength(1);
    expect((await svc.resetPassword("03110000000", "482913", "x")).error).toBe("bad-code");
  });

  it("codes expire after 10 minutes", async () => {
    let t = NOW.getTime();
    const { svc } = await withAccount({ now: () => new Date(t) });
    await svc.requestPasswordReset(ali.phone);
    t += RESET.codeTtlMs + 1;
    expect((await svc.resetPassword(ali.phone, "482913", "new")).ok).toBe(false);
  });

  it("locks the code after 5 wrong attempts", async () => {
    const { svc } = await withAccount();
    await svc.requestPasswordReset(ali.phone);
    for (let i = 0; i < RESET.maxAttempts; i++) {
      expect((await svc.resetPassword(ali.phone, "999999", "new")).ok).toBe(false);
    }
    expect((await svc.resetPassword(ali.phone, "482913", "new")).ok).toBe(false);
  });

  it("rate-limits: 1 code per minute, 5 per hour (known and unknown phones alike)", async () => {
    let t = NOW.getTime();
    const { svc, sent } = await withAccount({ now: () => new Date(t) });
    await svc.requestPasswordReset(ali.phone);
    await rejects(svc.requestPasswordReset(ali.phone), 429, "rate-limited");
    for (let i = 0; i < 4; i++) {
      t += RESET.minGapMs + 1000;
      await svc.requestPasswordReset(ali.phone);
    }
    expect(sent).toHaveLength(5);
    t += RESET.minGapMs + 1000;
    await rejects(svc.requestPasswordReset(ali.phone), 429);
    t += 3_600_000;
    await svc.requestPasswordReset(ali.phone);
    // Unknown phones are limited the same way.
    await svc.requestPasswordReset("03110000000");
    await rejects(svc.requestPasswordReset("03110000000"), 429);
  });

  it("without WhatsApp configured, explains how to get help", async () => {
    const { svc } = await withAccount({ whatsapp: fakeWhatsApp(false).sender });
    const e = await svc.requestPasswordReset(ali.phone).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(HttpError);
    expect((e as HttpError).status).toBe(503);
    expect((e as HttpError).message).toContain("+92 370 7350426");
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

describe("imported customers (no phone) match by exact name", () => {
  const imported = (firstName: string, lastName: string) => ({
    phone: "", firstName, lastName, passwordHash: "", walkIn: "TRUE", createdAt: "2025-07-01", source: "accounts-import",
  });
  function withImports(...rows: ReturnType<typeof imported>[]) {
    const tabs = configToTabs(DEFAULT_CONFIG);
    const store = createMemoryStore({
      [TABS.settings]: tabs.settings, [TABS.rates]: tabs.rates, [TABS.events]: tabs.events,
      [TABS.maintenance]: tabs.maintenance, [TABS.customers]: rows,
    });
    return { store, svc: createService({ store, now: () => NOW }) };
  }
  const signup = (firstName: string, lastName: string, phone: string) => ({
    firstName, lastName, phone, email: "x@example.com", password: "pw",
  });

  it("sign-up with the exact name claims the imported row (upgraded in place)", async () => {
    const { store, svc } = withImports(imported("Sara", "Malik"), imported("Bilal", "Shah"));
    expect((await svc.register(signup("Sara", "Malik  ", "03007778889"))).ok).toBe(true);
    const rows = store.dump(TABS.customers);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ phone: "03007778889", firstName: "Sara", source: "accounts-import" });
    expect(rows[0].passwordHash).toMatch(/^scrypt\$/);
    expect(await svc.phoneRegistered("03007778889")).toBe(true);
  });

  it("different spelling or case stays separate", async () => {
    const { store, svc } = withImports(imported("Ahmed", "Raza"));
    await svc.register(signup("Ahmad", "Raza", "03001110001"));
    await svc.register(signup("ahmed", "raza", "03001110002"));
    const rows = store.dump(TABS.customers);
    expect(rows).toHaveLength(3);
    expect(rows[0].phone).toBe(""); // original import untouched
  });

  it("ambiguous names (two imported customers) never match", async () => {
    const { store, svc } = withImports(imported("Ali", "Khan"), imported("Ali", "Khan"));
    await svc.register(signup("Ali", "Khan", "03001110003"));
    const rows = store.dump(TABS.customers);
    expect(rows).toHaveLength(3);
    expect(rows.slice(0, 2).every((r) => r.phone === "")).toBe(true);
  });

  it("phone lookups never match phone-less rows", async () => {
    const { svc } = withImports(imported("Zed", "Q"));
    expect(await svc.phoneRegistered("")).toBe(false);
    expect((await svc.login("", "")).error).toBe("not-found");
  });
});
