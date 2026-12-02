import { describe, it, expect, beforeEach } from "vitest";
import { createService, HttpError, type Caller } from "@/server/service";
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

function setup() {
  const tabs = configToTabs(DEFAULT_CONFIG);
  const store = createMemoryStore({
    [TABS.settings]: tabs.settings,
    [TABS.rates]: tabs.rates,
    [TABS.hours]: tabs.hours,
    [TABS.tables]: tabs.tables,
    [TABS.events]: tabs.events,
    [TABS.maintenance]: tabs.maintenance,
  });
  const svc = createService({ store, staffPasscode: "letmein", now: () => NOW });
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

  it("guest booking: server computes the price and stores a row", async () => {
    const b = await svc.createBooking(guest, booking());
    expect(b.total).toBe(1000);
    expect(b.session).toBe("singles");
    expect(b.createdAt).toBe("2026-12-02");
    expect(store.dump(TABS.bookings)).toHaveLength(1);
    expect(store.dump(TABS.bookings)[0]).toMatchObject({
      start: "6:00 PM", end: "7:00 PM", tables: "1", session: "singles",
    });
  });

  it("prices by session type and table count, ignoring the client's total", async () => {
    const b = await svc.createBooking(guest, booking({ session: "doubles", tables: [1, 2], endMin: 1110 }));
    expect(b.total).toBe(1400); // 2 tables × Rs 700 (30 min of Doubles)
  });

  it("falls back to the first session type for an unknown one", async () => {
    const b = await svc.createBooking(guest, booking({ session: "vip" }));
    expect(b).toMatchObject({ session: "singles", total: 1000 });
  });

  it("enforces daily hours: from 3 PM, ending 30 min before closing", async () => {
    await rejects(svc.createBooking(guest, booking({ startMin: 840, endMin: 900 })), 400); // 2–3 PM
    await rejects(svc.createBooking(guest, booking({ startMin: 1440, endMin: 1500 })), 400); // Thu → ends 1 AM
    const thuLast = await svc.createBooking(guest, booking({ startMin: 1410, endMin: 1470 })); // till 12:30 AM
    expect(thuLast.endMin).toBe(1470);
    // Friday (2026-12-04) runs until 3:30 AM.
    const friLate = await svc.createBooking(guest, booking({ dateISO: "2026-12-04", startMin: 1590, endMin: 1650 }));
    expect(store.dump(TABS.bookings).at(-1)).toMatchObject({ start: "2:30 AM", end: "3:30 AM" });
    expect(friLate.endMin).toBe(1650);
    await rejects(svc.createBooking(guest, booking({ dateISO: "2026-12-04", startMin: 1620, endMin: 1680 })), 400);
  });

  it("rejects a double booking of the same table/slot with 409", async () => {
    await svc.createBooking(guest, booking());
    await rejects(svc.createBooking(guest, booking({ phone: "03220000000", startMin: 1110, endMin: 1170 })), 409, "slot-taken");
    // a different table is fine
    await svc.createBooking(guest, booking({ phone: "03220000000", tables: [2] }));
  });

  it("rejects slots held by an event", async () => {
    // Group Training holds both tables 5–7 PM on Saturdays and Sundays.
    await rejects(svc.createBooking(guest, booking({ dateISO: "2026-12-05", startMin: 1020, endMin: 1080 })), 409);
  });

  it("validates tables, times and dates", async () => {
    await rejects(svc.createBooking(guest, booking({ tables: [99] })), 400);
    await rejects(svc.createBooking(guest, booking({ startMin: 1095, endMin: 1155 })), 400); // not on a 30-min step
    await rejects(svc.createBooking(guest, booking({ startMin: 600, endMin: 660 })), 400); // before opening
    await rejects(svc.createBooking(guest, booking({ dateISO: "2026-12-01" })), 400); // past
  });

  it("customers always book as themselves", async () => {
    const b = await svc.createBooking(asAli, booking({ phone: "03119999999", firstName: "Mallory" }));
    expect(b).toMatchObject({ phone: ali.phone, firstName: "Ali" });
  });

  it("guests can't use a phone that has an account", async () => {
    await svc.register({ ...ali, password: "pw" });
    await rejects(svc.createBooking(guest, booking({ phone: "+92 300 1234567" })), 409, "account-exists");
  });

  it("staff can set a discounted total and a source", async () => {
    const b = await svc.createBooking(staff, booking({ total: 500, source: "walk-in" }));
    expect(b).toMatchObject({ total: 500, baseTotal: 1000, source: "walk-in" });
  });

  it("redacts other people's bookings for guests and customers, not staff", async () => {
    await svc.createBooking(guest, booking());
    await svc.createBooking(asAli, booking({ tables: [2] }));
    const seenByAli = await svc.listBookings(asAli);
    expect(seenByAli.find((b) => b.tables[0] === 1)).toMatchObject({ phone: "", firstName: "", total: 0 });
    expect(seenByAli.find((b) => b.tables[0] === 2)).toMatchObject({ phone: ali.phone, total: 1000 });
    expect((await svc.listBookings(guest)).every((b) => b.phone === "")).toBe(true);
    expect((await svc.listBookings(staff)).map((b) => b.firstName).sort()).toEqual(["Ali", "Sara"]);
  });

  it("customers can cancel only their own bookings; staff can patch any", async () => {
    const mine = await svc.createBooking(asAli, booking());
    const theirs = await svc.createBooking(guest, booking({ tables: [2] }));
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
});

describe("customers & auth", () => {
  let svc: ReturnType<typeof setup>["svc"];
  let store: ReturnType<typeof setup>["store"];
  beforeEach(() => ({ svc, store } = setup()));

  it("register stores a hash (never the password) and logs in", async () => {
    const res = await svc.register({ ...ali, password: "s3cret" });
    expect(res).toMatchObject({ ok: true, session: { phone: ali.phone } });
    const row = store.dump(TABS.customers)[0];
    expect(row.passwordHash).toMatch(/^scrypt\$/);
    expect(JSON.stringify(row)).not.toContain("s3cret");
    expect((await svc.login("3001234567", "s3cret")).ok).toBe(true); // leading 0 dropped by Sheets
    expect(await svc.login(ali.phone, "wrong")).toMatchObject({ ok: false, error: "bad-password" });
    expect(await svc.login("03000000000", "x")).toMatchObject({ ok: false, error: "not-found" });
    expect((await svc.register({ ...ali, password: "again" })).error).toBe("exists");
  });

  it("a staff-created walk-in can later register in place", async () => {
    await svc.saveUser(staff, { ...ali, password: null });
    expect((await svc.login(ali.phone, "")).ok).toBe(false);
    expect((await svc.register({ ...ali, password: "pw" })).ok).toBe(true);
    expect(store.dump(TABS.customers)).toHaveLength(1);
  });

  it("user listing is staff-only and never includes credentials", async () => {
    await svc.register({ ...ali, password: "pw" });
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

describe("registrations", () => {
  let svc: ReturnType<typeof setup>["svc"];
  beforeEach(() => ({ svc } = setup()));
  const e1 = DEFAULT_CONFIG.events[0].id; // public, uncapped
  const teamsOnlyEvent = { ...DEFAULT_CONFIG.events[0], id: "teams", title: "Teams only", public: false };

  it("requires login, is idempotent, and links by event id", async () => {
    await rejects(svc.createRegistration(guest, { phone: "", name: "", eventName: e1 }), 401);
    const a = await svc.createRegistration(asAli, { phone: "x", name: "x", eventName: e1 });
    const b = await svc.createRegistration(asAli, { phone: "x", name: "x", eventName: e1 });
    expect(b.id).toBe(a.id);
    expect(a).toMatchObject({ phone: ali.phone, name: "Ali Khan", eventName: e1 });
  });

  it("blocks invite-only events for customers and enforces capacity", async () => {
    await svc.saveConfig(staff, { ...DEFAULT_CONFIG, events: [...DEFAULT_CONFIG.events, teamsOnlyEvent] });
    await rejects(svc.createRegistration(asAli, { phone: "", name: "", eventName: "teams" }), 403);
    const small = setup();
    const cfg = { ...DEFAULT_CONFIG, events: DEFAULT_CONFIG.events.map((e) => ({ ...e, capacity: 1 })) };
    await small.svc.saveConfig(staff, cfg);
    await small.svc.createRegistration(asAli, { phone: "", name: "", eventName: e1 });
    const bob: Caller = { customer: { ...ali, phone: "03330000000" }, staff: false };
    await rejects(small.svc.createRegistration(bob, { phone: "", name: "", eventName: e1 }), 409, "full");
  });

  it("redacts other customers' registrations", async () => {
    await svc.createRegistration(asAli, { phone: "", name: "", eventName: e1 });
    expect((await svc.listRegistrations(guest))[0]).toMatchObject({ phone: "", name: "", eventName: e1 });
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

  it("a guest booking with the exact name attaches the phone; sign-up then upgrades the same row", async () => {
    const { store, svc } = withImports(imported("Ahmed", "Raza"), imported("Bilal", "Shah"));
    await svc.createBooking(guest, booking({ firstName: "Ahmed", lastName: "Raza  ", phone: "03004445556" }));
    expect(store.dump(TABS.customers)[0]).toMatchObject({ phone: "03004445556", source: "accounts-import" });
    // Linked but no password yet → still "no account": they can keep booking as a guest.
    expect(await svc.phoneRegistered("03004445556")).toBe(false);
    await svc.createBooking(guest, booking({ firstName: "Ahmed", lastName: "Raza", phone: "03004445556", tables: [2] }));
    expect((await svc.register({ firstName: "Ahmed", lastName: "Raza", phone: "03004445556", password: "pw" })).ok).toBe(true);
    expect(store.dump(TABS.customers)).toHaveLength(2); // upgraded in place, no duplicate
    expect(store.dump(TABS.customers)[0].passwordHash).toMatch(/^scrypt\$/);
    expect(await svc.phoneRegistered("03004445556")).toBe(true);
  });

  it("sign-up with the exact name claims the imported row", async () => {
    const { store, svc } = withImports(imported("Sara", "Malik"));
    await svc.register({ firstName: "Sara", lastName: "Malik", phone: "03007778889", password: "pw" });
    expect(store.dump(TABS.customers)).toEqual([
      expect.objectContaining({ phone: "03007778889", firstName: "Sara", source: "accounts-import" }),
    ]);
  });

  it("different spelling or case stays separate", async () => {
    const { store, svc } = withImports(imported("Ahmed", "Raza"));
    await svc.register({ firstName: "Ahmad", lastName: "Raza", phone: "03001110001", password: "pw" });
    await svc.register({ firstName: "ahmed", lastName: "raza", phone: "03001110002", password: "pw" });
    const rows = store.dump(TABS.customers);
    expect(rows).toHaveLength(3);
    expect(rows[0].phone).toBe(""); // original import untouched
  });

  it("ambiguous names (two imported customers) never match", async () => {
    const { store, svc } = withImports(imported("Ali", "Khan"), imported("Ali", "Khan"));
    await svc.register({ firstName: "Ali", lastName: "Khan", phone: "03001110003", password: "pw" });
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
