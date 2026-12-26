import { describe, it, expect } from "vitest";
import { activePlan, bestDiscount, codeMessage, codeRejected, type Deal, type DiscountContext } from "@/lib/discounts";
import type { Plan } from "@/types";

const deal = (over: Partial<Deal> = {}): Deal => ({
  id: "d", name: "Deal", code: "", percent: 10, amount: 0, appliesTo: "all", sessions: [], events: [],
  days: [], startMin: null, endMin: null, from: null, to: null, phones: [], plans: [], active: true, ...over,
});
const ctx = (over: Partial<DiscountContext> = {}): DiscountContext => ({
  kind: "booking", base: 2000, dateISO: "2026-12-07", dow: 1, startMin: 960, session: "singles",
  phone: "03001234567", code: "", personalPercent: 0, plan: null, ...over,
});
const gold: Plan = { id: "gold", name: "Gold", price: 6000, period: "month", desc: "", discount: 15, eventDiscount: 5, active: true };

describe("bestDiscount", () => {
  it("no deals → no discount", () => {
    expect(bestDiscount([], ctx())).toEqual({ amount: 0, label: "", codeStatus: "none" });
  });

  it("automatic deal: % off, with conditions (days, time window, session, dates)", () => {
    const happy = deal({ name: "Happy hour", percent: 20, days: [1, 2, 3, 4], startMin: 900, endMin: 1080 });
    expect(bestDiscount([happy], ctx()).amount).toBe(400);
    expect(bestDiscount([happy], ctx({ startMin: 1080 })).amount).toBe(0); // 6 PM: outside
    expect(bestDiscount([happy], ctx({ dow: 6 })).amount).toBe(0); // Saturday
    expect(bestDiscount([deal({ sessions: ["doubles"] })], ctx()).amount).toBe(0);
    expect(bestDiscount([deal({ to: "2026-12-06" })], ctx()).amount).toBe(0);
    expect(bestDiscount([deal({ active: false })], ctx()).amount).toBe(0);
    expect(bestDiscount([deal({ appliesTo: "events" })], ctx()).amount).toBe(0);
  });

  it("promo codes need the code (any case) and report their status", () => {
    const welcome = deal({ code: "WELCOME10" });
    expect(bestDiscount([welcome], ctx()).amount).toBe(0);
    expect(bestDiscount([welcome], ctx({ code: "welcome10" }))).toEqual({
      amount: 200, label: "WELCOME10 · 10% off", codeStatus: "applied",
    });
    expect(bestDiscount([welcome], ctx({ code: "NOPE" })).codeStatus).toBe("invalid");
  });

  it("per-person deals and fixed amounts; never more than the price", () => {
    const vip = deal({ name: "Coach friend", percent: 0, amount: 500, phones: ["03001234567"] });
    expect(bestDiscount([vip], ctx()).amount).toBe(500);
    expect(bestDiscount([vip], ctx({ phone: "03110000000" })).amount).toBe(0);
    expect(bestDiscount([deal({ percent: 0, amount: 5000 })], ctx()).amount).toBe(2000);
  });

  it("doesn't stack: the biggest discount wins (personal, plan, deal)", () => {
    const d = bestDiscount([deal({ percent: 10 })], ctx({ personalPercent: 25, plan: gold }));
    expect(d).toEqual({ amount: 500, label: "Personal discount · 25% off", codeStatus: "none" });
    const m = bestDiscount([], ctx({ plan: gold }));
    expect(m.label).toBe("Gold member · 15% off");
    expect(bestDiscount([], ctx({ kind: "event", plan: gold })).amount).toBe(100); // eventDiscount 5%
    // A valid code that loses to a bigger discount says so.
    const c = bestDiscount([deal({ code: "TEN" })], ctx({ code: "TEN", personalPercent: 30 }));
    expect(c.codeStatus).toBe("not-better");
    expect(c.amount).toBe(600);
  });

  it("member-only deals", () => {
    const members = deal({ plans: ["gold"], percent: 50 });
    expect(bestDiscount([members], ctx()).amount).toBe(0);
    expect(bestDiscount([members], ctx({ plan: gold })).amount).toBe(1000);
  });
});

describe("promo code rejection reasons", () => {
  const code = (over: Partial<Deal>) => deal({ code: "SUMMER", ...over });
  it("unknown, switched off, expired, or conditions don't fit", () => {
    expect(bestDiscount([], ctx({ code: "nope" })).codeStatus).toBe("invalid");
    expect(bestDiscount([code({ active: false })], ctx({ code: "summer" })).codeStatus).toBe("inactive");
    expect(bestDiscount([code({ to: "2026-12-01" })], ctx({ code: "SUMMER" })).codeStatus).toBe("expired");
    expect(bestDiscount([code({ days: [6] })], ctx({ code: "SUMMER" })).codeStatus).toBe("not-eligible");
    expect(bestDiscount([code({})], ctx({ code: "SUMMER" }))).toMatchObject({ codeStatus: "applied", amount: 200 });
    expect(codeRejected("expired")).toBe(true);
    expect(codeRejected("not-better")).toBe(false);
    expect(codeMessage("expired", "SUMMER")).toBe("Code SUMMER has expired.");
  });
});

describe("activePlan", () => {
  it("is the customer's active, unexpired plan", () => {
    expect(activePlan([gold], "gold", "", "2026-12-07")).toBe(gold);
    expect(activePlan([gold], "gold", "2026-12-31", "2026-12-07")).toBe(gold);
    expect(activePlan([gold], "gold", "2026-12-01", "2026-12-07")).toBeNull();
    expect(activePlan([{ ...gold, active: false }], "gold", "", "2026-12-07")).toBeNull();
    expect(activePlan([gold], "", "", "2026-12-07")).toBeNull();
  });
});
