import { describe, it, expect } from "vitest";
import {
  accountingSettings, bookingSale, customerAccountName, idTime, longDate, playDate,
  registrationSales, reversal, splitAmount,
} from "@/server/accounting";
import { assertBalanced, journalTab } from "@/server/ledger";
import { DEFAULT_CONFIG } from "@/lib/config";
import type { Booking, Registration } from "@/types";

const b: Booking = {
  id: "b1", phone: "03001234567", firstName: "Ali", lastName: "Khan", tables: [1], dateISO: "2026-12-07",
  startMin: 1260, endMin: 1320, durLabel: "1 hr", session: "singles", total: 1000, status: "confirmed",
};

describe("accounting rules (the accountant's conventions)", () => {
  it("settings: off unless accountingSync = TRUE and accountingFrom is set", () => {
    expect(accountingSettings([]).enabled).toBe(false);
    expect(accountingSettings([{ key: "accountingSync", value: "TRUE" }]).enabled).toBe(false);
    const on = accountingSettings([
      { key: "accountingSync", value: "TRUE" },
      { key: "accountingFrom", value: "10 Dec 2026" },
    ]);
    expect(on).toMatchObject({ enabled: true, from: "2026-12-10", customerCategory: "Current Assets" });
  });

  it("financial-year journal tabs run July–June", () => {
    expect(journalTab("2026-12-07")).toBe("General Entries 2026- 2027");
    expect(journalTab("2027-06-30")).toBe("General Entries 2026- 2027");
    expect(journalTab("2027-07-01")).toBe("General Entries 2027- 2028");
  });

  it("SJV for a session: Dr customer, Cr the table's revenue account", () => {
    const v = bookingSale(DEFAULT_CONFIG, b, "Ali Khan");
    expect(v).toEqual({
      dateISO: "2026-12-07",
      type: "SJV",
      narration: "Played at Table 1 From 9:00 PM To 10:00 PM, Singles - online booking",
      lines: [
        { account: "Ali Khan", debit: 1000 },
        { account: "Table 1", credit: 1000 },
      ],
    });
    assertBalanced(v);
  });

  it("two tables split the amount; after midnight is dated the next day; discounts are named", () => {
    const v = bookingSale(
      DEFAULT_CONFIG,
      { ...b, tables: [2, 1], startMin: 1455, endMin: 1515, total: 1801, baseTotal: 2001, deal: "WELCOME10 · 10% off" },
      "Ali Khan",
    );
    expect(v.dateISO).toBe("2026-12-08");
    expect(v.lines).toEqual([
      { account: "Ali Khan", debit: 1801 },
      { account: "Table 1", credit: 901 },
      { account: "Table 2", credit: 900 },
    ]);
    expect(v.narration).toContain("Played at Table 1 & Table 2 From 12:15 AM To 1:15 AM");
    expect(v.narration).toContain("(WELCOME10 · 10% off: Rs 200 discount)");
  });

  it("event registrations: one SJV per day to the event's account", () => {
    const event = DEFAULT_CONFIG.events.find((e) => e.id === "group-training")!;
    const reg: Registration = {
      id: "r1", phone: "03001234567", name: "Ali Khan", eventName: event.id, createdAt: "2026-12-04",
      status: "confirmed", dates: ["2026-12-05", "2026-12-06"], total: 5000,
    };
    const vs = registrationSales(event, reg, "Ali Khan");
    expect(vs).toHaveLength(2);
    expect(vs[0]).toMatchObject({ dateISO: "2026-12-05", type: "SJV" });
    expect(vs[0].lines).toEqual([
      { account: "Ali Khan", debit: 2500 },
      { account: "Training Session", credit: 2500 },
    ]);
    expect(vs[1].narration).toBe("Participated in Group Training December 06, 2026 - online registration");
    // No account on the event → nothing to post.
    expect(registrationSales({ ...event, account: "" }, reg, "Ali Khan")).toEqual([]);
  });

  it("a cancellation reverses the SJV with a JV", () => {
    const sale = bookingSale(DEFAULT_CONFIG, b, "Ali Khan");
    const r = reversal(sale, 2701, "2026-12-06", "booking cancelled");
    expect(r.type).toBe("JV");
    expect(r.dateISO).toBe("2026-12-06");
    expect(r.narration).toMatch(/^Reversal of SJV 2701 \(booking cancelled\): Played at Table 1/);
    expect(r.lines).toEqual([
      { account: "Ali Khan", debit: undefined, credit: 1000 },
      { account: "Table 1", debit: 1000, credit: undefined },
    ]);
    assertBalanced(r);
  });

  it("customer account names never collide", () => {
    const books = new Set(["Ali Khan", "Sara Ahmed"]);
    expect(customerAccountName("Bilal", "Raza", "03001112222", books, false)).toEqual({ name: "Bilal Raza", isNew: true });
    expect(customerAccountName("Ali", "Khan", "03001234567", books, true)).toEqual({ name: "Ali Khan", isNew: false });
    expect(customerAccountName("Ali", "Khan", "03001234567", books, false)).toEqual({ name: "Ali Khan (4567)", isNew: true });
  });

  it("helpers", () => {
    expect(splitAmount(1001, 2)).toEqual([501, 500]);
    expect(longDate("2026-09-05")).toBe("September 05, 2026");
    expect(playDate("2026-12-31", 1500)).toBe("2027-01-01");
    expect(idTime("b1764862800000-x1y2z3")).toBe(1764862800000);
    expect(idTime("manual-1")).toBeNull();
    expect(() => assertBalanced({ dateISO: "2026-12-01", type: "JV", narration: "", lines: [{ account: "A", debit: 1 }] })).toThrow();
  });
});
