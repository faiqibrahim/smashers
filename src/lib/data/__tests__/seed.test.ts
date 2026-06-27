import { describe, it, expect } from "vitest";
import { buildSeed, buildSeedBookings, SEED_USER } from "@/lib/data";
import { DEFAULT_CONFIG } from "@/lib/config";

describe("buildSeedBookings", () => {
  const bookings = buildSeedBookings("2026-06-28");

  it("dates the trio relative to the given today (past / cancelled / upcoming)", () => {
    expect(bookings.map((b) => b.dateISO)).toEqual([
      "2026-06-18", // today - 10
      "2026-06-25", // today - 3
      "2026-06-30", // today + 2
    ]);
  });

  it("preserves the design's statuses and amounts", () => {
    expect(bookings[0]).toMatchObject({ status: "confirmed", total: 900, tables: [4] });
    expect(bookings[1]).toMatchObject({
      status: "cancelled",
      cancelledBy: "admin",
      total: 2700,
      tables: [2, 3],
    });
    expect(bookings[2]).toMatchObject({ status: "confirmed", total: 900, tables: [6] });
  });
});

describe("buildSeed", () => {
  it("bundles default config, the seed user, three bookings, no regs", () => {
    const seed = buildSeed("2026-06-28");
    expect(seed.config).toEqual(DEFAULT_CONFIG);
    expect(seed.users).toEqual([SEED_USER]);
    expect(seed.bookings).toHaveLength(3);
    expect(seed.regs).toEqual([]);
  });
});
