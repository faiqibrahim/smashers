import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "@/lib/config";
import { buildBookingView, durationLabel, tableName, tablesLabel, tableTag } from "@/lib/grid";

const base = { config: DEFAULT_CONFIG, bookings: [], sessionId: "" };
const LIST = DEFAULT_CONFIG.tableList; // 1 = DC203, 2 = Apollo Onyx 2
// 2026-12-08 is a Tuesday (no events); 2026-12-12 a Saturday (Group Training 5–7 PM).
const TUE = "2026-12-08";

describe("tableTag", () => {
  it("zero-pads below 10", () => {
    expect(tableTag(3)).toBe("03");
    expect(tableTag(12)).toBe("12");
  });
});

describe("tableName / tablesLabel", () => {
  it("uses the configured names, falling back to the number", () => {
    expect(tableName(LIST, 1)).toBe("DC203");
    expect(tableName(LIST, 3)).toBe("Table 03");
  });
  it("joins names, or says all tables", () => {
    expect(tablesLabel([2], LIST)).toBe("Apollo Onyx 2");
    expect(tablesLabel([2, 1], LIST)).toBe("Both tables");
    expect(tablesLabel([1], LIST.slice(0, 1))).toBe("DC203");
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
  it("runs the grid from 3 PM to the last booking end, priced by session type", () => {
    const v = buildBookingView({
      ...base,
      dateISO: TUE,
      dow: 2,
      startSlot: 6, // 6:00 PM
      durSlots: 3, // 1 hr 30 min
      selectedTables: [2],
      sessionId: "doubles",
    });
    expect(v.closed).toBe(false);
    expect(v.openMin).toBe(900);
    expect(v.count).toBe(19); // 3 PM – 12:30 AM
    expect(v.rows[0].axisLabel).toBe("3 PM");
    expect(v.rangeLabel).toBe("6:00 PM – 7:30 PM");
    expect(v.activeTables).toEqual([2]);
    expect(v.tableHeads.map((t) => t.label)).toEqual(["DC203", "Apollo Onyx 2"]);
    expect(v.tableHeads[0].size).toBe("15 ft × 28 ft");
    expect(v.tableLabel).toBe("Apollo Onyx 2");
    expect(v.startRate).toBe(1400);
    expect(v.rateLabel).toBe("Doubles");
    expect(v.total).toBe(2100);
    expect(v.noEvents).toBe(true);
  });

  it("defaults to the first session type and sums across tables", () => {
    const v = buildBookingView({ ...base, dateISO: TUE, dow: 2, startSlot: 0, durSlots: 1, selectedTables: [1, 2] });
    expect(v.sessionId).toBe("singles");
    expect(v.total).toBe(1000); // 2 tables × Rs 500 for 30 min
  });

  it("weekends run to 3:30 AM", () => {
    const v = buildBookingView({ ...base, dateISO: "2026-12-11", dow: 5, startSlot: 0, durSlots: 2, selectedTables: [1] });
    expect(v.count).toBe(25);
    expect(v.rows[v.count - 1].axisLabel).toBe("3 AM"); // last slot: 3:00–3:30 AM
  });

  it("clamps a draft that does not fit the day's grid", () => {
    const v = buildBookingView({ ...base, dateISO: TUE, dow: 2, startSlot: 30, durSlots: 4, selectedTables: [1] });
    expect(v.startSlot + v.durSlots).toBe(v.count);
    expect(v.rangeLabel).toBe("10:30 PM – 12:30 AM");
  });

  it("is closed (no grid) on a closed day", () => {
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.hours = cfg.hours.filter((h) => h.day !== 2);
    const v = buildBookingView({ ...base, config: cfg, dateISO: TUE, dow: 2, startSlot: 0, durSlots: 2, selectedTables: [1] });
    expect(v.closed).toBe(true);
    expect(v.rows).toEqual([]);
    expect(v.valid).toBe(false);
    expect(v.warnMsg).toContain("closed");
  });

  it("marks event-held cells and lists the day's events", () => {
    const v = buildBookingView({
      ...base,
      dateISO: "2026-12-12",
      dow: 6, // Saturday — Group Training holds both tables 5–7 PM
      startSlot: 4,
      durSlots: 2,
      selectedTables: [1],
    });
    expect(v.noEvents).toBe(false);
    expect(v.eventsToday.map((e) => e.name)).toEqual(["Group Training"]);
    expect(v.eventsToday[0].tablesLabel).toBe("Both tables");
    const fivePM = v.rows.find((r) => r.slot === 4)!; // 1020 = 5:00 PM
    expect(fivePM.cells[0].state).toBe("event");
    expect(fivePM.cells[0].selectable).toBe(false);
    expect(v.activeTables).toEqual([]);
  });

  it("warns and is invalid when nothing is picked", () => {
    const v = buildBookingView({ ...base, dateISO: TUE, dow: 2, startSlot: 6, durSlots: 2, selectedTables: [] });
    expect(v.valid).toBe(false);
    expect(v.warnMsg).toContain("Tap the highlighted tables");
  });

  it("treats a confirmed overlapping booking as unavailable", () => {
    const booking = {
      id: "b1",
      phone: "0300",
      firstName: "A",
      lastName: "B",
      tables: [2],
      dateISO: TUE,
      startMin: 1080,
      endMin: 1140,
      durLabel: "1 hr",
      session: "singles",
      total: 1000,
      status: "confirmed" as const,
      createdAt: "2026-12-07",
    };
    const v = buildBookingView({
      ...base,
      bookings: [booking],
      dateISO: TUE,
      dow: 2,
      startSlot: 6, // 6:00–7:00 PM overlaps the booking
      durSlots: 2,
      selectedTables: [2],
    });
    expect(v.tableHeads.find((t) => t.table === 2)!.available).toBe(false);
    expect(v.activeTables).toEqual([]);
    const sixPM = v.rows.find((r) => r.slot === 6)!;
    expect(sixPM.cells[1].state).toBe("booked");
  });
});
