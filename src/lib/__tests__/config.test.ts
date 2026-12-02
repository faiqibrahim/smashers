import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG, clone, mergeConfig } from "@/lib/config";

describe("DEFAULT_CONFIG", () => {
  it("carries the client's tables, session prices and hours", () => {
    expect(DEFAULT_CONFIG.tableList.map((t) => t.name)).toEqual(["DC203", "Apollo Onyx 2"]);
    expect(DEFAULT_CONFIG.tables).toBe(2);
    expect(DEFAULT_CONFIG.pricing.sessions.map((s) => s.price)).toEqual([1000, 1400, 1200]);
    const mon = DEFAULT_CONFIG.hours.find((h) => h.day === 1)!;
    const fri = DEFAULT_CONFIG.hours.find((h) => h.day === 5)!;
    expect([mon.openMin, mon.closeMin]).toEqual([900, 1500]); // 3 PM – 1 AM
    expect([fri.openMin, fri.closeMin]).toEqual([900, 1680]); // 3 PM – 4 AM
    expect(DEFAULT_CONFIG.closingBuffer).toBe(30);
    expect(DEFAULT_CONFIG.staffPass).toBe(""); // never ship a passcode to the client
  });
});

describe("mergeConfig", () => {
  it("returns a clone of defaults for empty / invalid input", () => {
    expect(mergeConfig(null)).toEqual(DEFAULT_CONFIG);
    expect(mergeConfig(undefined)).toEqual(DEFAULT_CONFIG);
    expect(mergeConfig("nonsense")).toEqual(DEFAULT_CONFIG);
    expect(mergeConfig(null)).not.toBe(DEFAULT_CONFIG); // fresh object
  });

  it("overlays saved top-level fields over defaults", () => {
    const merged = mergeConfig({ arena: "My Club", closingBuffer: 0 });
    expect(merged.arena).toBe("My Club");
    expect(merged.closingBuffer).toBe(0);
    expect(merged.hours).toEqual(DEFAULT_CONFIG.hours); // untouched default
  });

  it("derives the table count from the table list", () => {
    const merged = mergeConfig({
      tables: 8,
      tableList: [{ number: 1, name: "A", size: "" }, { number: 2, name: "B", size: "" }, { number: 3, name: "C", size: "" }],
    });
    expect(merged.tables).toBe(3);
  });

  it("falls back to the default sessions / tables / hours when missing or empty", () => {
    const merged = mergeConfig({ pricing: { sessions: [] }, tableList: [], hours: "bad" });
    expect(merged.pricing.sessions).toEqual(DEFAULT_CONFIG.pricing.sessions);
    expect(merged.tableList).toEqual(DEFAULT_CONFIG.tableList);
    expect(merged.hours).toEqual(DEFAULT_CONFIG.hours);
  });

  it("drops legacy pricing and fixed-hours fields from old saved configs", () => {
    const merged = mergeConfig({
      pricing: { defaultRate: 600, membership: 7500, rules: [] },
      openFrom: 9,
      openTo: 25,
      hoursWeekday: "9AM – 11PM",
    }) as unknown as Record<string, unknown>;
    expect(Object.keys(merged.pricing as object)).toEqual(["sessions"]);
    expect(merged.openFrom).toBeUndefined();
    expect(merged.hoursWeekday).toBeUndefined();
  });

  it("restores events/maintenance when saved values are not arrays", () => {
    const merged = mergeConfig({ events: null, maintenance: undefined });
    expect(merged.events).toEqual(DEFAULT_CONFIG.events);
    expect(merged.maintenance).toEqual([]);
  });

  it("merges social partials", () => {
    const merged = mergeConfig({ social: { ig: "https://insta" } });
    expect(merged.social.ig).toBe("https://insta");
    expect(merged.social.fb).toBe(DEFAULT_CONFIG.social.fb);
  });

  it("does not mutate its input or DEFAULT_CONFIG", () => {
    const input = { pricing: { sessions: [{ id: "x", label: "X", price: 1 }] } };
    const snapshot = clone(input);
    mergeConfig(input);
    expect(input).toEqual(snapshot);
    expect(DEFAULT_CONFIG.pricing.sessions).toHaveLength(3);
  });
});
