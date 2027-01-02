import { describe, expect, it } from "vitest";
import { createSheetsStore, type SheetsClient } from "../store";

/** A fake Sheets API: counts reads, holds a Bookings tab. */
function fakeSheet() {
  const values: string[][] = [["id", "name"], ["b1", "Ali"]];
  let reads = 0;
  const client = {
    api: async (path: string, init?: { method?: string; body?: string }) => {
      if (!init?.method) {
        reads++;
        await new Promise((r) => setTimeout(r, 5));
        return { values: values.map((r) => [...r]) };
      }
      if (path.includes(":append")) values.push(...(JSON.parse(init.body ?? "{}").values as string[][]));
      return {};
    },
  } as unknown as SheetsClient;
  return { client, reads: () => reads };
}

describe("Sheets store — shared bookings reads (maxAgeMs)", () => {
  it("visitors asking at the same moment share one sheet read, and a recent copy is reused", async () => {
    const { client, reads } = fakeSheet();
    const store = createSheetsStore(client);
    const all = await Promise.all(Array.from({ length: 20 }, () => store.read("Bookings", { maxAgeMs: 4000 })));
    expect(reads()).toBe(1);
    expect(all.every((r) => r.length === 1)).toBe(true);
    await store.read("Bookings", { maxAgeMs: 4000 });
    expect(reads()).toBe(1);
  });

  it("a write drops the shared copy; fresh reads always ask the sheet", async () => {
    const { client, reads } = fakeSheet();
    const store = createSheetsStore(client);
    await store.read("Bookings", { maxAgeMs: 4000 });
    await store.append("Bookings", { id: "b2", name: "Sara" });
    const after = await store.read("Bookings", { maxAgeMs: 4000 });
    expect(after.map((r) => r.row.id)).toEqual(["b1", "b2"]);
    const before = reads();
    await store.read("Bookings", { fresh: true });
    expect(reads()).toBe(before + 1);
  });
});
