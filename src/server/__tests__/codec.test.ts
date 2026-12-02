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
} from "@/server/codec";
import { DEFAULT_CONFIG } from "@/lib/config";
import type { Booking } from "@/types";

describe("scalar parsers tolerate hand-edited cells", () => {
  it("parseTime", () => {
    expect(parseTime("17:00")).toBe(1020);
    expect(parseTime("5:30")).toBe(330);
    expect(parseTime("17:00:00")).toBe(1020); // Sheets duration format
    expect(parseTime("25:00")).toBe(1500); // past midnight
    expect(parseTime("17")).toBe(1020); // bare hour
    expect(parseTime("")).toBeNull();
    expect(parseTime("evening")).toBeNull();
  });

  it("parseNumList / parseDays", () => {
    expect(parseNumList("1, 2,3")).toEqual([1, 2, 3]);
    expect(parseNumList("")).toEqual([]);
    expect(parseDays("Fri,Sat")).toEqual([5, 6]);
    expect(parseDays("friday; SUN")).toEqual([5, 0]);
    expect(parseDays("1,1,2")).toEqual([1, 2]);
  });

  it("parseDate accepts ISO and DD/MM/YYYY", () => {
    expect(parseDate("2026-12-02")).toBe("2026-12-02");
    expect(parseDate("2/12/2026")).toBe("2026-12-02");
    expect(parseDate("")).toBeNull();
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
    players: 4,
    total: 3600,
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

  it("falls back to defaults for missing settings", () => {
    const cfg = configFromTabs({ settings: [{ key: "tables", value: "6" }], rates: [], events: [], maintenance: [] });
    expect(cfg.tables).toBe(6);
    expect(cfg.arena).toBe(DEFAULT_CONFIG.arena);
    expect(cfg.pricing.rules).toEqual([]);
  });
});
