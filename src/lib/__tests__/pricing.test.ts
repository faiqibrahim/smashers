import { describe, it, expect } from "vitest";
import { rateAt, computeTotal } from "@/lib/pricing";
import { DEFAULT_CONFIG, clone } from "@/lib/config";
import type { Config, Weekday } from "@/types";

const MON: Weekday = 1;

describe("rateAt (default config: peak 17:00–25:00 = 900, else 600)", () => {
  it("returns defaultRate outside the peak window", () => {
    expect(rateAt(DEFAULT_CONFIG, 1, 540, MON)).toBe(600); // 09:00
    expect(rateAt(DEFAULT_CONFIG, 1, 1019, MON)).toBe(600); // 16:59
  });
  it("returns the peak price inside the window (from inclusive, to exclusive)", () => {
    expect(rateAt(DEFAULT_CONFIG, 1, 1020, MON)).toBe(900); // 17:00
    expect(rateAt(DEFAULT_CONFIG, 1, 1499, MON)).toBe(900); // 24:59
    expect(rateAt(DEFAULT_CONFIG, 1, 1500, MON)).toBe(600); // 25:00 — past window
  });

  it("first matching rule wins", () => {
    const cfg = clone(DEFAULT_CONFIG);
    cfg.pricing.rules = [
      { id: "a", label: "A", from: 1020, to: 1500, price: 900, tables: [], days: [] },
      { id: "b", label: "B", from: 1020, to: 1500, price: 1200, tables: [], days: [] },
    ];
    expect(rateAt(cfg, 1, 1100, MON)).toBe(900);
  });

  it("honors table-scoped rules", () => {
    const cfg = clone(DEFAULT_CONFIG);
    cfg.pricing.rules = [
      { id: "vip", label: "VIP", from: 0, to: 1500, price: 1500, tables: [1], days: [] },
    ];
    expect(rateAt(cfg, 1, 600, MON)).toBe(1500);
    expect(rateAt(cfg, 2, 600, MON)).toBe(600); // not table 1 → defaultRate
  });

  it("honors day-scoped rules", () => {
    const cfg = clone(DEFAULT_CONFIG);
    cfg.pricing.rules = [
      { id: "wknd", label: "Weekend", from: 0, to: 1500, price: 1000, tables: [], days: [0, 6] },
    ];
    expect(rateAt(cfg, 1, 600, 0)).toBe(1000); // Sunday
    expect(rateAt(cfg, 1, 600, MON)).toBe(600); // Monday → defaultRate
  });

  it("falls back to 600 when pricing is absent", () => {
    const cfg = { pricing: {} } as unknown as Config;
    expect(rateAt(cfg, 1, 600, MON)).toBe(600);
  });
});

describe("computeTotal", () => {
  it("matches the seed booking: 1 table, 1 hr at peak = Rs 900", () => {
    // 19:00 (1140), 2 slots, 1 table → 900/2 * 2 = 900
    expect(computeTotal(DEFAULT_CONFIG, [1], 1140, 2, MON)).toBe(900);
  });

  it("scales with table count", () => {
    expect(computeTotal(DEFAULT_CONFIG, [1, 2, 3], 1140, 2, MON)).toBe(2700);
  });

  it("prices each slot independently across a window boundary", () => {
    // 16:30 (990) for 2 slots: 16:30 = 600/2, 17:00 = 900/2 → 300 + 450 = 750
    expect(computeTotal(DEFAULT_CONFIG, [1], 990, 2, MON)).toBe(750);
  });

  it("is zero for no slots or no tables", () => {
    expect(computeTotal(DEFAULT_CONFIG, [1], 1140, 0, MON)).toBe(0);
    expect(computeTotal(DEFAULT_CONFIG, [], 1140, 2, MON)).toBe(0);
  });
});
