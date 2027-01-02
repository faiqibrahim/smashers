import { describe, expect, it } from "vitest";
import { createSheetsStore, TABS, type SheetsClient } from "@/server/store";

/** A fake Sheets API that records each request (the quota counts requests). */
function fakeApi(tabs: Record<string, string[][]>) {
  const calls: string[] = [];
  const client: SheetsClient = {
    async api<T>(path: string): Promise<T> {
      calls.push(path);
      if (path.startsWith("?fields=sheets")) {
        return { sheets: Object.keys(tabs).map((title) => ({ properties: { title } })) } as T;
      }
      if (path.startsWith("/values:batchGet?")) {
        const names = [...path.matchAll(/ranges=([^&]+)/g)].map((m) => decodeURIComponent(m[1]).replace(/^'|'$/g, ""));
        return { valueRanges: names.map((n) => ({ values: tabs[n] })) } as T;
      }
      throw new Error(`unexpected ${path}`);
    },
  };
  return { client, calls };
}

describe("readMany (one Sheets request for several tabs)", () => {
  it("reads the tabs in one batch, a missing tab as empty, and then serves cached tabs without asking", async () => {
    const { client, calls } = fakeApi({
      Settings: [["key", "value"], ["arena", "Smashers"]],
      Rates: [["id", "label", "price"], ["singles", "Singles", "1000"]],
    });
    const store = createSheetsStore(client);
    const [settings, rates, texts] = await store.readMany([TABS.settings, TABS.rates, TABS.texts]);
    expect(settings.map((r) => r.row)).toEqual([{ key: "arena", value: "Smashers" }]);
    expect(rates[0]).toEqual({ rowNumber: 2, row: { id: "singles", label: "Singles", price: "1000" } });
    expect(texts).toEqual([]); // the sheet has no Texts tab yet
    expect(calls.filter((c) => c.startsWith("/values:batchGet"))).toHaveLength(1);
    expect(calls.find((c) => c.startsWith("/values:batchGet"))).not.toContain("Texts");

    const before = calls.length;
    await store.readMany([TABS.settings, TABS.rates]); // cached (30 s)
    expect(calls.length).toBe(before);
  });
});
