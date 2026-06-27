import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG, clone, mergeConfig } from "@/lib/config";

describe("mergeConfig", () => {
  it("returns a clone of defaults for empty / invalid input", () => {
    expect(mergeConfig(null)).toEqual(DEFAULT_CONFIG);
    expect(mergeConfig(undefined)).toEqual(DEFAULT_CONFIG);
    expect(mergeConfig("nonsense")).toEqual(DEFAULT_CONFIG);
    expect(mergeConfig(null)).not.toBe(DEFAULT_CONFIG); // fresh object
  });

  it("overlays saved top-level fields over defaults", () => {
    const merged = mergeConfig({ arena: "My Club", tables: 12 });
    expect(merged.arena).toBe("My Club");
    expect(merged.tables).toBe(12);
    expect(merged.openFrom).toBe(DEFAULT_CONFIG.openFrom); // untouched default
  });

  it("deep-merges pricing fields over defaults", () => {
    const merged = mergeConfig({ pricing: { membership: 8000 } });
    expect(merged.pricing.membership).toBe(8000);
    expect(merged.pricing.defaultRate).toBe(DEFAULT_CONFIG.pricing.defaultRate);
    expect(merged.pricing.coaching).toBe(DEFAULT_CONFIG.pricing.coaching);
    expect(Array.isArray(merged.pricing.rules)).toBe(true);
  });

  it("only backfills defaultRate from legacy offPeak when defaults omit it", () => {
    // Faithful to the design: the default pricing always supplies defaultRate
    // (600), so a saved legacy `offPeak` never wins. Documented in
    // docs/11-observations.md.
    const merged = mergeConfig({ pricing: { offPeak: 500 } });
    expect(merged.pricing.defaultRate).toBe(600);
  });

  it("restores rules/events/maintenance when saved values are not arrays", () => {
    const merged = mergeConfig({
      pricing: { rules: "bad" },
      events: null,
      maintenance: undefined,
    });
    expect(merged.pricing.rules).toEqual(DEFAULT_CONFIG.pricing.rules);
    expect(merged.events).toEqual(DEFAULT_CONFIG.events);
    expect(merged.maintenance).toEqual([]);
  });

  it("merges social partials", () => {
    const merged = mergeConfig({ social: { ig: "https://insta" } });
    expect(merged.social.ig).toBe("https://insta");
    expect(merged.social.fb).toBe(DEFAULT_CONFIG.social.fb);
  });

  it("does not mutate its input or DEFAULT_CONFIG", () => {
    const input = { tables: 3, pricing: { defaultRate: 700 } };
    const snapshot = clone(input);
    mergeConfig(input);
    expect(input).toEqual(snapshot);
    expect(DEFAULT_CONFIG.tables).toBe(8);
  });
});
