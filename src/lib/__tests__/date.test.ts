import { describe, it, expect } from "vitest";
import { addDaysISO, arenaClock, fromISODate, toISODate, todayISO, weekdayOf } from "@/lib/date";

describe("lib/date", () => {
  it("formats and parses local YYYY-MM-DD round-trip", () => {
    expect(toISODate(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(toISODate(fromISODate("2026-12-02"))).toBe("2026-12-02");
  });

  it("todayISO is the arena's (Lahore, UTC+5) date, whatever the device timezone", () => {
    expect(todayISO(new Date(Date.UTC(2026, 11, 2, 18, 59)))).toBe("2026-12-02"); // 23:59 PKT
    expect(todayISO(new Date(Date.UTC(2026, 11, 2, 19, 0)))).toBe("2026-12-03"); // 00:00 PKT
  });

  it("arenaClock gives arena minutes past midnight", () => {
    expect(arenaClock(new Date(Date.UTC(2026, 11, 2, 12, 30)))).toEqual({ dateISO: "2026-12-02", minutes: 17 * 60 + 30 });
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
