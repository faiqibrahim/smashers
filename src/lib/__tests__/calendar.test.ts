import { describe, expect, it } from "vitest";
import { googleCalendarUrl, icsFile, utcStamp, type CalendarEvent } from "../calendar";

const ev: CalendarEvent = {
  title: "Table tennis · Smashers",
  details: "DC203 · Doubles, 1 hr 30 min",
  location: "2nd Floor, 336-K2, Chashma Road, Wapda Town, Lahore",
  dateISO: "2026-12-28",
  startMin: 18 * 60,
  endMin: 25 * 60, // 1 AM next day
  uid: "b123",
};

describe("calendar", () => {
  it("converts arena time (UTC+5) to UTC, past midnight too", () => {
    expect(utcStamp("2026-12-28", 18 * 60)).toBe("20261228T130000Z");
    expect(utcStamp("2026-12-28", 25 * 60)).toBe("20261228T200000Z");
    expect(utcStamp("2026-12-28", 4 * 60)).toBe("20261227T230000Z");
  });

  it("builds a Google Calendar link", () => {
    const u = new URL(googleCalendarUrl(ev));
    expect(u.hostname).toBe("calendar.google.com");
    expect(u.searchParams.get("dates")).toBe("20261228T130000Z/20261228T200000Z");
    expect(u.searchParams.get("text")).toBe("Table tennis · Smashers");
  });

  it("builds an .ics file with a 1-hour reminder and escaped text", () => {
    const ics = icsFile(ev, new Date("2026-12-28T00:00:00Z"));
    expect(ics).toContain("DTSTART:20261228T130000Z");
    expect(ics).toContain("TRIGGER:-PT1H");
    expect(ics).toContain("LOCATION:2nd Floor\\, 336-K2\\, Chashma Road\\, Wapda Town\\, Lahore");
    expect(ics).toContain("UID:b123@smashers");
  });
});
