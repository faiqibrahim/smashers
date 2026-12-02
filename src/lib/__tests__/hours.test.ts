import { describe, it, expect } from "vitest";
import { businessNow, dayWindow, isOpenAt, weeklyHours } from "@/lib/hours";
import { DEFAULT_CONFIG, clone } from "@/lib/config";
import type { Config } from "@/types";

// 2026-12-07 is a Monday; 2026-12-11 a Friday; 2026-12-12 a Saturday.
const MON = "2026-12-07";
const FRI = "2026-12-11";
const SAT = "2026-12-12";
const cfg = DEFAULT_CONFIG;

describe("dayWindow", () => {
  it("Mon–Thu: book 3 PM until 12:30 AM (club closes 1 AM)", () => {
    expect(dayWindow(cfg, MON, 1)).toEqual({ openMin: 900, closeMin: 1500, lastEndMin: 1470 });
  });

  it("Fri–Sun: book 3 PM until 3:30 AM (club closes 4 AM)", () => {
    expect(dayWindow(cfg, FRI, 5)).toEqual({ openMin: 900, closeMin: 1680, lastEndMin: 1650 });
  });

  it("a dated row overrides the weekday row", () => {
    const c: Config = clone(cfg);
    c.hours.push({ day: null, dateISO: SAT, openMin: 720, closeMin: 1680, closed: false, note: "Tournament" });
    expect(dayWindow(c, SAT, 6)?.openMin).toBe(720);
    expect(dayWindow(c, "2026-12-19", 6)?.openMin).toBe(900); // next Saturday: normal
  });

  it("is null on a closed date or a weekday without a row", () => {
    const c: Config = clone(cfg);
    c.hours.push({ day: null, dateISO: MON, openMin: 0, closeMin: 0, closed: true, note: "Holiday" });
    expect(dayWindow(c, MON, 1)).toBeNull();
    c.hours = c.hours.filter((h) => h.day !== 2);
    expect(dayWindow(c, "2026-12-08", 2)).toBeNull();
  });

  it("follows the closing buffer setting", () => {
    const c: Config = { ...clone(cfg), closingBuffer: 0 };
    expect(dayWindow(c, MON, 1)?.lastEndMin).toBe(1500);
  });
});

describe("businessNow / isOpenAt", () => {
  it("after midnight still belongs to the previous evening's session", () => {
    // Saturday 2:00 AM → Friday's session, minute 1560.
    expect(businessNow(cfg, { dateISO: SAT, minutes: 120 })).toEqual({ dateISO: FRI, minutes: 1560 });
    expect(isOpenAt(cfg, { dateISO: SAT, minutes: 120 })).toBe(true);
  });

  it("closes at the configured time", () => {
    expect(isOpenAt(cfg, { dateISO: SAT, minutes: 4 * 60 })).toBe(false); // Sat 4 AM
    expect(isOpenAt(cfg, { dateISO: "2026-12-08", minutes: 60 })).toBe(false); // Tue 1 AM (Mon closes 1 AM)
    expect(isOpenAt(cfg, { dateISO: "2026-12-08", minutes: 30 })).toBe(true); // Tue 12:30 AM
  });

  it("is closed before opening and open in the afternoon", () => {
    expect(isOpenAt(cfg, { dateISO: MON, minutes: 14 * 60 })).toBe(false);
    expect(isOpenAt(cfg, { dateISO: MON, minutes: 15 * 60 })).toBe(true);
  });
});

describe("weeklyHours", () => {
  it("groups consecutive days with equal hours, Monday first", () => {
    expect(weeklyHours(cfg)).toEqual([
      { days: "Mon – Thu", range: "3 PM – 1 AM" },
      { days: "Fri – Sun", range: "3 PM – 4 AM" },
    ]);
  });
});
