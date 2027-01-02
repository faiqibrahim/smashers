import { describe, expect, it } from "vitest";
import { emParts, TEXT_DEFAULTS, textFor, textsFromRows } from "@/lib/texts";
import { configFromTabs } from "@/server/codec";

describe("site texts (Texts tab)", () => {
  it("missing row → default; the owner's text wins; blank hides only what may be hidden", () => {
    expect(textFor(undefined, "rates.title")).toBe(TEXT_DEFAULTS["rates.title"].text);
    expect(textFor({ "rates.title": "  Our *prices* " }, "rates.title")).toBe("Our *prices*");
    expect(textFor({ "rates.sub": "" }, "rates.sub")).toBe("");
    expect(textFor({ "rates.title": " " }, "rates.title")).toBe(TEXT_DEFAULTS["rates.title"].text);
  });

  it("*word* → orange parts", () => {
    expect(emParts("Grab your *table*")).toEqual([
      { text: "Grab your ", em: false },
      { text: "table", em: true },
    ]);
    expect(emParts("No stars")).toEqual([{ text: "No stars", em: false }]);
  });

  it("rows → map (blank keys skipped, blank text kept as blank); reaches the config", () => {
    const rows = [{ key: "cta.title", text: "Come play" }, { key: "", text: "x" }, { key: "band.1", text: "" }];
    expect(textsFromRows(rows)).toEqual({ "cta.title": "Come play", "band.1": "" });
    const cfg = configFromTabs({ settings: [], rates: [], hours: [], tables: [], events: [], maintenance: [], texts: rows });
    expect(cfg.texts["cta.title"]).toBe("Come play");
  });
});
