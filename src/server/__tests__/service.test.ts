import { imagesIn } from "@/lib/images";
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

function setup(
  opts: {
    customers?: Record<string, string>[];
    whatsapp?: boolean;
    photos?: { listImages(): Promise<{ id: string; name: string }[]> };
  } = {},
) {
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
    photos: opts.photos,
  });
  const advance = (minutes: number) => (clock.t += minutes * 60_000);
  const outbox = () => readOutbox(kv);
  return { store, svc, kv, advance, outbox };
}

const last = (msgs: OutboxMessage[]) => msgs[msgs.length - 1];
const codeIn = (m: OutboxMessage) => /(\d{6})/.exec(m.text)![1];

/** Sign a new customer up: WhatsApp code to the number, then the form + code. */
async function signUp(
  t: ReturnType<typeof setup>,
  phone: string,
  first: string,
  lastName: string,
  email = "x@example.com",
  password = "secret1",
) {
  await t.svc.requestCode(phone, "signup", "ip");
  const code = codeIn(last(await t.outbox()));
  return t.svc.register({ firstName: first, lastName, phone, email, password, code });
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

  it("customers move their own confirmed booking: same length + session + table count, up to the cutoff", async () => {
    const t = setup();
    const mine = await t.svc.createBooking(staff, booking({ phone: sara.phone, firstName: "Sara", lastName: "Ahmed" })); // Thu 6–7 PM, confirmed
    await t.svc.createBooking(staff, booking({ phone: ali.phone, firstName: "Ali", lastName: "Khan", startMin: 1200, endMin: 1260, tables: [2] })); // Ali: 8–9 PM table 2

    // Not someone else's; not into a taken slot; same number of tables; a real change.
    await rejects(t.svc.changeBooking(asAli, mine.id, { dateISO: "2026-12-03", startMin: 1140, tables: [1] }), 404);
    await rejects(t.svc.changeBooking(asSara, mine.id, { dateISO: "2026-12-03", startMin: 1200, tables: [2] }), 409, "slot-taken");
    await rejects(t.svc.changeBooking(asSara, mine.id, { dateISO: "2026-12-03", startMin: 1200, tables: [1, 2] }), 400);
    await rejects(t.svc.changeBooking(asSara, mine.id, { dateISO: "2026-12-03", startMin: 1080, tables: [1] }), 400);
    await rejects(t.svc.changeBooking(asSara, mine.id, { dateISO: "2026-12-03", startMin: 1470, tables: [1] }), 400); // would end 1:30 AM

    const moved = await t.svc.changeBooking(asSara, mine.id, { dateISO: "2026-12-04", startMin: 1200, tables: [2] });
    expect(moved).toMatchObject({ dateISO: "2026-12-04", startMin: 1200, endMin: 1260, tables: [2], total: mine.total, status: "confirmed" });
    expect(moved.changedFrom).toMatch(/Thu 3 Dec, 6:00 PM – 7:00 PM/);
    const row = t.store.dump(TABS.bookings).find((r) => r.id === mine.id)!;
    expect(row).toMatchObject({ date: "2026-12-04", start: "8:00 PM", end: "9:00 PM", tables: "2" });
    const msg = (await t.outbox()).at(-1)!;
    expect(msg).toMatchObject({ to: sara.phone, kind: "booking_changed" });
    expect(msg.text).toMatch(/Previous: Thu 3 Dec, 6:00 PM – 7:00 PM/);

    // The old slot is free again; inside the 1 h 30 min cutoff it can't be changed.
    await t.svc.createBooking(asAli, booking({ startMin: 1080, endMin: 1140 }));
    t.advance((48 + 6) * 60 + 31); // Fri 4 Dec 6:31 PM — 1 h 29 min before 8 PM
    await rejects(t.svc.changeBooking(asSara, mine.id, { dateISO: "2026-12-04", startMin: 1260, tables: [2] }), 403);
  });

  it("only confirmed bookings can be changed (a hold is just dropped and re-booked)", async () => {
    const held = await svc.createBooking(asSara, booking());
    await rejects(svc.changeBooking(asSara, held.id, { dateISO: "2026-12-03", startMin: 1200, tables: [1] }), 403);
  });

  it("two customers booking the same slot in the same moment: the first row wins, the other is told it's taken", async () => {
    const results = await Promise.allSettled([svc.createBooking(asAli, booking()), svc.createBooking(asSara, booking())]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0].reason as HttpError).code).toBe("slot-taken");
    // The loser's row is released; only the winner holds the table.
    const rows = store.dump(TABS.bookings);
    expect(rows.map((r) => r.status).sort()).toEqual(["expired", "held"]);
    // Different tables at the same time both go through.
    const both = await Promise.allSettled([
      svc.createBooking(asAli, booking({ startMin: 1200, endMin: 1260, tables: [1] })),
      svc.createBooking(asSara, booking({ startMin: 1200, endMin: 1260, tables: [2] })),
    ]);
    expect(both.every((r) => r.status === "fulfilled")).toBe(true);
  });

  it("after midnight it is still last night until closing: 12:30 AM can book 12:30 – 1 AM", async () => {
    const t = setup();
    t.advance(12 * 60 + 30); // Thu 3 Dec, 00:30 in Lahore — Wednesday night's business day
    const late = await t.svc.createBooking(asSara, booking({ dateISO: "2026-12-02", startMin: 1470, endMin: 1500 }));
    expect(late.status).toBe("held");
    // Earlier that night is already over; after 1 AM, last night is closed for booking.
    await rejects(t.svc.createBooking(asSara, booking({ dateISO: "2026-12-02", startMin: 1380, endMin: 1410, tables: [2] })), 400);
    t.advance(60); // 01:30
    await rejects(t.svc.createBooking(asAli, booking({ dateISO: "2026-12-02", startMin: 1470, endMin: 1500, tables: [2] })), 400);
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

  it("customers can cancel online until 1 h 30 min before the start (Settings cancelCutoff)", async () => {
    // NOW = Wed 2 Dec 12:00 PM. A 1:30 PM start today is 90 min away; 1:15 PM is 75 min away.
    const ok = await svc.createBooking(staff, booking({ phone: ali.phone, firstName: "Ali", lastName: "Khan", dateISO: "2026-12-02", startMin: 810, endMin: 870 }));
    const late = await svc.createBooking(staff, booking({ phone: ali.phone, firstName: "Ali", lastName: "Khan", dateISO: "2026-12-02", startMin: 795, endMin: 855, tables: [2] }));
    const e = await svc.updateBooking(asAli, late.id, { status: "cancelled" }).catch((x) => x);
    expect((e as HttpError).status).toBe(403);
    expect((e as HttpError).message).toMatch(/up to 1 hr 30 min before the start/);
    expect(await svc.updateBooking(asAli, ok.id, { status: "cancelled" })).toMatchObject({ status: "cancelled" });
    // Staff can still cancel any time.
    expect(await svc.updateBooking(staff, late.id, { status: "cancelled" })).toMatchObject({ status: "cancelled" });
  });
});

describe("auth: phone + password; WhatsApp code only to sign up / reset", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));

  it("sign-up: code to a new number, then the form + code → account with a hashed password", async () => {
    expect(await t.svc.requestCode("12345", "signup", "ip")).toMatchObject({ ok: false, error: "invalid-phone" });
    expect(await t.svc.requestCode("+92 300 1234567", "signup", "ip")).toMatchObject({ ok: true, phone: "03001234567" });
    const code = codeIn(last(await t.outbox()));
    const res = await t.svc.register({
      firstName: "Ali", lastName: "Khan", phone: "03001234567", email: "Ali@Example.com", password: "secret1", code,
    });
    expect(res).toMatchObject({ ok: true, session: { phone: "03001234567", firstName: "Ali" } });
    const row = t.store.dump(TABS.customers)[0];
    expect(row).toMatchObject({ phone: "03001234567", email: "ali@example.com", walkIn: "FALSE" });
    expect(row.passwordHash).toMatch(/^scrypt\$/);
    expect(row.passwordHash).not.toContain("secret1");
  });

  it("a registered number can't sign up again (no code is even sent)", async () => {
    await signUp(t, "03001234567", "Ali", "Khan");
    expect(await t.svc.phoneRegistered("0300 1234567")).toBe(true);
    const sent = (await t.outbox()).length;
    expect(await t.svc.requestCode("03001234567", "signup", "ip")).toMatchObject({ ok: false, error: "exists" });
    expect((await t.outbox()).length).toBe(sent);
    expect(await t.svc.register({
      firstName: "X", lastName: "Y", phone: "03001234567", email: "x@y.co", password: "secret1", code: "123456",
    })).toMatchObject({ ok: false, error: "exists" });
    expect(t.store.dump(TABS.customers)).toHaveLength(1);
  });

  it("sign-up validates the form, the password length and the code", async () => {
    expect(isValidEmail("ali@example.com")).toBe(true);
    const base = { firstName: "Ali", lastName: "Khan", phone: "03001234567", email: "a@b.co", password: "secret1", code: "000000" };
    await rejects(t.svc.register({ ...base, email: "nope" }), 400);
    await rejects(t.svc.register({ ...base, lastName: "" }), 400);
    await rejects(t.svc.register({ ...base, password: "12345" }), 400);
    expect(await t.svc.register(base)).toMatchObject({ ok: false, error: "expired" }); // no code requested
    await t.svc.requestCode("03001234567", "signup", "ip");
    const code = codeIn(last(await t.outbox()));
    const wrong = code === "000000" ? "111111" : "000000";
    expect(await t.svc.register({ ...base, code: wrong })).toMatchObject({ ok: false, error: "bad-code" });
    expect(await t.svc.register({ ...base, code })).toMatchObject({ ok: true });
  });

  it("login is phone + password only (no WhatsApp message)", async () => {
    await signUp(t, "03001234567", "Ali", "Khan", "a@b.co", "secret1");
    const sent = (await t.outbox()).length;
    expect(await t.svc.login("0300-1234567", "secret1")).toMatchObject({ ok: true, session: { firstName: "Ali" } });
    expect(await t.svc.login("03001234567", "wrong!")).toMatchObject({ ok: false, error: "bad-login" });
    expect(await t.svc.login("03119999999", "secret1")).toMatchObject({ ok: false, error: "bad-login" });
    expect((await t.outbox()).length).toBe(sent);
  });

  it("forgot password: code to a registered number → verify → new password", async () => {
    await signUp(t, "03001234567", "Ali", "Khan", "a@b.co", "secret1");
    expect(await t.svc.requestCode("03119999999", "reset", "ip")).toMatchObject({ ok: false, error: "not-found" });
    expect(await t.svc.requestCode("03001234567", "reset", "ip")).toMatchObject({ ok: true });
    const code = codeIn(last(await t.outbox()));
    // A sign-up code can't be used to reset, and vice versa.
    expect(await t.svc.verifyCode("03001234567", code, "signup")).toMatchObject({ ok: false, error: "expired" });
    expect(await t.svc.verifyCode("03001234567", code, "reset")).toMatchObject({ ok: true });
    expect(await t.svc.verifyCode("03001234567", code, "reset")).toMatchObject({ ok: false, error: "expired" }); // single use
    await rejects(t.svc.resetPassword("03001234567", "123"), 400);
    expect(await t.svc.resetPassword("03001234567", "newpass1")).toMatchObject({ ok: true, session: { firstName: "Ali" } });
    expect((await t.svc.login("03001234567", "secret1")).ok).toBe(false);
    expect((await t.svc.login("03001234567", "newpass1")).ok).toBe(true);
  });

  it("an account made without a password is told to use Forgot password", async () => {
    const t2 = setup({ customers: [{ phone: "03001234567", firstName: "Ali", lastName: "Khan", email: "a@b.co", walkIn: "FALSE" }] });
    expect(await t2.svc.login("03001234567", "anything")).toMatchObject({ ok: false, error: "no-password" });
    expect((await t2.svc.requestCode("03001234567", "reset", "ip")).ok).toBe(true);
  });

  it("a staff walk-in can sign up with their number (upgraded in place)", async () => {
    await t.svc.saveUser(staff, { firstName: "Walk", lastName: "In", phone: "03007776666", password: null });
    expect(await t.svc.phoneRegistered("03007776666")).toBe(false);
    await signUp(t, "03007776666", "Walk", "In", "w@example.com");
    expect(t.store.dump(TABS.customers)).toHaveLength(1);
    expect(t.store.dump(TABS.customers)[0]).toMatchObject({ walkIn: "FALSE", email: "w@example.com" });
  });

  it("wrong codes, attempt limit and expiry", async () => {
    await t.svc.requestCode("03001234567", "signup", "ip");
    const code = codeIn(last(await t.outbox()));
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < CODE_MAX_ATTEMPTS; i++) {
      expect((await t.svc.verifyCode("03001234567", wrong, "signup")).error).toBe("bad-code");
    }
    expect((await t.svc.verifyCode("03001234567", code, "signup")).error).toBe("too-many-attempts");
    await t.svc.requestCode("03001234567", "signup", "ip2");
    const fresh = codeIn(last(await t.outbox()));
    t.advance(11);
    expect((await t.svc.verifyCode("03001234567", fresh, "signup")).error).toBe("expired");
  });

  it("rate-limits sends per number (every code costs money)", async () => {
    for (let i = 0; i < SENDS_PER_PHONE; i++) {
      expect((await t.svc.requestCode("03001234567", "signup", `ip${i}`)).ok).toBe(true);
    }
    expect(await t.svc.requestCode("03001234567", "signup", "ipX")).toMatchObject({ ok: false, error: "rate-limited" });
    t.advance(16);
    expect((await t.svc.requestCode("03001234567", "signup", "ipY")).ok).toBe(true);
  });

  it("dev outbox reveals the code to the UI; without WhatsApp, codes are unavailable", async () => {
    expect((await t.svc.requestCode("03001234567", "signup", "ip")).devCode).toMatch(/^\d{6}$/);
    await rejects(setup({ whatsapp: false }).svc.requestCode("03001234567", "signup", "ip"), 503, "whatsapp-unavailable");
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
    expect(await t.svc.sweep()).toMatchObject({ expired: 0, autoConfirmed: 1 });
    expect(t.store.dump(TABS.bookings)[0]).toMatchObject({ status: "confirmed", decidedBy: "auto" });
    expect(last(await t.outbox())).toMatchObject({ kind: "booking_confirmed" });
    expect(await t.svc.sweep()).toMatchObject({ expired: 0, autoConfirmed: 0 });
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
  /** Customers pay for League / Group Training days with a screenshot. */
  const pay = (caller: Caller, dates: string[], eventName = GT) => svc.createRegistration(caller, reg(dates, eventName), png);

  it("requires login, bills fee × days, stores dates + total, links by event id", async () => {
    await rejects(svc.createRegistration(guest, reg([SAT])), 401);
    const one = await pay(asAli, [SAT]);
    expect(one).toMatchObject({ phone: ali.phone, name: "Ali Khan", eventName: GT, dates: [SAT], total: 2500 });
    const both = await svc.createRegistration(asSara, { ...reg([SUN, SAT]), total: 1 } as never, png);
    expect(both).toMatchObject({ dates: [SAT, SUN], total: 5000 });
    expect(store.dump(TABS.registrations)[1]).toMatchObject({ dates: `${SAT},${SUN}`, total: "5000" });
  });

  it("only accepts real upcoming event days", async () => {
    await rejects(svc.createRegistration(asAli, reg([]), png), 400);
    await rejects(svc.createRegistration(asAli, reg(["2026-12-03"])), 400); // a Thursday
    await rejects(svc.createRegistration(asAli, reg(["2026-11-29"])), 400); // past Sunday
    await rejects(svc.createRegistration(asAli, reg(["2026-12-26"])), 400); // beyond the look-ahead
  });

  it("is idempotent per day and adds only new days", async () => {
    const a = await pay(asAli, [SAT]);
    expect((await pay(asAli, [SAT])).id).toBe(a.id);
    const b = await pay(asAli, [SAT, SUN]);
    expect(b).toMatchObject({ dates: [SUN], total: 2500 });
  });

  it("blocks invite-only events for customers and enforces capacity per day", async () => {
    const teamsOnly = { ...DEFAULT_CONFIG.events[1], id: "teams", title: "Teams only", public: false };
    await svc.saveConfig(staff, { ...DEFAULT_CONFIG, events: [...DEFAULT_CONFIG.events, teamsOnly] });
    await rejects(pay(asAli, [SAT], "teams"), 403);
    const small = setup();
    const cfg = { ...DEFAULT_CONFIG, events: DEFAULT_CONFIG.events.map((e) => ({ ...e, capacity: 1 })) };
    await small.svc.saveConfig(staff, cfg);
    await small.svc.createRegistration(asAli, reg([SAT]), png);
    await rejects(small.svc.createRegistration(asSara, reg([SAT]), png), 409, "full"); // a pending one takes the place
    expect((await small.svc.createRegistration(asSara, reg([SUN]), png)).dates).toEqual([SUN]); // other day has room
  });

  it("a cancelled event (status column) can't be registered for", async () => {
    const rows = store.dump(TABS.events).map((r) => (r.id === GT ? { ...r, status: "cancelled" } : r));
    await store.replaceAll(TABS.events, rows);
    expect((await svc.getConfig()).events.map((e) => e.id)).not.toContain(GT);
    await rejects(pay(asAli, [SAT]), 404);
  });

  it("redacts other customers' registrations", async () => {
    await pay(asAli, [SAT]);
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

  it("phone-less rows never match a login; that number can still sign up", async () => {
    const t = setup({ customers: [imported("Zed", "Q")] });
    expect(await t.svc.login("03007778889", "x")).toMatchObject({ ok: false, error: "bad-login" });
    expect((await t.svc.requestCode("03007778889", "signup", "ip")).ok).toBe(true);
  });
});

describe("League / Group Training: payment → staff approval (no hold)", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));
  const SAT = "2026-12-05"; // Group Training 5–7 PM, Rs 2,500
  const reg = { phone: "", name: "", eventName: "group-training", dates: [SAT] };

  it("a paid registration needs the screenshot, stays pending, and staff get Confirm/Deny", async () => {
    await rejects(t.svc.createRegistration(asAli, reg), 400);
    const r = await t.svc.createRegistration(asAli, reg, png);
    expect(r).toMatchObject({ status: "awaiting", screenshot: "uploaded", total: 2500 });
    const reviews = (await t.outbox()).filter((m) => m.kind === "registration_review");
    expect(reviews.map((m) => m.to)).toEqual(STAFF_PHONES);
    expect(reviews[0].buttons).toEqual([`confirm:${r.id}`, `deny:${r.id}`]);
    // No auto-confirm: still pending a day later.
    t.advance(24 * 60);
    await t.svc.sweep();
    expect((await t.svc.listRegistrations(asAli))[0].status).toBe("awaiting");
  });

  it("Confirm → registered + WhatsApp with the 24-hour note; a second tap does nothing", async () => {
    const r = await t.svc.createRegistration(asAli, reg, png);
    expect(await t.svc.decide(r.id, "confirm", "admin")).toMatchObject({ status: "confirmed", decidedBy: "admin" });
    const msg = last(await t.outbox());
    expect(msg).toMatchObject({ to: ali.phone, kind: "registration_confirmed" });
    expect(msg.text).toMatch(/Group Training/);
    expect(msg.text).toMatch(/^\(group_training_confirmed\)/);
    expect((await t.svc.decide(r.id, "deny", "admin")).status).toBe("confirmed");
  });

  it("Deny → the customer is told and the place frees up", async () => {
    const r = await t.svc.createRegistration(asAli, reg, png);
    expect((await t.svc.decide(r.id, "deny", "admin")).status).toBe("denied");
    expect(last(await t.outbox())).toMatchObject({ to: ali.phone, kind: "registration_denied" });
    // Ali can register for that day again.
    expect((await t.svc.createRegistration(asAli, reg, png)).status).toBe("awaiting");
  });

  it("customers cancel until the day before the event (not on the day), with a WhatsApp notice", async () => {
    const r = await t.svc.createRegistration(asAli, reg, png);
    await t.svc.decide(r.id, "confirm", "admin");
    // Sat 9 AM: the event day itself — too late, even 8 hours before the 5 PM start.
    const late = setup();
    const r2 = await late.svc.createRegistration(asAli, reg, png);
    late.advance(69 * 60);
    const e = await late.svc.updateRegistration(asAli, r2.id, { status: "cancelled" }).catch((x) => x);
    expect((e as HttpError).status).toBe(403);
    expect((e as HttpError).message).toMatch(/until the day before the event/);
    // Fri 11 PM (18 hours before): still the day before → allowed.
    const eve = setup();
    const r3 = await eve.svc.createRegistration(asAli, reg, png);
    eve.advance(59 * 60);
    expect(await eve.svc.updateRegistration(asAli, r3.id, { status: "cancelled" })).toMatchObject({ status: "cancelled" });
    // Wed noon: plenty of time.
    await rejects(t.svc.updateRegistration(asSara, r.id, { status: "cancelled" }), 403);
    expect(await t.svc.updateRegistration(asAli, r.id, { status: "cancelled" })).toMatchObject({ status: "cancelled", cancelledBy: "user" });
    expect(last(await t.outbox())).toMatchObject({ to: ali.phone, kind: "registration_cancelled" });
  });

  it("registers on the event day until it starts", async () => {
    const day = setup();
    day.advance(72 * 60); // Sat noon (5 PM start)
    expect((await day.svc.createRegistration(asAli, reg, png)).status).toBe("awaiting");
    const after = setup();
    after.advance(77 * 60); // Sat 5 PM: started
    await rejects(after.svc.createRegistration(asAli, reg, png), 400);
  });

  it("free days are confirmed straight away (no screenshot)", async () => {
    const free = DEFAULT_CONFIG.events.map((e) => ({ ...e, fee: 0 }));
    await t.svc.saveConfig(staff, { ...DEFAULT_CONFIG, events: free });
    expect((await t.svc.createRegistration(asAli, reg)).status).toBe("confirmed");
  });
});

describe("booking cancellation + WhatsApp", () => {
  it("the confirmation carries the 1 h 30 min policy; cancelling a confirmed booking sends a notice", async () => {
    const t = setup();
    const b = await t.svc.createBooking(asAli, booking());
    await t.svc.submitPayment(asAli, b.id, png);
    await t.svc.decide(b.id, "confirm", "admin");
    expect(last(await t.outbox()).text).toMatch(/at least 1 hour and 30 minutes before/);
    await t.svc.updateBooking(asAli, b.id, { status: "cancelled" });
    const msg = last(await t.outbox());
    expect(msg).toMatchObject({ to: ali.phone, kind: "booking_cancelled" });
    expect(msg.text).toMatch(/bank account details to process the refund/);
  });

  it("dropping an unpaid hold sends nothing", async () => {
    const t = setup();
    const b = await t.svc.createBooking(asAli, booking());
    const before = (await t.outbox()).length;
    await t.svc.updateBooking(asAli, b.id, { status: "cancelled" });
    expect((await t.outbox()).length).toBe(before);
  });

  it("other people see a hold's expiry (for the On hold countdown) but not its phone or amount", async () => {
    const t = setup();
    const b = await t.svc.createBooking(asAli, booking());
    const seen = (await t.svc.listBookings(asSara)).find((x) => x.id === b.id)!;
    expect(seen).toMatchObject({ status: "held", holdExpiresAt: b.holdExpiresAt, phone: "", total: 0 });
  });

  it("a second booking after a confirmed one can be paid (12:30 AM slot past midnight)", async () => {
    const t = setup();
    const first = await t.svc.createBooking(asAli, booking({ startMin: 1380, endMin: 1440 })); // 11 PM – 12 AM
    await t.svc.submitPayment(asAli, first.id, png);
    await t.svc.decide(first.id, "confirm", "admin");
    const second = await t.svc.createBooking(asAli, booking({ startMin: 1470, endMin: 1500 })); // 12:30 – 1 AM
    expect((await t.svc.submitPayment(asAli, second.id, png)).status).toBe("awaiting");
  });
});

describe("profile: own details + change password", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));
  const me = (phone = "03001234567") => ({
    customer: { role: "user" as const, phone, firstName: "Ali", lastName: "Khan" },
    staff: false,
  });

  it("returns only the caller's own profile (null when logged out)", async () => {
    await signUp(t, "03001234567", "Ali", "Khan", "ali@example.com");
    expect(await t.svc.getProfile({ customer: null, staff: false })).toBeNull();
    const p = await t.svc.getProfile(me());
    expect(p).toEqual({ phone: "03001234567", firstName: "Ali", lastName: "Khan", email: "ali@example.com", memberSince: "2026-12-02" });
    expect(p).not.toHaveProperty("passwordHash");
  });

  it("updates name + email (not the phone) and returns the refreshed session", async () => {
    await signUp(t, "03001234567", "Ali", "Khan");
    const res = await t.svc.updateProfile(me(), {
      firstName: " Aly ", lastName: "Khan", email: "NEW@Example.com", phone: "03119999999",
    } as never);
    expect(res).toMatchObject({ ok: true, session: { phone: "03001234567", firstName: "Aly" }, profile: { email: "new@example.com" } });
    const row = t.store.dump(TABS.customers)[0];
    expect(row).toMatchObject({ phone: "03001234567", firstName: "Aly", email: "new@example.com" });
    expect(row.passwordHash).toMatch(/^scrypt\$/); // password untouched
    expect(await t.svc.login("03001234567", "secret1")).toMatchObject({ ok: true, session: { firstName: "Aly" } });
  });

  it("validates the details and needs a login", async () => {
    await signUp(t, "03001234567", "Ali", "Khan");
    await expect(t.svc.updateProfile(me(), { firstName: "", lastName: "Khan", email: "a@b.co" })).rejects.toThrow(/first and last name/);
    await expect(t.svc.updateProfile(me(), { firstName: "Ali", lastName: "Khan", email: "nope" })).rejects.toThrow(/valid email/);
    await expect(
      t.svc.updateProfile({ customer: null, staff: false }, { firstName: "A", lastName: "B", email: "a@b.co" }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("stamps Customers updatedAt / updatedWhat (arena time) on each change", async () => {
    await signUp(t, "03001234567", "Ali", "Khan", "ali@example.com");
    // NOW = 2 Dec 2026, 07:00 UTC = 12:00 PM in Karachi.
    expect(t.store.dump(TABS.customers)[0]).toMatchObject({ updatedAt: "2 Dec 2026, 12:00 PM", updatedWhat: "signed up" });
    t.advance(90);
    await t.svc.updateProfile(me(), { firstName: "Ali", lastName: "Khan", email: "new@example.com" });
    expect(t.store.dump(TABS.customers)[0]).toMatchObject({ updatedAt: "2 Dec 2026, 1:30 PM", updatedWhat: "email" });
    await t.svc.updateProfile(me(), { firstName: "Aly", lastName: "Khan", email: "other@example.com" });
    expect(t.store.dump(TABS.customers)[0]).toMatchObject({ updatedWhat: "name, email" });
    t.advance(60);
    // Saving unchanged details doesn't touch the stamp.
    await t.svc.updateProfile(me(), { firstName: "Aly", lastName: "Khan", email: "other@example.com" });
    expect(t.store.dump(TABS.customers)[0]).toMatchObject({ updatedAt: "2 Dec 2026, 1:30 PM" });
    await t.svc.changePassword(me(), "secret1", "newpass1");
    expect(t.store.dump(TABS.customers)[0]).toMatchObject({ updatedAt: "2 Dec 2026, 2:30 PM", updatedWhat: "password" });
    await t.svc.resetPassword("03001234567", "another1");
    expect(t.store.dump(TABS.customers)[0]).toMatchObject({ updatedWhat: "password reset" });
  });

  it("changes the password only with the right current one", async () => {
    await signUp(t, "03001234567", "Ali", "Khan");
    expect(await t.svc.changePassword(me(), "wrong", "newpass1")).toEqual({ ok: false, error: "bad-password" });
    await expect(t.svc.changePassword(me(), "secret1", "123")).rejects.toThrow(/at least 6/);
    expect(await t.svc.changePassword(me(), "secret1", "newpass1")).toMatchObject({ ok: true });
    expect(await t.svc.login("03001234567", "secret1")).toMatchObject({ ok: false, error: "bad-login" });
    expect(await t.svc.login("03001234567", "newpass1")).toMatchObject({ ok: true });
  });
});

describe("WhatsApp messages: no reference numbers", () => {
  it("customer and staff texts never show the booking / registration id", async () => {
    const t = setup();
    await signUp(t, "03119876543", "Sara", "Ahmed");
    const sara: Session = { role: "user", phone: "03119876543", firstName: "Sara", lastName: "Ahmed" };
    const caller = { customer: sara, staff: false };
    const b = await t.svc.createBooking(caller, booking());
    await t.svc.submitPayment(caller, b.id, png);
    await t.svc.decide(b.id, "confirm", "admin");
    const texts = (await t.outbox()).filter((m) => m.kind !== "login_code").map((m) => m.text);
    expect(texts.length).toBeGreaterThanOrEqual(2);
    for (const x of texts) {
      expect(x).not.toContain(b.id);
      expect(x).not.toMatch(/\bref\b/i);
    }
    expect(texts.at(-1)).toContain("Note: Bookings can only be cancelled at least 1 hour and 30 minutes before the scheduled time.");
  });
});

describe("IP guard: too many requests from one connection → blocked for an hour", () => {
  it("codes: 5 per 15 min per IP, then that IP is blocked (other IPs fine) until the hour passes", async () => {
    const t = setup();
    for (let i = 0; i < 5; i++) {
      expect(await t.svc.requestCode(`0300111000${i}`, "signup", "1.2.3.4")).toMatchObject({ ok: true });
    }
    expect(await t.svc.requestCode("03001110009", "signup", "1.2.3.4")).toMatchObject({ ok: false, error: "rate-limited" });
    expect(await t.svc.requestCode("03001110009", "signup", "5.6.7.8")).toMatchObject({ ok: true });
    t.advance(59);
    expect(await t.svc.requestCode("03001110008", "signup", "1.2.3.4")).toMatchObject({ error: "rate-limited" });
    t.advance(2);
    expect(await t.svc.requestCode("03001110008", "signup", "1.2.3.4")).toMatchObject({ ok: true });
  });

  it("wrong passwords: 10 per 15 min per IP, then even the right password is refused from that IP", async () => {
    const t = setup();
    await signUp(t, "03001234567", "Ali", "Khan");
    for (let i = 0; i < 10; i++) {
      expect(await t.svc.login("03001234567", "nope", "9.9.9.9")).toMatchObject({ error: "bad-login" });
    }
    expect(await t.svc.login("03001234567", "nope", "9.9.9.9")).toMatchObject({ error: "rate-limited" });
    expect(await t.svc.login("03001234567", "secret1", "9.9.9.9")).toMatchObject({ ok: false, error: "rate-limited" });
    expect(await t.svc.login("03001234567", "secret1", "8.8.8.8")).toMatchObject({ ok: true });
    // Correct logins don't count toward the limit.
    for (let i = 0; i < 15; i++) expect(await t.svc.login("03001234567", "secret1", "7.7.7.7")).toMatchObject({ ok: true });
  });

  it("payment uploads: 10 per hour per IP; a blocked IP is blocked for codes too", async () => {
    const t = setup();
    await signUp(t, "03119876543", "Sara", "Ahmed");
    const caller = { customer: { role: "user" as const, phone: "03119876543", firstName: "Sara", lastName: "Ahmed" }, staff: false };
    const ip = "4.4.4.4";
    for (let i = 0; i < 10; i++) {
      // Not-held / unknown ids still count (each attempt costs a check), so use a missing id.
      await t.svc.submitPayment(caller, `nope${i}`, png, ip).catch((e) => expect(e.status).toBe(404));
    }
    await expect(t.svc.submitPayment(caller, "nope", png, ip)).rejects.toMatchObject({ status: 429 });
    await expect(t.svc.submitPayment(caller, "nope", png, ip)).rejects.toThrow(/try again in about 60 minutes/);
    expect(await t.svc.requestCode("03001110001", "signup", ip)).toMatchObject({ error: "rate-limited" });
  });
});

describe("Images tab → config (site photos)", () => {
  it("lists active photos and resolves an event's image by Images id or Drive link", async () => {
    const fid = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456";
    const t = setup();
    await t.store.replaceAll(TABS.images, [
      { id: "League Banner", link: `https://drive.google.com/file/d/${fid}/view?usp=sharing`, group: "Events", title: "League", order: "1" },
      { id: "hidden", link: "2".repeat(30), group: "club", active: "FALSE" },
      { id: "broken", link: "not a link" },
    ]);
    const events = t.store.dump(TABS.events);
    await t.store.replaceAll(TABS.events, events.map((e, i) => ({ ...e, image: i === 0 ? "league-banner" : `https://drive.google.com/open?id=${"3".repeat(30)}` })));
    const cfg = await t.svc.getConfig();
    expect(cfg.images).toEqual([
      { id: "league-banner", fileId: fid, src: `/api/images/${fid}`, group: "events", title: "League", order: 1 },
    ]);
    expect(cfg.events[0].image).toBe(`/api/images/${fid}`);
    expect(cfg.events[1].image).toBe(`/api/images/${"3".repeat(30)}`);
  });
});

describe("photo file names in the sheet", () => {
  it("an event's image can be the photo's file name; Drive is only asked when needed", async () => {
    const fid = "1WjmSnEYT2Sqll6N1aVm5ns4Cfj_glTK5";
    let asked = 0;
    const photos = { listImages: async () => (asked++, [{ id: fid, name: "abc.jpg" }]) };
    const t = setup({ photos });
    const events = t.store.dump(TABS.events);
    await t.store.replaceAll(TABS.events, events.map((e, i) => ({ ...e, image: i === 0 ? "ABC.jpg" : "" })));
    const cfg = await t.svc.getConfig();
    expect(cfg.events[0].image).toBe(`/api/images/${fid}`);
    expect(asked).toBe(1);
    await t.store.replaceAll(TABS.events, events.map((e) => ({ ...e, image: "" })));
    await t.svc.getConfig();
    expect(asked).toBe(1); // nothing looks like a name → no Drive call
  });
});

describe("slideshow (Images group = slideshow, Settings slideshowSeconds)", () => {
  it("lists slideshow photos in order and reads the rotation time (2–60 s, else 5)", async () => {
    const t = setup();
    await t.store.replaceAll(TABS.images, [
      { id: "b", link: "b".repeat(30), group: "Slideshow", order: "2" },
      { id: "a", link: "a".repeat(30), group: "slideshow", order: "1", url: "#book" },
      { id: "c", link: "c".repeat(30), group: "club" },
    ]);
    const settings = t.store.dump(TABS.settings).filter((r) => r.key !== "slideshowSeconds");
    await t.store.replaceAll(TABS.settings, [...settings, { key: "slideshowSeconds", value: "8" }]);
    let cfg = await t.svc.getConfig();
    expect(imagesIn(cfg.images, "slideshow").map((i) => i.id)).toEqual(["a", "b"]);
    expect(imagesIn(cfg.images, "slideshow").map((i) => i.url)).toEqual(["#book", undefined]);
    expect(imagesIn(cfg.images, "club").map((i) => i.id)).toEqual(["c"]); // Smash moments
    expect(cfg.slideshowSeconds).toBe(8);
    await t.store.replaceAll(TABS.settings, [...settings, { key: "slideshowSeconds", value: "1" }]);
    cfg = await t.svc.getConfig();
    expect(cfg.slideshowSeconds).toBe(5);
  });
});

describe("club-wide daily limit on WhatsApp codes (client, 2026-12-25)", () => {
  it("stops sending once the day's limit is used, whatever the network or number", async () => {
    const t = setup();
    const settings = t.store.dump(TABS.settings).filter((r) => r.key !== "dailyCodeLimit");
    await t.store.replaceAll(TABS.settings, [...settings, { key: "dailyCodeLimit", value: "3" }]);
    for (let i = 0; i < 3; i++) {
      expect(await t.svc.requestCode(`0300000000${i}`, "signup", `10.0.0.${i}`)).toMatchObject({ ok: true });
    }
    const sent = (await t.outbox()).length;
    expect(await t.svc.requestCode("03000000009", "signup", "10.0.0.9")).toMatchObject({ ok: false, error: "busy" });
    expect(await t.svc.requestCode("03000000008", "signup", "10.0.0.8")).toMatchObject({ ok: false, error: "busy" });
    expect((await t.outbox()).length).toBe(sent); // nothing more was sent
  });

  it("defaults: 200 codes, 1,000 messages, 3 payment screenshots per customer a day", async () => {
    const cfg = await setup().svc.getConfig();
    expect([cfg.dailyCodeLimit, cfg.dailyMessageLimit, cfg.dailyPaymentsPerCustomer]).toEqual([200, 1000, 3]);
  });

  const setLimits = async (t: ReturnType<typeof setup>, kv: Record<string, string>) => {
    const settings = t.store.dump(TABS.settings).filter((r) => !(r.key in kv));
    await t.store.replaceAll(TABS.settings, [...settings, ...Object.entries(kv).map(([key, value]) => ({ key, value }))]);
  };

  it("a customer can send at most N payment screenshots a day", async () => {
    const t = setup();
    await setLimits(t, { dailyPaymentsPerCustomer: "2" });
    for (const startMin of [1080, 1140]) {
      const b = await t.svc.createBooking(asAli, booking({ startMin, endMin: startMin + 60 }));
      expect(await t.svc.submitPayment(asAli, b.id, png)).toMatchObject({ status: "awaiting" });
    }
    const third = await t.svc.createBooking(asAli, booking({ startMin: 1200, endMin: 1260 }));
    await rejects(t.svc.submitPayment(asAli, third.id, png), 429, "too-many-payments");
    t.advance(24 * 60); // next day → allowed again (the hold lapsed, so book again)
    const next = await t.svc.createBooking(asAli, booking({ dateISO: "2026-12-04" }));
    expect(await t.svc.submitPayment(asAli, next.id, png)).toMatchObject({ status: "awaiting" });
  });

  it("the whole site's daily message budget: refuses new payments and codes once used up", async () => {
    const t = setup();
    // One code (1) + one payment review (1 per staff number).
    await setLimits(t, { dailyMessageLimit: String(1 + STAFF_PHONES.length) });
    expect(await t.svc.requestCode("03000000001", "signup", "10.0.0.1")).toMatchObject({ ok: true });
    const b = await t.svc.createBooking(asAli, booking());
    await t.svc.submitPayment(asAli, b.id, png);
    const sent = (await t.outbox()).length;
    expect(await t.svc.requestCode("03000000002", "signup", "10.0.0.2")).toMatchObject({ ok: false, error: "busy" });
    const b2 = await t.svc.createBooking(asAli, booking({ startMin: 1200, endMin: 1260 }));
    await rejects(t.svc.submitPayment(asAli, b2.id, png), 429, "busy");
    expect((await t.outbox()).length).toBe(sent);
  });
});

describe("profile photos + the Leagues page (client, 2026-12-25)", () => {
  const customers = [
    { phone: "03001234567", firstName: "Ali", lastName: "Khan", passwordHash: "x", email: "ali@x.pk", createdAt: "2026-12-01" },
    { phone: "03119876543", firstName: "Sara", lastName: "Ahmed", passwordHash: "x", email: "sara@x.pk", createdAt: "2026-12-01" },
  ];
  const withLeagues = () => {
    const t = setup({ customers });
    void t.store.replaceAll(TABS.leagues, [
      { id: "rl-nov", name: "Ranking League — November", date: "15 Nov 2026" },
      { id: "rl-dec", name: "Ranking League — December", date: "13 Dec 2026" },
    ]);
    void t.store.replaceAll(TABS.leagueResults, [
      { league: "rl-nov", position: "1", player: "Ali Khan", phone: "0300-1234567", points: "100" },
      { league: "rl-nov", position: "2", player: "Sara Ahmed", phone: "", points: "80" },
      { league: "rl-dec", position: "1", player: "Sara Ahmed", phone: "", points: "100" },
      { league: "rl-dec", position: "2", player: "Ali Khan", phone: "03001234567", points: "80" },
      { league: "rl-dec", position: "3", player: "Guest Player", phone: "", points: "60" },
    ]);
    return t;
  };

  it("a player uploads a photo; it's served, replaces the old one, and can be removed", async () => {
    const t = setup({ customers });
    await rejects(t.svc.setPhoto({ customer: null, staff: false }, png), 401);
    await rejects(t.svc.setPhoto(asAli, { data: png.data, contentType: "application/pdf" }), 400);
    const first = await t.svc.setPhoto(asAli, png);
    expect(first.photo).toMatch(/^\/api\/photos\/\w+/);
    const id = decodeURIComponent(first.photo!.split("/").pop()!);
    expect(await t.svc.getPhoto(id)).toMatchObject({ contentType: "image/png" });
    expect(t.store.dump(TABS.customers)[0]).toMatchObject({ updatedWhat: "photo" });
    const second = await t.svc.setPhoto(asAli, { data: new Uint8Array([1, 2, 3, 4]), contentType: "image/jpeg" });
    expect(second.photo).not.toBe(first.photo);
    expect(await t.svc.getPhoto(id)).toBeNull(); // the old URL stops working
    expect((await t.svc.getProfile(asAli))?.photo).toBe(second.photo);
    const gone = await t.svc.removePhoto(asAli);
    expect(gone.photo).toBeUndefined();
    expect(await t.svc.getPhoto("../../etc")).toBeNull();
  });

  it("the board adds up points, shows photos by phone (or exact account name), and never sends phones", async () => {
    const t = withLeagues();
    await t.svc.setPhoto(asAli, png);
    await t.svc.setPhoto({ customer: { role: "user", phone: "03119876543", firstName: "Sara", lastName: "Ahmed" }, staff: false }, png);
    const board = await t.svc.getLeagueBoard();
    expect(board.ranking.map((p) => [p.rank, p.name, p.points, p.leagues])).toEqual([
      [1, "Ali Khan", 180, 2],
      [1, "Sara Ahmed", 180, 2],
      [3, "Guest Player", 60, 1],
    ]);
    expect(board.ranking[0].photo).toMatch(/^\/api\/photos\//);
    expect(board.ranking[1].photo).toMatch(/^\/api\/photos\//); // no phone in her rows → matched by name
    expect(board.ranking[2].photo).toBeUndefined();
    expect(board.leagues.map((l) => [l.id, l.winner])).toEqual([["rl-dec", "Sara Ahmed"], ["rl-nov", "Ali Khan"]]);
    expect(JSON.stringify(board)).not.toMatch(/0300|1234567|0311/);
  });

  it("no Leagues tabs yet → an empty board (not an error)", async () => {
    const t = setup({ customers });
    expect(await t.svc.getLeagueBoard()).toEqual({ ranking: [], leagues: [] });
  });
});
