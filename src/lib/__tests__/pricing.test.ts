import { describe, it, expect } from "vitest";
import { computeTotal, sessionFor, slotPrice } from "@/lib/pricing";
import { DEFAULT_CONFIG, clone } from "@/lib/config";

// Defaults: Singles Rs 1,000/hr · Doubles Rs 1,400/hr · Mix Rs 1,200/hr (per table).
const cfg = DEFAULT_CONFIG;

describe("sessionFor", () => {
  it("finds a session type by id", () => {
    expect(sessionFor(cfg, "doubles")?.price).toBe(1400);
    expect(sessionFor(cfg, "mix")?.label).toBe("Singles & Doubles Mix");
  });

  it("falls back to the first type for unknown / missing ids", () => {
    expect(sessionFor(cfg, "nope")?.id).toBe("singles");
    expect(sessionFor(cfg, undefined)?.id).toBe("singles");
  });

  it("is null when no session types exist", () => {
    const none = clone(cfg);
    none.pricing.sessions = [];
    expect(sessionFor(none, "singles")).toBeNull();
  });
});

describe("slotPrice", () => {
  it("charges half the hourly rate per 30-minute slot", () => {
    expect(slotPrice(1000, 1)).toBe(500);
    expect(slotPrice(1000, 2)).toBe(1000);
    expect(slotPrice(1400, 3)).toBe(2100);
  });
});

describe("computeTotal", () => {
  it("matches the client's price list (per table)", () => {
    expect(computeTotal(cfg, "singles", [1], 2)).toBe(1000); // 1 hr
    expect(computeTotal(cfg, "singles", [1], 1)).toBe(500); // 30 min
    expect(computeTotal(cfg, "doubles", [1], 2)).toBe(1400);
    expect(computeTotal(cfg, "doubles", [1], 1)).toBe(700);
    expect(computeTotal(cfg, "mix", [1], 2)).toBe(1200);
    expect(computeTotal(cfg, "mix", [1], 1)).toBe(600);
  });

  it("multiplies by the number of tables", () => {
    expect(computeTotal(cfg, "doubles", [1, 2], 3)).toBe(4200);
  });

  it("is zero for no slots, no tables, or no session types", () => {
    expect(computeTotal(cfg, "singles", [1], 0)).toBe(0);
    expect(computeTotal(cfg, "singles", [], 2)).toBe(0);
    const none = clone(cfg);
    none.pricing.sessions = [];
    expect(computeTotal(none, "singles", [1], 2)).toBe(0);
  });
});
