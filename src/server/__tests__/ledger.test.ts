import { describe, it, expect } from "vitest";
import { createSheetsLedger, type Voucher } from "@/server/ledger";
import type { SheetsClient } from "@/server/store";

/** A tiny fake of the Sheets values API over one journal tab (columns B–H), with latency. */
function fakeSheets(existing: (string | number)[][]) {
  const rows = existing.map((r) => [...r]);
  const tab = "General Entries 2026- 2027";
  const client: SheetsClient = {
    async api<T>(path: string, init: RequestInit = {}): Promise<T> {
      await new Promise((r) => setTimeout(r, 5));
      if (path.startsWith("?fields")) return { sheets: [{ properties: { sheetId: 7, title: tab } }] } as T;
      if (path === ":batchUpdate") return {} as T;
      const a1 = decodeURIComponent(path.slice("/values/".length).split("?")[0]);
      const m = /!B(\d+)(?::H(\d+))?$/.exec(a1) ?? /!B1:E$/.exec(a1);
      if (init.method === "PUT") {
        const first = Number(m![1]);
        const values = JSON.parse(String(init.body)).values as (string | number)[][];
        values.forEach((v, i) => (rows[first - 1 + i] = v));
        return {} as T;
      }
      if (a1.endsWith("!B1:E")) return { values: rows.map((r) => r.slice(0, 4)) } as T;
      const first = Number(m![1]);
      const last = Number(m![2] ?? m![1]);
      return { values: rows.slice(first - 1, last) } as T;
    },
  };
  return { client, rows };
}

const sale = (n: number): Voucher => ({
  dateISO: "2026-12-07",
  type: "SJV",
  narration: `booking ${n}`,
  lines: [
    { account: "Customer", debit: 1000 },
    { account: "Table 1", credit: 1000 },
  ],
});

describe("Sheets ledger", () => {
  it("appends after the last entry, continuing voucher numbers", async () => {
    const { client, rows } = fakeSheets([
      ["Date", "V. Type", "V. No.", "Account"],
      ["2026-12-01", "CRV", 2691, "Cash"],
    ]);
    const nos = await createSheetsLedger(client).post([sale(1)]);
    expect(nos).toEqual([2692]);
    expect(rows.slice(2).map((r) => [r[1], r[2], r[3]])).toEqual([
      ["SJV", 2692, "Customer"],
      ["SJV", 2692, "Table 1"],
    ]);
  });

  it("two posts at the same moment never overwrite each other", async () => {
    const { client, rows } = fakeSheets([["Date", "V. Type", "V. No.", "Account"], ["2026-12-01", "CRV", 10, "Cash"]]);
    const ledger = createSheetsLedger(client);
    const [a, b] = await Promise.all([ledger.post([sale(1)]), ledger.post([sale(2)])]);
    expect([a[0], b[0]]).toEqual([11, 12]);
    expect(rows.slice(2).map((r) => r[6])).toEqual(["booking 1", "booking 1", "booking 2", "booking 2"]);
  });
});
