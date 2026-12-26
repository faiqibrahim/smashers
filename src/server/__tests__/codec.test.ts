import { describe, it, expect } from "vitest";
import {
  uniqueEventIds,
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
  maintenanceFromRow,
  registrationFromRow,
  registrationToRow,
  customerFromRow,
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

  it("an optional table photo: a Drive link or an Images id; blank or unknown = no photo", () => {
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
    const cfg = configFromTabs({
      settings: [], rates: [], hours: [], events: [], maintenance: [],
      images: [{ id: "dc", link: `https://drive.google.com/file/d/${id}/view`, group: "tables" }],
      tables: [
        { table: "", name: "DC203", size: "", image: "dc" },
        { table: "", name: "Onyx", size: "", image: `https://drive.google.com/file/d/${id}/view` },
        { table: "", name: "Plain", size: "", image: "" },
        { table: "", name: "Typo", size: "", image: "no-such-photo" },
      ],
    });
    expect(cfg.tableList.map((t) => t.image)).toEqual([`/api/images/${id}`, `/api/images/${id}`, undefined, undefined]);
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

describe("Maintenance (closures) rows", () => {
  it("reads tables / date / time range, with blanks meaning all / every day / whole day", () => {
    expect(maintenanceFromRow({ id: "m1", tables: "1", date: "20 Dec 2026", start: "6:00 PM", end: "8 PM", note: "Net" }))
      .toEqual({ id: "m1", tables: [1], dateISO: "2026-12-20", startMin: 1080, endMin: 1200, note: "Net" });
    expect(maintenanceFromRow({ id: "m2", tables: "", date: "", start: "", end: "", note: "" }))
      .toMatchObject({ tables: [], dateISO: null, startMin: null, endMin: null });
    expect(maintenanceFromRow({ id: "m3", tables: "All", date: "" })?.tables).toEqual([]);
    expect(maintenanceFromRow({ id: "m4", tables: "1, 2" })?.tables).toEqual([1, 2]);
    // Past midnight: 11 PM – 1 AM.
    expect(maintenanceFromRow({ id: "m5", start: "11:00 PM", end: "1:00 AM" })).toMatchObject({ startMin: 1380, endMin: 1500 });
  });

  it("still reads the old single `table` column; skips unreadable rows", () => {
    expect(maintenanceFromRow({ id: "m1", table: "2", date: "" })?.tables).toEqual([2]);
    expect(maintenanceFromRow({ id: "", tables: "1" })).toBeNull();
    expect(maintenanceFromRow({ id: "m1", tables: "T1" })).toBeNull();
    expect(maintenanceFromRow({ id: "m1", tables: "1", date: "someday" })).toBeNull();
  });

  it("round-trips through configToTabs", () => {
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.maintenance = [
      { id: "m1", tables: [1], dateISO: "2026-12-20", startMin: 1080, endMin: 1200, note: "Net" },
      { id: "m2", tables: [], dateISO: null, startMin: null, endMin: null, note: "" },
    ];
    const back = configFromTabs({ ...configToTabs(cfg) });
    expect(back.maintenance).toEqual(cfg.maintenance);
  });
});

describe("business-info settings", () => {
  const settings = (rows: [string, string][]) =>
    configFromTabs({ ...configToTabs(DEFAULT_CONFIG), settings: rows.map(([key, value]) => ({ key, value })) });

  it("defaults to the club's official details", () => {
    const c = settings([]);
    expect(c.arena).toBe("Smashers Table Tennis Club");
    expect(c.contactPhone).toBe("+92 370 7350426");
    expect(c.social).toMatchObject({ yt: "https://youtube.com/@smashers_tt", wa: "https://wa.me/923707350426" });
    expect(c.mapsUrl).toContain("maps.app.goo.gl");
    expect(c.googleRating).toBeNull();
    expect(c.closingBuffer).toBe(0);
  });

  it("reads the rating numbers; blank or '#' hides links / email", () => {
    const c = settings([
      ["googleRating", "4.8"], ["googleReviews", "1,057"], ["fb", "#"], ["yt", ""], ["contactEmail", ""],
    ]);
    expect(c.googleRating).toBe(4.8);
    expect(c.googleReviews).toBe(1057);
    expect(c.social.fb).toBe("");
    expect(c.social.yt).toBe("");
    expect(c.social.ig).toContain("instagram.com");
    expect(c.contactEmail).toBe("");
    expect(settings([["googleRating", ""]]).googleRating).toBeNull();
  });
});

describe("events: fee + status", () => {
  const events = (rows: Record<string, string>[]) =>
    configFromTabs({ ...configToTabs(DEFAULT_CONFIG), events: rows }).events;
  const row = { id: "x", title: "X", start: "5 PM", end: "7 PM", days: "Sat" };

  it("reads the per-day fee and hides cancelled events", () => {
    expect(events([{ ...row, fee: "2,500" }])[0].fee).toBe(2500);
    expect(events([{ ...row, fee: "" }])[0].fee).toBe(0);
    expect(events([{ ...row, status: "Cancelled" }])).toEqual([]);
    expect(events([{ ...row, status: "active" }])).toHaveLength(1);
  });
});

describe("registrations + customers rows", () => {
  it("registrations carry dates and total", () => {
    const r = registrationFromRow({ id: "r1", eventId: "gt", phone: "3001234567", dates: "2026-12-06, 6 Dec 2026,2026-12-05", total: "5000" });
    expect(r).toMatchObject({ dates: ["2026-12-05", "2026-12-06"], total: 5000, phone: "03001234567" });
    expect(registrationToRow(r!)).toMatchObject({ dates: "2026-12-05,2026-12-06", total: "5000" });
    const legacy = registrationFromRow({ id: "r2", eventId: "gt" });
    expect(legacy?.dates).toBeUndefined();
    expect(registrationToRow(legacy!)).toMatchObject({ dates: "", total: "" });
  });

  it("customers without the new columns still parse", () => {
    expect(customerFromRow({ phone: "03001234567", firstName: "A", lastName: "B", passwordHash: "h" }))
      .toMatchObject({ email: "", resetHash: "", resetAttempts: 0, resetSent: [] });
  });
});

describe("Deals / Plans / customer discount columns", () => {
  it("parses a deal row forgivingly; blank active = on; no discount = skipped", async () => {
    const { dealFromRow } = await import("@/server/codec");
    const d = dealFromRow({
      id: "", name: "Happy hour", code: "", percent: "20%", appliesTo: "Bookings", days: "Mon, Tue",
      start: "3 PM", end: "6 PM", from: "1 Dec 2026", to: "31/12/2026", phones: "+92 300 1234567", active: "",
    });
    expect(d).toMatchObject({
      id: "Happy hour", percent: 20, amount: 0, appliesTo: "bookings", days: [1, 2], startMin: 900, endMin: 1080,
      from: "2026-12-01", to: "2026-12-31", phones: ["03001234567"], active: true,
    });
    expect(dealFromRow({ name: "Nothing off", percent: "" })).toBeNull();
    expect(dealFromRow({ code: "x10", amount: "Rs 500", active: "no" })).toMatchObject({ code: "X10", amount: 500, active: false, appliesTo: "all" });
  });

  it("plans and customer columns", async () => {
    const { planFromRow, customerFromRow, customerToRow } = await import("@/server/codec");
    expect(planFromRow({ name: "Gold Member", price: "6,000", discount: "15", active: "TRUE" })).toEqual({
      id: "gold-member", name: "Gold Member", price: 6000, period: "month", desc: "", discount: 15, eventDiscount: 0, active: true,
    });
    const c = customerFromRow({ phone: "03001234567", firstName: "A", lastName: "B", discount: "10%", plan: "Gold", planUntil: "31 Dec 2026", account: "A B" })!;
    expect(c).toMatchObject({ discount: 10, plan: "gold", planUntil: "2026-12-31", account: "A B" });
    expect(customerToRow(c)).toMatchObject({ discount: "10", plan: "gold", planUntil: "31 Dec 2026", account: "A B" });
  });
});

describe("uniqueEventIds", () => {
  it("a copied Events row with the same id gets its own id; the first keeps it", () => {
    const out = uniqueEventIds([{ id: "ranking-league" }, { id: "ranking-league" }, { id: "gt" }, { id: "ranking-league" }]);
    expect(out.map((e) => e.id)).toEqual(["ranking-league", "ranking-league-2", "gt", "ranking-league-3"]);
  });
});
