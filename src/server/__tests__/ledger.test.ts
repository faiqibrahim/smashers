import { describe, it, expect } from "vitest";
import { createSheetsLedger, headingRows, journalTab, journalYear, templateJournal, type Voucher } from "@/server/ledger";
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

describe("financial years", () => {
  it("30 June goes to the year that started last July; 1 July to the new one", () => {
    expect(journalTab("2027-06-30")).toBe("General Entries 2026- 2027");
    expect(journalTab("2027-07-01")).toBe("General Entries 2027- 2028");
  });

  it("recognises the journal tabs and picks the previous year as the template", () => {
    expect(journalYear("General Entries 2026- 2027")).toBe(2026);
    expect(journalYear("General Entries 2026-2027")).toBe(2026);
    expect(journalYear("Chart of Accounts")).toBeNull();
    const titles = ["Chart of Accounts", "General Entries 2025- 2026", "General Entries 2026- 2027"];
    expect(templateJournal(titles, "General Entries 2027- 2028")).toBe("General Entries 2026- 2027");
  });

  it("keeps the heading rows above the first voucher number", () => {
    expect(headingRows([["Smashers"], ["Date", "V. Type", "V. No.", "Account"], ["2026-07-01", "SJV", 1, "Ali"]])).toBe(2);
  });

  it("the first entry of a new year creates its tab from last year's (headings kept, entries emptied), numbering from 1", async () => {
    const old = "General Entries 2026- 2027";
    const fresh = "General Entries 2027- 2028";
    const tabs = new Map<string, (string | number)[][]>([
      [old, [["Date", "V. Type", "V. No.", "Account"], ["2027-06-30", "SJV", 4180, "Ali"]]],
    ]);
    const requests: unknown[] = [];
    const client: SheetsClient = {
      async api<T>(path: string, init: RequestInit = {}): Promise<T> {
        if (path.startsWith("?fields")) {
          return {
            sheets: [...tabs.keys()].map((title, i) => ({
              properties: { sheetId: 10 + i, title, index: i, gridProperties: { rowCount: 500, columnCount: 9 } },
            })),
          } as T;
        }
        if (path === ":batchUpdate") {
          const body = JSON.parse(String(init.body));
          requests.push(...body.requests);
          const dup = body.requests[0]?.duplicateSheet;
          if (dup) {
            tabs.set(dup.newSheetName, tabs.get(old)!.map((r) => [...r]));
            return { replies: [{ duplicateSheet: { properties: { sheetId: 99 } } }] } as T;
          }
          if (body.requests[0]?.updateCells) tabs.set(fresh, tabs.get(fresh)!.slice(0, 1)); // values cleared below row 1
          return {} as T;
        }
        const a1 = decodeURIComponent(path.slice("/values/".length).split("?")[0]);
        const [, tab, first, last] = /^'(.+)'!B(\d+)(?::[EH](\d+)?)?$/.exec(a1)!;
        const rows = tabs.get(tab)!;
        if (init.method === "PUT") {
          JSON.parse(String(init.body)).values.forEach((v: (string | number)[], i: number) => (rows[Number(first) - 1 + i] = v));
          return {} as T;
        }
        return { values: rows.slice(Number(first) - 1, last ? Number(last) : undefined).map((r) => r.slice(0, 7)) } as T;
      },
    };
    const nos = await createSheetsLedger(client).post([{ ...sale(1), dateISO: "2027-07-01" }]);
    expect(nos).toEqual([1]);
    expect(requests[0]).toMatchObject({ duplicateSheet: { sourceSheetId: 10, insertSheetIndex: 1, newSheetName: fresh } });
    expect(requests[1]).toMatchObject({ updateCells: { range: { sheetId: 99, startRowIndex: 1, endRowIndex: 500 }, fields: "userEnteredValue,note" } });
    expect(tabs.get(fresh)!.map((r) => r[2])).toEqual(["V. No.", 1, 1]);
    expect(tabs.get(old)).toHaveLength(2); // last year untouched
  });
});
