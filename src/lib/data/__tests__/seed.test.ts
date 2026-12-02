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

  it("keeps the design's statuses, priced at the current session rates", () => {
    expect(bookings[0]).toMatchObject({ status: "confirmed", session: "singles", total: 1000, tables: [1] });
    expect(bookings[1]).toMatchObject({
      status: "cancelled",
      cancelledBy: "admin",
      session: "doubles",
      total: 4200,
      tables: [1, 2],
    });
    expect(bookings[2]).toMatchObject({ status: "confirmed", session: "singles", total: 1000, tables: [2] });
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
