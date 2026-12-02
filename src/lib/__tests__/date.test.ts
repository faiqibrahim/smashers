import { describe, it, expect } from "vitest";
import { addDaysISO, fromISODate, toISODate, todayISO, weekdayOf } from "@/lib/date";

describe("lib/date", () => {
  it("formats and parses local YYYY-MM-DD round-trip", () => {
    expect(toISODate(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(toISODate(fromISODate("2026-12-02"))).toBe("2026-12-02");
  });

  it("todayISO uses the injected clock", () => {
    expect(todayISO(new Date(2026, 11, 2, 23, 59))).toBe("2026-12-02");
  });

  it("addDaysISO rolls over month, year and leap day", () => {
    expect(addDaysISO("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDaysISO("2026-12-28", 6)).toBe("2027-01-03");
    expect(addDaysISO("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysISO("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("weekdayOf returns 0=Sun..6=Sat", () => {
    expect(weekdayOf("2026-12-02")).toBe(3); // Wednesday
    expect(weekdayOf("2026-12-06")).toBe(0); // Sunday
  });
});
