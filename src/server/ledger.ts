/**
 * The arena's books, as the app sees them: post vouchers to the yearly
 * "General Entries" journal and add accounts to the "Chart of Accounts" —
 * following the accountant's existing layout (docs/13-sheets-schema.md,
 * "Accounting sync"). Only this module writes the accounting tabs, and only by
 * appending: it never edits or deletes an existing entry.
 *
 * Journal layout (one row per line; a voucher is several rows with one number):
 *   B Date · C V. Type (SJV / BRV / CRV / JV …) · D V. No. · E Account ·
 *   F Debit · G Credit · H Detail / Narration
 * Voucher numbers run on across all types within a financial year (1 July –
 * 30 June), one tab per year: "General Entries 2026- 2027".
 */

import type { SheetsClient } from "./store";

export type VoucherType = "SJV" | "BRV" | "CRV" | "JV";

export interface JournalLine {
  account: string;
  debit?: number;
  credit?: number;
}

export interface Voucher {
  /** Entry date, `YYYY-MM-DD`. */
  dateISO: string;
  type: VoucherType;
  lines: JournalLine[];
  narration: string;
}

export interface Ledger {
  /** Append vouchers (each must balance); returns the voucher numbers given, in order. */
  post(vouchers: Voucher[]): Promise<number[]>;
  /** Every account name in the Chart of Accounts (trimmed). */
  accountNames(): Promise<Set<string>>;
  /** Add an account to the Chart of Accounts. */
  addAccount(name: string, category: string): Promise<void>;
}

/** The financial-year journal tab for a date: July–June, e.g. "General Entries 2026- 2027". */
export function journalTab(dateISO: string): string {
  const [y, m] = dateISO.split("-").map(Number);
  const start = m >= 7 ? y : y - 1;
  return `General Entries ${start}- ${start + 1}`;
}

export const CHART_TAB = "Chart of Accounts";

/** Throws unless debits = credits and every line has an account. */
export function assertBalanced(v: Voucher): void {
  const dr = v.lines.reduce((s, l) => s + (l.debit ?? 0), 0);
  const cr = v.lines.reduce((s, l) => s + (l.credit ?? 0), 0);
  if (!v.lines.length || v.lines.some((l) => !l.account.trim())) {
    throw new Error(`Voucher ${v.type} has a line without an account`);
  }
  if (Math.abs(dr - cr) > 0.001) throw new Error(`Voucher ${v.type} doesn't balance (${dr} ≠ ${cr})`);
}

// ── Google Sheets implementation ──

interface SheetMeta {
  sheets: { properties: { sheetId: number; title: string } }[];
}

export function createSheetsLedger(client: SheetsClient): Ledger {
  const { api } = client;
  const range = (a1: string) => encodeURIComponent(a1);
  let ids: Map<string, number> | null = null;
  // One write at a time from this server: two bookings a second apart must not
  // read the same "last row" / voucher number.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T,>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  async function sheetId(title: string): Promise<number> {
    if (!ids?.has(title)) {
      const meta = await api<SheetMeta>("?fields=sheets.properties(sheetId,title)");
      ids = new Map(meta.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
    }
    const id = ids.get(title);
    if (id == null) throw new Error(`Tab "${title}" not found — create it in the books first`);
    return id;
  }

  /** 1-based number of the last row with a date or an account, and the highest voucher number. */
  async function tail(tab: string): Promise<{ lastRow: number; maxNo: number }> {
    const data = await api<{ values?: unknown[][] }>(
      `/values/${range(`'${tab}'!B1:E`)}?valueRenderOption=UNFORMATTED_VALUE`,
    );
    let lastRow = 0;
    let maxNo = 0;
    (data.values ?? []).forEach((r, i) => {
      const [date, , no, account] = r;
      if (String(date ?? "").trim() || String(account ?? "").trim()) lastRow = i + 1;
      const n = Number(no);
      if (Number.isInteger(n) && n > maxNo) maxNo = n;
    });
    return { lastRow, maxNo };
  }

  return {
    post: (vouchers) => serial(async () => {
      vouchers.forEach(assertBalanced);
      const numbers: number[] = new Array(vouchers.length);
      // Group by financial year (each year is its own tab and number series).
      const byTab = new Map<string, number[]>();
      vouchers.forEach((v, i) => {
        const tab = journalTab(v.dateISO);
        byTab.set(tab, [...(byTab.get(tab) ?? []), i]);
      });
      for (const [tab, idx] of byTab) {
        const gid = await sheetId(tab);
        const { lastRow, maxNo } = await tail(tab);
        const rows: (string | number)[][] = [];
        idx.forEach((i, k) => {
          const v = vouchers[i];
          numbers[i] = maxNo + 1 + k;
          for (const l of v.lines) {
            rows.push([v.dateISO, v.type, numbers[i], l.account, l.debit ?? "", l.credit ?? "", v.narration]);
          }
        });
        const first = lastRow + 1;
        const last = first + rows.length - 1;
        const target = `'${tab}'!B${first}:H${last}`;
        // Never overwrite: the target rows must still be empty (someone may have typed meanwhile).
        const busy = await api<{ values?: unknown[][] }>(`/values/${range(target)}`);
        if ((busy.values ?? []).some((r) => r.some((c) => String(c ?? "").trim()))) {
          throw new Error(`${tab}: rows ${first}–${last} were just filled by someone else — will retry`);
        }
        // USER_ENTERED: the ISO date becomes a real date and amounts numbers, as typed by hand.
        await api(`/values/${range(target)}?valueInputOption=USER_ENTERED`, {
          method: "PUT",
          body: JSON.stringify({ values: rows }),
        });
        // Match the accountant's formatting: copy the previous entry's row format.
        if (first > 1) {
          await api(":batchUpdate", {
            method: "POST",
            body: JSON.stringify({
              requests: [
                {
                  copyPaste: {
                    source: { sheetId: gid, startRowIndex: first - 2, endRowIndex: first - 1, startColumnIndex: 0, endColumnIndex: 8 },
                    destination: { sheetId: gid, startRowIndex: first - 1, endRowIndex: last, startColumnIndex: 0, endColumnIndex: 8 },
                    pasteType: "PASTE_FORMAT",
                  },
                },
              ],
            }),
          });
        }
      }
      return numbers;
    }),

    async accountNames() {
      const data = await api<{ values?: string[][] }>(`/values/${range(`'${CHART_TAB}'!E1:E`)}`);
      return new Set((data.values ?? []).map((r) => String(r[0] ?? "").trim()).filter(Boolean));
    },

    addAccount: (name, category) => serial(async () => {
      const data = await api<{ values?: string[][] }>(`/values/${range(`'${CHART_TAB}'!E1:F`)}`);
      // Re-check inside the queue: two requests may both have seen it missing.
      if ((data.values ?? []).some((r) => String(r[0] ?? "").trim() === name.trim())) return;
      const lastRow = (data.values ?? []).reduce(
        (last, r, i) => (String(r[0] ?? "").trim() ? i + 1 : last),
        0,
      );
      const row = lastRow + 1;
      await api(`/values/${range(`'${CHART_TAB}'!E${row}:F${row}`)}?valueInputOption=RAW`, {
        method: "PUT",
        body: JSON.stringify({ values: [[name, category]] }),
      });
    }),
  };
}

// ── In-memory implementation (tests) ──

export interface MemoryLedger extends Ledger {
  entries: (Voucher & { no: number })[];
  accounts: Map<string, string>;
}

export function createMemoryLedger(accounts: Record<string, string> = {}): MemoryLedger {
  const entries: (Voucher & { no: number })[] = [];
  const acc = new Map(Object.entries(accounts));
  return {
    entries,
    accounts: acc,
    async post(vouchers) {
      vouchers.forEach(assertBalanced);
      return vouchers.map((v) => {
        const tab = journalTab(v.dateISO);
        const no = entries.filter((e) => journalTab(e.dateISO) === tab).length + 1;
        entries.push({ ...v, no });
        return no;
      });
    },
    async accountNames() {
      return new Set(acc.keys());
    },
    async addAccount(name, category) {
      acc.set(name, category);
    },
  };
}
