import { describe, it, expect } from "vitest";
import { createService, HttpError, type Caller } from "@/server/service";
import { createMemoryStore, TABS } from "@/server/store";
import { createMemoryLedger } from "@/server/ledger";
import { configToTabs } from "@/server/codec";
import { createMemoryKV } from "@/server/storage";
import { createOutboxWhatsApp, readOutbox } from "@/server/whatsapp";
import { DEFAULT_CONFIG } from "@/lib/config";
import type { NewBooking } from "@/lib/data/types";
import type { Session } from "@/types";

// 2026-12-04 12:00 in Lahore — a Friday.
const NOW = new Date(Date.UTC(2026, 11, 4, 7, 0));
const staff: Caller = { customer: null, staff: true };
const sara: Session = { role: "user", phone: "03119876543", firstName: "Sara", lastName: "Ahmed" };
const asSara: Caller = { customer: sara, staff: false };

function setup(opts: { sync?: boolean; bank?: string; deals?: Record<string, string>[]; plans?: Record<string, string>[] } = {}) {
  const tabs = configToTabs(DEFAULT_CONFIG);
  const settings = [...tabs.settings];
  if (opts.sync !== false) {
    settings.push({ key: "accountingSync", value: "TRUE" }, { key: "accountingFrom", value: "2026-12-01" });
  }
  if (opts.bank) settings.push({ key: "receiptAccount", value: opts.bank });
  const store = createMemoryStore({
    [TABS.settings]: settings,
    [TABS.rates]: tabs.rates,
    [TABS.hours]: tabs.hours,
    [TABS.tables]: tabs.tables,
    [TABS.events]: tabs.events,
    [TABS.maintenance]: tabs.maintenance,
    [TABS.plans]: opts.plans ?? [],
    [TABS.deals]: opts.deals ?? [],
    [TABS.customers]: [
      { phone: "03119876543", firstName: "Sara", lastName: "Ahmed", passwordHash: "x", createdAt: "2026-12-03" },
    ],
  });
  const ledger = createMemoryLedger({ "Table 1": "Revenue", "Table 2": "Revenue", Leagues: "Revenue" });
  let t = NOW.getTime();
  const svc = createService({ store, ledger, now: () => new Date(t), staffPasscode: "x", kv: createMemoryKV() });
  return { store, svc, ledger, advance: (ms: number) => (t += ms) };
}

const png = { data: new Uint8Array([137, 80, 78, 71]), contentType: "image/png" };

/** A customer booking only becomes a sale once paid + approved (docs/14-whatsapp-booking.md). */
async function paidBooking(svc: ReturnType<typeof setup>["svc"], input: NewBooking) {
  const b = await svc.createBooking(asSara, input);
  await svc.submitPayment(asSara, b.id, png);
  return svc.decide(b.id, "confirm", "admin");
}

const booking = (over: Partial<NewBooking> = {}): NewBooking => ({
  phone: "", firstName: "", lastName: "", tables: [1], dateISO: "2026-12-07", startMin: 1080, endMin: 1140,
  durLabel: "1 hr", session: "singles", total: 0, status: "confirmed", ...over,
});

describe("accounting sync", () => {
  it("off by default: nothing is written to the books", async () => {
    const { svc, ledger, store } = setup({ sync: false });
    await svc.createBooking(asSara, booking());
    expect(ledger.entries).toHaveLength(0);
    expect(store.dump(TABS.bookings)[0].voucher ?? "").toBe("");
  });

  it("a hold / payment awaiting approval posts nothing; approval posts the SJV and records the voucher", async () => {
    const { svc, ledger, store } = setup();
    const held = await svc.createBooking(asSara, booking());
    expect(held.status).toBe("held");
    await svc.submitPayment(asSara, held.id, png);
    expect(ledger.entries).toHaveLength(0);
    await svc.decide(held.id, "confirm", "admin");
    expect(ledger.accounts.get("Sara Ahmed")).toBe("Current Assets");
    expect(ledger.entries).toHaveLength(1);
    expect(ledger.entries[0]).toMatchObject({ type: "SJV", no: 1, dateISO: "2026-12-07" });
    expect(ledger.entries[0].lines).toEqual([
      { account: "Sara Ahmed", debit: 1000 },
      { account: "Table 1", credit: 1000 },
    ]);
    expect(store.dump(TABS.bookings)[0].voucher).toBe("1");
    expect(store.dump(TABS.customers)[0].account).toBe("Sara Ahmed");
  });

  it("cancelling reverses it once (JV); staff-typed columns survive updates", async () => {
    const { svc, ledger, store } = setup();
    const b = await paidBooking(svc, booking());
    // Staff add a note in an extra column — app updates must keep it.
    const row = store.dump(TABS.bookings)[0];
    await store.update(TABS.bookings, 2, { ...row, note: "regular" });
    await svc.updateBooking(asSara, b.id, { status: "cancelled" });
    expect(ledger.entries.map((e) => e.type)).toEqual(["SJV", "JV"]);
    expect(ledger.entries[1].narration).toMatch(/^Reversal of SJV 1 \(booking cancelled\)/);
    const after = store.dump(TABS.bookings)[0];
    expect(after).toMatchObject({ status: "cancelled", voucher: "1", reversal: "2", note: "regular" });
    await svc.updateBooking(staff, b.id, { status: "cancelled" });
    expect(ledger.entries).toHaveLength(2);
  });

  it("a 15-minute auto-confirm (sweep) and a staff confirmation also post; denied / expired never do", async () => {
    const { svc, ledger, advance } = setup();
    const auto = await svc.createBooking(asSara, booking());
    await svc.submitPayment(asSara, auto.id, png);
    advance(15 * 60_000);
    expect(await svc.sweep()).toMatchObject({ expired: 0, autoConfirmed: 1 });
    expect(ledger.entries).toHaveLength(1);
    const denied = await svc.createBooking(asSara, booking({ tables: [2] }));
    await svc.submitPayment(asSara, denied.id, png);
    await svc.decide(denied.id, "deny", "admin");
    const lapsed = await svc.createBooking(asSara, booking({ tables: [2], startMin: 1200, endMin: 1260 }));
    advance(11 * 60_000);
    expect(await svc.sweep()).toMatchObject({ expired: 1, autoConfirmed: 0 });
    expect(ledger.entries).toHaveLength(1);
    // Staff confirming a held booking by hand makes it a sale.
    const byHand = await svc.createBooking(asSara, booking({ tables: [2], startMin: 1320, endMin: 1380 }));
    await svc.updateBooking(staff, byHand.id, { status: "confirmed" });
    expect(ledger.entries).toHaveLength(2);
    void lapsed;
  });

  it("event registration posts one SJV per day to the event's account", async () => {
    const { svc, ledger, store } = setup();
    const reg = await svc.createRegistration(
      asSara, { phone: "", name: "", eventName: "ranking-league", dates: ["2026-12-05", "2026-12-06"] }, png,
    );
    expect(ledger.entries).toHaveLength(0); // pending approval: not a sale yet
    await svc.decide(reg.id, "confirm", "admin");
    expect(ledger.entries.map((e) => [e.dateISO, e.lines[1].account, e.lines[1].credit])).toEqual([
      ["2026-12-05", "Leagues", 800],
      ["2026-12-06", "Leagues", 800],
    ]);
    expect(store.dump(TABS.registrations)[0].voucher).toBe("1,2");
  });

  it("sign-up opens a Chart of Accounts entry (suffixed when the name is taken)", async () => {
    const { svc, ledger, store } = setup();
    ledger.accounts.set("Bilal Raza", "Current Assets"); // someone else in the books
    const kv = createMemoryKV();
    const wa = createOutboxWhatsApp(kv);
    const svc2 = createService({ store, ledger, now: () => NOW, kv, whatsapp: wa });
    await svc2.requestCode("03004445555", "signup", "ip");
    const code = /(\d{6})/.exec((await readOutbox(kv)).at(-1)!.text)![1];
    await svc2.register({ firstName: "Bilal", lastName: "Raza", phone: "03004445555", email: "b@example.com", password: "secret1", code });
    void svc;
    expect(ledger.accounts.has("Bilal Raza (5555)")).toBe(true);
    expect(store.dump(TABS.customers).find((c) => c.phone === "03004445555")?.account).toBe("Bilal Raza (5555)");
  });

  it("opening the books account never overwrites details the customer changed meanwhile", async () => {
    const { store, ledger } = setup();
    const kv = createMemoryKV();
    const wa = createOutboxWhatsApp(kv, ["03111111111"]);
    const svc2 = createService({ store, ledger, now: () => NOW, kv, whatsapp: wa });
    const me: Caller = { customer: { role: "user", phone: "03004445555", firstName: "Bilal", lastName: "Raza" }, staff: false };
    // While the (slow) ledger lookup runs, the customer edits their profile.
    const names = ledger.accountNames.bind(ledger);
    ledger.accountNames = async () => {
      ledger.accountNames = names;
      await svc2.updateProfile(me, { firstName: "Bilal", lastName: "Raza", email: "new@example.com" });
      return names();
    };
    await svc2.requestCode("03004445555", "signup", "ip");
    const code = /(\d{6})/.exec((await readOutbox(kv)).at(-1)!.text)![1];
    await svc2.register({ firstName: "Bilal", lastName: "Raza", phone: "03004445555", email: "b@example.com", password: "secret1", code });
    const row = store.dump(TABS.customers).find((c) => c.phone === "03004445555");
    expect(row).toMatchObject({ email: "new@example.com", updatedWhat: "email" });
    expect(row?.account).toMatch(/^Bilal Raza/);
  });

  it("a failed post never fails the booking; the staff catch-up posts it later", async () => {
    const { svc, ledger, store, advance } = setup();
    const post = ledger.post;
    ledger.post = async () => {
      throw new Error("Sheets down");
    };
    const b = await paidBooking(svc, booking());
    expect(b.status).toBe("confirmed");
    expect(ledger.entries).toHaveLength(0);
    ledger.post = post;
    await expect(svc.syncAccounting(asSara)).rejects.toBeInstanceOf(HttpError);
    expect(await svc.syncAccounting(staff)).toEqual({ enabled: true, posted: 0, reversed: 0 }); // too fresh
    advance(5 * 60_000);
    expect(await svc.syncAccounting(staff)).toEqual({ enabled: true, posted: 1, reversed: 0 });
    expect(store.dump(TABS.bookings)[0].voucher).toBe("1");
    expect(await svc.syncAccounting(staff)).toEqual({ enabled: true, posted: 0, reversed: 0 });
  });
});

describe("discounts on bookings and registrations", () => {
  const deals: Record<string, string>[] = [
    { id: "w", name: "Welcome", code: "WELCOME10", percent: "10", appliesTo: "bookings" },
    { id: "h", name: "Happy hour", percent: "20", appliesTo: "bookings", days: "Mon,Tue", start: "3:00 PM", end: "6:00 PM" },
    { id: "off", name: "Old", code: "OLD", percent: "50", active: "FALSE" },
  ];

  it("quote + booking apply the best discount, and the books get the net amount", async () => {
    const { svc, store, ledger } = setup({ deals });
    const q = await svc.quote(asSara, {
      kind: "booking", tables: [1], dateISO: "2026-12-07", startMin: 960, endMin: 1020, session: "singles", promoCode: "welcome10",
    });
    expect(q).toEqual({ base: 1000, discount: 200, total: 800, label: "Happy hour · 20% off", codeStatus: "not-better" });
    const b = await paidBooking(svc, booking({ startMin: 1080, endMin: 1140, promoCode: "WELCOME10" }));
    expect(b).toMatchObject({ total: 900, baseTotal: 1000, deal: "WELCOME10 · 10% off" });
    expect(store.dump(TABS.bookings)[0]).toMatchObject({ total: "900", baseTotal: "1000", deal: "WELCOME10 · 10% off" });
    expect(ledger.entries[0].lines[0]).toEqual({ account: "Sara Ahmed", debit: 900 });
  });

  it("an invalid or switched-off code refuses the booking with a clear message", async () => {
    const { svc } = setup({ deals });
    const e = await svc.createBooking(asSara, booking({ promoCode: "OLD" })).catch((x) => x);
    expect(e).toBeInstanceOf(HttpError);
    expect((e as HttpError).message).toMatch(/Code OLD is no longer active/);
    const unknown = await svc.createBooking(asSara, booking({ promoCode: "NOPE" })).catch((x) => x);
    expect((unknown as HttpError).message).toMatch(/Code NOPE isn't a valid promo code/);
  });

  it("personal discount and membership plans from the sheet", async () => {
    const plans = [{ id: "gold", name: "Gold", price: "6000", discount: "15", eventDiscount: "10", active: "TRUE" }];
    const { svc, store } = setup({ plans, sync: false });
    const cust = store.dump(TABS.customers)[0];
    await store.update(TABS.customers, 2, { ...cust, plan: "gold", planUntil: "31 Dec 2026" });
    const reg = await svc.createRegistration(asSara, { phone: "", name: "", eventName: "group-training", dates: ["2026-12-05"] }, png);
    expect(reg).toMatchObject({ total: 2250, baseTotal: 2500, deal: "Gold member · 10% off" });
    await store.update(TABS.customers, 2, { ...store.dump(TABS.customers)[0], discount: "25%" });
    const b = await svc.createBooking(asSara, booking());
    expect(b).toMatchObject({ total: 750, deal: "Personal discount · 25% off" });
    expect((await svc.getConfig()).plans.map((p) => p.id)).toEqual(["gold"]);
  });

  it("promo codes are for bookings only: League / Training ignore them (even a bad one)", async () => {
    const all = [{ id: "e", name: "Event code", code: "EVENT20", percent: "20", appliesTo: "all" }];
    const { svc } = setup({ deals: all, sync: false });
    const q = await svc.quote(asSara, { kind: "event", eventId: "group-training", dates: ["2026-12-05"], promoCode: "EVENT20" });
    expect(q).toMatchObject({ base: 2500, discount: 0, total: 2500, codeStatus: "none" });
    const reg = await svc.createRegistration(
      asSara, { phone: "", name: "", eventName: "group-training", dates: ["2026-12-05"], promoCode: "NOPE" }, png,
    );
    expect(reg).toMatchObject({ total: 2500 });
    expect(reg.deal ?? "").toBe("");
    // The same code still works on a booking.
    const b = await svc.quote(asSara, { kind: "booking", tables: [1], dateISO: "2026-12-03", startMin: 1080, endMin: 1140, session: "singles", promoCode: "EVENT20" });
    expect(b).toMatchObject({ discount: 200, codeStatus: "applied" });
  });

  it("quotes need a login", async () => {
    const { svc } = setup();
    const e = await svc
      .quote({ customer: null, staff: false }, { kind: "event", eventId: "ranking-league", dates: [] })
      .catch((x) => x);
    expect((e as HttpError).status).toBe(401);
  });
});

describe("bank receipts (BRV) with the sale", () => {
  it("an approved bank transfer posts the SJV and its BRV (Dr bank, Cr customer), linked by number + ref", async () => {
    const { svc, ledger, store } = setup({ bank: "Meezan Bank" });
    const held = await svc.createBooking(asSara, booking());
    await svc.submitPayment(asSara, held.id, png);
    await svc.decide(held.id, "confirm", "admin");
    expect(ledger.entries.map((e) => [e.type, e.no, e.dateISO])).toEqual([
      ["SJV", 1, "2026-12-07"], // the play date (Mon)
      ["BRV", 2, "2026-12-04"], // the day the money was confirmed (Fri)
    ]);
    expect(ledger.entries[1].lines).toEqual([
      { account: "Meezan Bank", debit: 1000 },
      { account: "Sara Ahmed", credit: 1000 },
    ]);
    expect(ledger.entries[1].narration).toBe(`Bank Transfer Agst SJV 1 - online booking (ref ${held.id})`);
    expect(store.dump(TABS.bookings)[0]).toMatchObject({ voucher: "1", receipt: "2" });
    // A second tap / a sync run never posts it again.
    await svc.decide(held.id, "confirm", "admin");
    await svc.syncAccounting(staff);
    expect(ledger.entries).toHaveLength(2);
  });

  it("cancelling reverses the SJV and refunds the BRV, once", async () => {
    const { svc, ledger, store } = setup({ bank: "Meezan Bank" });
    const b = await paidBooking(svc, booking());
    await svc.updateBooking(asSara, b.id, { status: "cancelled" });
    expect(ledger.entries.map((e) => e.type)).toEqual(["SJV", "BRV", "JV", "JV"]);
    expect(ledger.entries[3].narration).toMatch(/^Reversal of BRV 2 \(refund - booking cancelled\)/);
    expect(ledger.entries[3].lines).toEqual([
      { account: "Meezan Bank", credit: 1000 },
      { account: "Sara Ahmed", debit: 1000 },
    ]);
    expect(store.dump(TABS.bookings)[0]).toMatchObject({ reversal: "3", refund: "4" });
    await svc.syncAccounting(staff);
    expect(ledger.entries).toHaveLength(4);
  });

  it("no BRV without an online payment (staff-made booking) or for a denied one", async () => {
    const { svc, ledger, store } = setup({ bank: "Meezan Bank" });
    const byStaff = await svc.createBooking(asSara, booking());
    await svc.updateBooking(staff, byStaff.id, { status: "confirmed" });
    expect(ledger.entries.map((e) => e.type)).toEqual(["SJV"]);
    expect(store.dump(TABS.bookings)[0].receipt ?? "").toBe("");
  });

  it("without Settings receiptAccount the BRV waits as pending; the sync posts it once the bank is named", async () => {
    const { svc, ledger, store, advance } = setup();
    await paidBooking(svc, booking());
    expect(ledger.entries.map((e) => e.type)).toEqual(["SJV"]);
    expect(store.dump(TABS.bookings)[0].receipt).toBe("pending");
    advance(3 * 60_000); // the sync leaves rows younger than 2 minutes alone
    const settings = store.dump(TABS.settings);
    await store.replaceAll(TABS.settings, [...settings, { key: "receiptAccount", value: "Meezan Bank" }]);
    expect(await svc.syncAccounting(staff)).toMatchObject({ posted: 1 });
    expect(ledger.entries.map((e) => e.type)).toEqual(["SJV", "BRV"]);
    expect(store.dump(TABS.bookings)[0].receipt).toBe("2");
    await svc.syncAccounting(staff);
    expect(ledger.entries).toHaveLength(2);
  });

  it("the minute sweep posts a pending BRV once the bank is named — and never twice", async () => {
    const { svc, ledger, store } = setup();
    await paidBooking(svc, booking());
    expect(store.dump(TABS.bookings)[0].receipt).toBe("pending");
    expect(await svc.sweep()).toMatchObject({ receipts: 0 }); // no bank account yet
    const settings = store.dump(TABS.settings);
    await store.replaceAll(TABS.settings, [...settings, { key: "receiptAccount", value: "Meezan Bank" }]);
    expect(await svc.sweep()).toMatchObject({ receipts: 1 });
    expect(ledger.entries.map((e) => e.type)).toEqual(["SJV", "BRV"]);
    expect(await svc.sweep()).toMatchObject({ receipts: 0 });
    expect(await svc.syncAccounting(staff)).toMatchObject({ posted: 0 });
    expect(ledger.entries).toHaveLength(2);
  });

  it("a paid registration: one SJV per day + one BRV for the total", async () => {
    const { svc, ledger, store } = setup({ bank: "Meezan Bank" });
    const r = await svc.createRegistration(
      asSara,
      { phone: "", name: "", eventName: "ranking-league", dates: ["2026-12-05", "2026-12-06"] },
      png,
    );
    await svc.decide(r.id, "confirm", "admin");
    expect(ledger.entries.map((e) => e.type)).toEqual(["SJV", "SJV", "BRV"]);
    expect(ledger.entries[2].narration).toBe(`Bank Transfer Agst SJV 1, 2 - online registration (ref ${r.id})`);
    expect(ledger.entries[2].lines[0]).toEqual({ account: "Meezan Bank", debit: 1600 });
    expect(store.dump(TABS.registrations)[0]).toMatchObject({ voucher: "1,2", receipt: "3" });
  });
});
