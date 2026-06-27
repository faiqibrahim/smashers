import { describe, it, expect } from "vitest";
import { hourLabel, isOpenNow, minLabel, slotCount, slotStartMin } from "@/lib/time";

describe("hourLabel", () => {
  it("formats 24h hours as 12h with AM/PM", () => {
    expect(hourLabel(9)).toBe("9 AM");
    expect(hourLabel(12)).toBe("12 PM");
    expect(hourLabel(17)).toBe("5 PM");
    expect(hourLabel(0)).toBe("12 AM");
  });
  it("wraps hours past midnight via % 24", () => {
    expect(hourLabel(24)).toBe("12 AM");
    expect(hourLabel(25)).toBe("1 AM");
  });
});

describe("minLabel", () => {
  it("formats day-minutes, including half hours", () => {
    expect(minLabel(540)).toBe("9 AM"); // 09:00
    expect(minLabel(1020)).toBe("5 PM"); // 17:00
    expect(minLabel(1290)).toBe("9:30 PM"); // 21:30
    expect(minLabel(720)).toBe("12 PM"); // noon
    expect(minLabel(0)).toBe("12 AM");
  });
  it("pads single-digit minutes and wraps past midnight", () => {
    expect(minLabel(545)).toBe("9:05 AM");
    expect(minLabel(1500)).toBe("1 AM"); // 25:00
  });
});

describe("slot math", () => {
  it("counts 30-min slots across open hours", () => {
    expect(slotCount(9, 25)).toBe(32);
    expect(slotCount(9, 23)).toBe(28);
  });
  it("derives slot start minutes", () => {
    expect(slotStartMin(9, 0)).toBe(540);
    expect(slotStartMin(9, 1)).toBe(570);
    expect(slotStartMin(9, 16)).toBe(1020);
  });
});

describe("isOpenNow", () => {
  // Arena opens 9 AM, closes 1 AM (openTo 25 wraps past midnight).
  it("is open during daytime hours", () => {
    expect(isOpenNow(9, 25, 10 * 60)).toBe(true); // 10 AM
    expect(isOpenNow(9, 25, 18 * 60)).toBe(true); // 6 PM
  });
  it("stays open past midnight until close", () => {
    expect(isOpenNow(9, 25, 0 * 60 + 30)).toBe(true); // 12:30 AM
    expect(isOpenNow(9, 25, 1 * 60)).toBe(false); // 1:00 AM — closed
  });
  it("is closed before opening", () => {
    expect(isOpenNow(9, 25, 8 * 60)).toBe(false); // 8 AM
    expect(isOpenNow(9, 25, 2 * 60)).toBe(false); // 2 AM
  });
  it("handles a same-day window that does not wrap", () => {
    expect(isOpenNow(9, 23, 22 * 60)).toBe(true); // 10 PM
    expect(isOpenNow(9, 23, 23 * 60)).toBe(false); // 11 PM — closed
  });
});
