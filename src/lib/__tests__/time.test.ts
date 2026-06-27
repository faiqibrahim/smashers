import { describe, it, expect } from "vitest";
import { hourLabel, minLabel, slotCount, slotStartMin } from "@/lib/time";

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
