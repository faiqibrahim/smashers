import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "@/lib/config";
import { buildBookingView, clampDraft, durationLabel, tableName, tablesLabel, tableTag } from "@/lib/grid";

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
      startOffset: 180, // 6:00 PM
      durSlots: 3, // 1 hr 30 min
      selectedTables: [2],
      sessionId: "doubles",
    });
    expect(v.closed).toBe(false);
    expect(v.openMin).toBe(900);
    expect(v.count).toBe(20); // 3 PM – 1 AM (bookings may end at closing)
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
    const v = buildBookingView({ ...base, dateISO: TUE, dow: 2, startOffset: 0, durSlots: 1, selectedTables: [1, 2] });
    expect(v.sessionId).toBe("singles");
    expect(v.total).toBe(1000); // 2 tables × Rs 500 for 30 min
  });

  it("weekends run to 4 AM", () => {
    const v = buildBookingView({ ...base, dateISO: "2026-12-11", dow: 5, startOffset: 0, durSlots: 2, selectedTables: [1] });
    expect(v.count).toBe(26);
    expect(v.rows[v.count - 2].axisLabel).toBe("3 AM"); // last slot: 3:30–4:00 AM
  });

  it("clamps a draft that does not fit the day's grid", () => {
    const v = buildBookingView({ ...base, dateISO: TUE, dow: 2, startOffset: 900, durSlots: 4, selectedTables: [1] });
    expect(v.startSlot + v.durSlots).toBe(v.count);
    expect(v.rangeLabel).toBe("11:00 PM – 1:00 AM");
  });

  it("is closed (no grid) on a closed day", () => {
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.hours = cfg.hours.filter((h) => h.day !== 2);
    const v = buildBookingView({ ...base, config: cfg, dateISO: TUE, dow: 2, startOffset: 0, durSlots: 2, selectedTables: [1] });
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
      startOffset: 120,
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
    const v = buildBookingView({ ...base, dateISO: TUE, dow: 2, startOffset: 180, durSlots: 2, selectedTables: [] });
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
      startOffset: 180, // 6:00–7:00 PM overlaps the booking
      durSlots: 2,
      selectedTables: [2],
    });
    expect(v.tableHeads.find((t) => t.table === 2)!.available).toBe(false);
    expect(v.activeTables).toEqual([]);
    const sixPM = v.rows.find((r) => r.slot === 6)!;
    expect(sixPM.cells[1].state).toBe("booked");
  });
});

describe("flexible start times", () => {
  const booking = (startMin: number, endMin: number) => ({
    id: "b1",
    phone: "0300",
    firstName: "A",
    lastName: "B",
    tables: [1],
    dateISO: TUE,
    startMin,
    endMin,
    durLabel: "",
    session: "singles",
    total: 0,
    status: "confirmed" as const,
  });

  it("starts at any minute and prices by duration (6:06 PM, 1 hr 30 min of Doubles)", () => {
    const v = buildBookingView({
      ...base,
      dateISO: TUE,
      dow: 2,
      startOffset: 186, // 3 PM + 3 h 6 min = 6:06 PM
      durSlots: 3,
      selectedTables: [1],
      sessionId: "doubles",
    });
    expect(v.startMin).toBe(1086);
    expect(v.endMin).toBe(1176);
    expect(v.rangeLabel).toBe("6:06 PM – 7:36 PM");
    expect(v.total).toBe(2100);
    expect(v.startSlot).toBe(6); // the 6:00 PM row holds the start
    // Rows 6:00, 6:30, 7:00, 7:30 are all touched by the booking.
    const picked = v.rows.filter((r) => r.cells[0].state === "picked").map((r) => r.slot);
    expect(picked).toEqual([6, 7, 8, 9]);
  });

  it("shows a cell as booked when a booking covers only part of it", () => {
    const v = buildBookingView({
      ...base,
      bookings: [booking(1086, 1146)], // 6:06–7:06 PM
      dateISO: TUE,
      dow: 2,
      startOffset: 0,
      durSlots: 1,
      selectedTables: [2],
    });
    const states = v.rows.slice(5, 10).map((r) => r.cells[0].state);
    // 5:30 open · 6:00 booked · 6:30 booked · 7:00 booked (7:00–7:06) · 7:30 open
    expect(states).toEqual(["open", "booked", "booked", "booked", "open"]);
  });

  it("a start right after another booking ends is free (exact overlap)", () => {
    const v = buildBookingView({
      ...base,
      bookings: [booking(1080, 1146)], // until 7:06 PM
      dateISO: TUE,
      dow: 2,
      startOffset: 246, // 7:06 PM
      durSlots: 2,
      selectedTables: [1],
    });
    expect(v.activeTables).toEqual([1]);
  });

  it("the last booking may end exactly at closing", () => {
    const v = buildBookingView({ ...base, dateISO: TUE, dow: 2, startOffset: 540, durSlots: 2, selectedTables: [1] });
    expect(v.rangeLabel).toBe("12:00 AM – 1:00 AM");
    expect(v.valid).toBe(true);
  });

  it("clampDraft keeps the booking inside the day", () => {
    expect(clampDraft(186, 3, 600)).toEqual({ startOffset: 186, durSlots: 3 });
    expect(clampDraft(590, 2, 600)).toEqual({ startOffset: 540, durSlots: 2 });
    expect(clampDraft(-20, 0, 600)).toEqual({ startOffset: 0, durSlots: 1 });
    expect(clampDraft(0, 40, 600)).toEqual({ startOffset: 0, durSlots: 20 });
  });

  it("marks closures with their range and note", () => {
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.maintenance = [{ id: "m1", tables: [1], dateISO: TUE, startMin: 1080, endMin: 1200, note: "Re-netting" }];
    const v = buildBookingView({ ...base, config: cfg, dateISO: TUE, dow: 2, startOffset: 180, durSlots: 2, selectedTables: [1, 2] });
    const six = v.rows.find((r) => r.slot === 6)!;
    expect(six.cells[0].state).toBe("maintenance");
    expect(six.cells[0].title).toBe("Closed · 6:00 PM–8:00 PM · Re-netting");
    expect(six.cells[1].state).not.toBe("maintenance");
    expect(v.rows.find((r) => r.slot === 10)!.cells[0].state).not.toBe("maintenance"); // 8 PM: open again
    expect(v.activeTables).toEqual([2]);
    expect(v.eventsToday).toEqual([
      { name: "Closed · Re-netting", color: "#8a8a93", range: "6:00 PM – 8:00 PM", tablesLabel: "DC203" },
    ]);
    expect(v.freeNote).toBe("1 closure");
  });
});

describe("booking chart bars", () => {
  const b = {
    id: "b1", phone: "03001234567", firstName: "Ali", lastName: "Khan", tables: [1, 2], dateISO: TUE,
    startMin: 1086, endMin: 1176, durLabel: "1 hr 30 min", session: "doubles", total: 4200, status: "confirmed" as const,
  };
  const draft = { dateISO: TUE, dow: 2 as const, startOffset: 0, durSlots: 2, selectedTables: [] };

  it("spans the exact minutes on each table; everyone sees who booked it + the time (no phone)", () => {
    const v = buildBookingView({ ...base, ...draft, bookings: [b] });
    const bars = v.bars.filter((x) => x.kind === "booking");
    expect(bars.map((x) => x.table)).toEqual([1, 2]);
    expect(bars[0]).toMatchObject({ offsetMin: 1086 - 900, lengthMin: 90, label: "Ali Khan", detail: "6:06 PM–7:36 PM" });
    expect(JSON.stringify(v.bars)).not.toContain("0300");
    const anon = buildBookingView({ ...base, ...draft, bookings: [{ ...b, firstName: "", lastName: "" }] });
    expect(anon.bars[0].label).toBe("Booked");
  });

  it("staff see names (and phone on hover); the customer sees their own as 'You'", () => {
    const staff = buildBookingView({ ...base, ...draft, bookings: [b], viewer: { phone: null, staff: true } });
    expect(staff.bars[0]).toMatchObject({ kind: "booking", label: "Ali Khan", detail: "6:06 PM–7:36 PM · Doubles" });
    expect(staff.bars[0].title).toContain("03001234567");
    const own = buildBookingView({ ...base, ...draft, bookings: [b], viewer: { phone: "03001234567", staff: false } });
    expect(own.bars[0]).toMatchObject({ kind: "mine", label: "You" });
    expect(own.bars[0].title).toContain("You · Ali Khan");
    const cancelled = buildBookingView({ ...base, ...draft, bookings: [{ ...b, status: "cancelled" as const }] });
    expect(cancelled.bars).toEqual([]);
  });

  it("events and closures get bars too, clipped to the grid", () => {
    const cfg = {
      ...DEFAULT_CONFIG,
      maintenance: [{ id: "m1", tables: [2], dateISO: TUE, startMin: null, endMin: null, note: "Re-netting" }],
    };
    const v = buildBookingView({ ...base, ...draft, config: cfg });
    expect(v.bars).toEqual([
      expect.objectContaining({ kind: "closed", table: 2, offsetMin: 0, lengthMin: 600, detail: "All day · Re-netting" }),
    ]);
    const sat = buildBookingView({ ...base, ...draft, dateISO: "2026-12-12", dow: 6 });
    expect(sat.bars.filter((x) => x.kind === "event").map((x) => [x.table, x.offsetMin, x.lengthMin])).toEqual([
      [1, 120, 120],
      [2, 120, 120],
    ]);
  });
});
