import { describe, it, expect } from "vitest";
import {
  bookingFromRow,
  bookingToRow,
  configFromTabs,
  configToTabs,
  normalizePhone,
  parseDate,
  parseDays,
  parseNumList,
  parseTime,
  formatTime,
  formatDate,
  hoursFromRow,
} from "@/server/codec";
import { DEFAULT_CONFIG } from "@/lib/config";
import type { Booking } from "@/types";

describe("scalar parsers tolerate hand-edited cells", () => {
  it("parseTime reads 12-hour times, 24-hour times and legacy past-midnight hours", () => {
    expect(parseTime("3:00 PM")).toBe(900);
    expect(parseTime("3 PM")).toBe(900);
    expect(parseTime("3pm")).toBe(900);
    expect(parseTime("12:30 PM")).toBe(750);
    expect(parseTime("5:30 p.m.")).toBe(1050);
    expect(parseTime("17:00")).toBe(1020);
    expect(parseTime("17:00:00")).toBe(1020); // Sheets duration format
    expect(parseTime("25:00")).toBe(1500); // legacy past-midnight
    expect(parseTime("17")).toBe(1020); // bare hour
    expect(parseTime("")).toBeNull();
    expect(parseTime("evening")).toBeNull();
    expect(parseTime("13:00 PM")).toBeNull();
  });

  it("parseTime treats midnight–5:59 AM as the next morning", () => {
    expect(parseTime("1:00 AM")).toBe(1500);
    expect(parseTime("4 AM")).toBe(1680);
    expect(parseTime("12:00 AM")).toBe(1440);
    expect(parseTime("12:30 AM")).toBe(1470);
    expect(parseTime("5:30")).toBe(1770);
    expect(parseTime("6:00 AM")).toBe(360);
  });

  it("formatTime writes 12-hour times", () => {
    expect(formatTime(900)).toBe("3:00 PM");
    expect(formatTime(1500)).toBe("1:00 AM");
    expect(formatTime(1470)).toBe("12:30 AM");
  });

  it("parseNumList / parseDays", () => {
    expect(parseNumList("1, 2,3")).toEqual([1, 2, 3]);
    expect(parseNumList("")).toEqual([]);
    expect(parseDays("Fri,Sat")).toEqual([5, 6]);
    expect(parseDays("friday; SUN")).toEqual([5, 0]);
    expect(parseDays("1,1,2")).toEqual([1, 2]);
  });

  it("parseDate accepts ISO, DD/MM/YYYY and written dates", () => {
    expect(parseDate("2026-12-02")).toBe("2026-12-02");
    expect(parseDate("2/12/2026")).toBe("2026-12-02");
    expect(parseDate("20 Dec 2026")).toBe("2026-12-20");
    expect(parseDate("20-Dec-2026")).toBe("2026-12-20");
    expect(parseDate("December 20, 2026")).toBe("2026-12-20");
    expect(parseDate("Dec 5th 2026")).toBe("2026-12-05");
    expect(parseDate("")).toBeNull();
    expect(parseDate("Friday")).toBeNull();
    expect(formatDate("2026-12-05")).toBe("5 Dec 2026");
  });

  it("normalizePhone restores a dropped leading zero and strips +92", () => {
    expect(normalizePhone("03001234567")).toBe("03001234567");
    expect(normalizePhone("3001234567")).toBe("03001234567");
    expect(normalizePhone("+92 300 1234567")).toBe("03001234567");
    expect(normalizePhone("0092-300-1234567")).toBe("03001234567");
  });
});

describe("booking rows", () => {
  const b: Booking = {
    id: "b1",
    phone: "03001234567",
    firstName: "Ali",
    lastName: "Khan",
    tables: [1, 3],
    dateISO: "2026-12-05",
    startMin: 1380,
    endMin: 1500,
    durLabel: "2 hr",
    session: "doubles",
    total: 2800,
    status: "confirmed",
    createdAt: "2026-12-02",
  };

  it("round-trips", () => {
    expect(bookingFromRow(bookingToRow(b))).toEqual(b);
  });

  it("skips malformed rows instead of throwing", () => {
    expect(bookingFromRow({ id: "x", date: "", start: "17:00", end: "18:00", tables: "1" })).toBeNull();
    expect(bookingFromRow({ id: "x", date: "2026-12-05", start: "17:00", end: "18:00", tables: "" })).toBeNull();
  });

  it("writes 12-hour times and reads an end past midnight as next morning", () => {
    const row = bookingToRow(b);
    expect([row.start, row.end, row.session]).toEqual(["11:00 PM", "1:00 AM", "doubles"]);
    const legacy = bookingFromRow({ id: "x", date: "2026-12-05", start: "23:00", end: "00:00", tables: "1" })!;
    expect([legacy.startMin, legacy.endMin]).toEqual([1380, 1440]);
  });

  it("keeps players on legacy rows", () => {
    const legacy = bookingFromRow({ ...bookingToRow(b), session: "", players: "4" })!;
    expect(legacy.players).toBe(4);
    expect(legacy.session).toBeUndefined();
  });

  it("defaults an unknown status to confirmed", () => {
    const row = { ...bookingToRow(b), status: "Confirmed " };
    expect(bookingFromRow(row)?.status).toBe("confirmed");
  });
});

describe("config tabs", () => {
  it("round-trips DEFAULT_CONFIG (minus the passcode)", () => {
    const back = configFromTabs(configToTabs(DEFAULT_CONFIG));
    expect(back).toEqual({ ...DEFAULT_CONFIG, staffPass: "" });
  });

  it("never exposes a staffPass, even if a row tries to set one", () => {
    const tabs = configToTabs(DEFAULT_CONFIG);
    tabs.settings.push({ key: "staffPass", value: "leak" });
    expect(configFromTabs(tabs).staffPass).toBe("");
  });

  it("falls back to defaults for missing tabs and settings", () => {
    const empty = { rates: [], hours: [], tables: [], events: [], maintenance: [] };
    const cfg = configFromTabs({ settings: [{ key: "tables", value: "6" }], ...empty });
    expect(cfg.tables).toBe(2); // from the default table list; the old setting is ignored
    expect(cfg.arena).toBe(DEFAULT_CONFIG.arena);
    expect(cfg.pricing.sessions).toEqual(DEFAULT_CONFIG.pricing.sessions);
    expect(cfg.hours).toEqual(DEFAULT_CONFIG.hours);
    expect(cfg.events).toEqual([]);
  });

  it("ignores legacy peak-rate rows in Rates", () => {
    const cfg = configFromTabs({
      settings: [], hours: [], tables: [], events: [], maintenance: [],
      rates: [
        { id: "pr1", label: "Peak evenings", from: "17:00", to: "25:00", price: "900" },
        { id: "doubles", label: "Doubles", price: "1,500" },
      ],
    });
    expect(cfg.pricing.sessions).toEqual([{ id: "doubles", label: "Doubles", price: 1500 }]);
  });

  it("reads Tables in row order", () => {
    const cfg = configFromTabs({
      settings: [], rates: [], hours: [], events: [], maintenance: [],
      tables: [{ table: "", name: "Alpha", size: "10 ft × 20 ft" }, { table: "", name: "Beta", size: "" }],
    });
    expect(cfg.tableList).toEqual([
      { number: 1, name: "Alpha", size: "10 ft × 20 ft" },
      { number: 2, name: "Beta", size: "" },
    ]);
    expect(cfg.tables).toBe(2);
  });

  it("reads event times in 12-hour format, ending after midnight", () => {
    const [tabs] = [configToTabs(DEFAULT_CONFIG)];
    tabs.events = [{ id: "late", title: "Late league", start: "10:00 PM", end: "2:00 AM", days: "Fri", tables: "1,2", public: "TRUE" }];
    const e = configFromTabs(tabs).events[0];
    expect([e.startMin, e.endMin, e.days]).toEqual([1320, 1560, [5]]);
  });
});

describe("hours rows", () => {
  it("weekday rows: a close before open is the next morning", () => {
    expect(hoursFromRow({ day: "Fri", open: "3:00 PM", close: "4:00 AM", note: "" })).toEqual({
      day: 5, dateISO: null, openMin: 900, closeMin: 1680, closed: false, note: "",
    });
    expect(hoursFromRow({ day: "Monday", open: "3 PM", close: "1 AM", note: "" })?.closeMin).toBe(1500);
  });

  it("dated rows override one day; 'Closed' closes it", () => {
    expect(hoursFromRow({ day: "20 Dec 2026", open: "12:00 PM", close: "4:00 AM", note: "Tournament" })).toMatchObject({
      day: null, dateISO: "2026-12-20", openMin: 720, closeMin: 1680, note: "Tournament",
    });
    expect(hoursFromRow({ day: "25 Dec 2026", open: "Closed", close: "", note: "" })).toMatchObject({
      dateISO: "2026-12-25", closed: true,
    });
  });

  it("skips rows it can't read", () => {
    expect(hoursFromRow({ day: "", open: "3 PM", close: "1 AM" })).toBeNull();
    expect(hoursFromRow({ day: "Fri,Sat", open: "3 PM", close: "1 AM" })).toBeNull();
    expect(hoursFromRow({ day: "Fri", open: "soon", close: "1 AM" })).toBeNull();
  });
});
