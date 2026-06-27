import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "@/lib/config";
import { buildBookingView, durationLabel, tablesLabel, tableTag } from "@/lib/grid";

const base = { config: DEFAULT_CONFIG, bookings: [] };

describe("tableTag", () => {
  it("zero-pads below 10", () => {
    expect(tableTag(3)).toBe("03");
    expect(tableTag(12)).toBe("12");
  });
});

describe("tablesLabel", () => {
  it("formats single / contiguous / list / all", () => {
    expect(tablesLabel([3], 8)).toBe("Table 03");
    expect(tablesLabel([1, 2, 3], 8)).toBe("Tables 01–03");
    expect(tablesLabel([1, 3, 5], 8)).toBe("Tables 01, 03, 05");
    expect(tablesLabel([1, 2, 3, 4, 5, 6, 7, 8], 8)).toBe("All 8 tables");
  });
});

describe("durationLabel", () => {
  it("formats slot counts as hr/min", () => {
    expect(durationLabel(1)).toBe("30 min");
    expect(durationLabel(2)).toBe("1 hr");
    expect(durationLabel(3)).toBe("1 hr 30 min");
    expect(durationLabel(4)).toBe("2 hr");
  });
});

describe("buildBookingView", () => {
  it("prices the default 6 PM peak selection", () => {
    const v = buildBookingView({
      ...base,
      dateISO: "2026-06-30",
      dow: 2, // Tuesday — no events
      startSlot: 18, // 6:00 PM
      durSlots: 2, // 1 hr
      selectedTables: [6],
    });
    expect(v.count).toBe(32);
    expect(v.rangeLabel).toBe("6:00 PM – 7:00 PM");
    expect(v.durLabel).toBe("1 hr");
    expect(v.activeTables).toEqual([6]);
    expect(v.valid).toBe(true);
    expect(v.startRate).toBe(900); // peak rule 1020–1500
    expect(v.total).toBe(900);
    expect(v.rateLabel).toBe("Peak evenings");
    expect(v.noEvents).toBe(true);
    expect(v.freeNote).toBe("All tables open");
  });

  it("marks event-held cells and lists the day's events", () => {
    const v = buildBookingView({
      ...base,
      dateISO: "2026-07-03",
      dow: 5, // Friday — "Friday Night Smash" holds all tables 7–10 PM
      startSlot: 18,
      durSlots: 2,
      selectedTables: [6],
    });
    expect(v.noEvents).toBe(false);
    expect(v.eventsToday.map((e) => e.name)).toContain("Friday Night Smash");
    const sevenPM = v.rows.find((r) => r.slot === 20)!; // 1140 = 7:00 PM
    expect(sevenPM.cells[0].state).toBe("event");
    expect(sevenPM.cells[0].color).toBe("#ff5e1a");
    expect(sevenPM.cells[0].selectable).toBe(false);
  });

  it("warns and is invalid when nothing is picked", () => {
    const v = buildBookingView({
      ...base,
      dateISO: "2026-06-30",
      dow: 2,
      startSlot: 18,
      durSlots: 2,
      selectedTables: [],
    });
    expect(v.valid).toBe(false);
    expect(v.warnMsg).toContain("Tap the highlighted tables");
  });

  it("treats a confirmed overlapping booking as unavailable", () => {
    const booking = {
      id: "b1",
      phone: "0300",
      firstName: "A",
      lastName: "B",
      tables: [6],
      dateISO: "2026-06-30",
      startMin: 1080,
      endMin: 1140,
      durLabel: "1 hr",
      players: 2,
      total: 900,
      status: "confirmed" as const,
      createdAt: "2026-06-29",
    };
    const v = buildBookingView({
      config: DEFAULT_CONFIG,
      bookings: [booking],
      dateISO: "2026-06-30",
      dow: 2,
      startSlot: 18, // 6:00–7:00 PM overlaps the booking
      durSlots: 2,
      selectedTables: [6],
    });
    expect(v.tableHeads.find((t) => t.table === 6)!.available).toBe(false);
    expect(v.activeTables).toEqual([]);
    const sixPM = v.rows.find((r) => r.slot === 18)!;
    expect(sixPM.cells[5].state).toBe("booked"); // table 6 (index 5)
  });
});
