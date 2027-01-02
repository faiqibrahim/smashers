/**
 * Tabular storage the backend service runs on. `createSheetsStore` talks to the
 * Google Sheets REST API as a service account; `createMemoryStore` backs unit
 * tests. Rows are `Record<header, string>` matched **by header name**, so staff
 * may reorder columns (docs/13-sheets-schema.md).
 */

import { createSign } from "node:crypto";
import type { Row } from "./codec";

export const TABS = {
  bookings: "Bookings",
  customers: "Customers",
  registrations: "Registrations",
  events: "Events",
  rates: "Rates",
  hours: "Hours",
  tables: "Tables",
  maintenance: "Maintenance",
  settings: "Settings",
  plans: "Plans",
  deals: "Deals",
  images: "Images",
  texts: "Texts",
  leagues: "Leagues",
  leagueResults: "League Results",
} as const;
export type TabName = (typeof TABS)[keyof typeof TABS];

/** A data row plus its 1-based sheet row number (header is row 1). */
export interface StoredRow {
  rowNumber: number;
  row: Row;
}

export interface TableStore {
  /**
   * `fresh`: always ask the sheet. `maxAgeMs`: a copy up to that old is fine, and
   * visitors asking at the same moment share one sheet read (busy times — the
   * public bookings list, client 2026-12-28). Never use `maxAgeMs` before a write.
   */
  read(tab: TabName, opts?: { fresh?: boolean; maxAgeMs?: number }): Promise<StoredRow[]>;
  /**
   * Several tabs in **one** Sheets request (cached ones skipped); a tab the sheet
   * doesn't have reads as empty. The config needs 9 tabs: 9 reads → 1 (the Sheets
   * quota is 60 reads a minute for the app's Google account — local, staging and
   * production share it; 2027-01-02 it ran out and pages failed).
   */
  readMany(tabs: TabName[], opts?: { fresh?: boolean }): Promise<StoredRow[][]>;
  append(tab: TabName, row: Row): Promise<void>;
  update(tab: TabName, rowNumber: number, row: Row): Promise<void>;
  /** Replace every data row (keeps the header row). */
  replaceAll(tab: TabName, rows: Row[]): Promise<void>;
}

// ── Google Sheets implementation ──

export interface SheetsCredentials {
  sheetId: string;
  clientEmail: string;
  /** PEM; literal `\n` sequences (as stored in env vars) are accepted. */
  privateKey: string;
}

/** Tabs that change rarely: cached briefly to stay under the Sheets read quota. */
const CACHED_TABS = new Set<TabName>([
  TABS.events, TABS.rates, TABS.hours, TABS.tables, TABS.maintenance, TABS.settings,
  TABS.plans, TABS.deals, TABS.images, TABS.leagues, TABS.leagueResults, TABS.texts,
]);
const CACHE_MS = 30_000;

/** Authenticated Sheets REST calls for one spreadsheet (shared by the store and the ledger). */
export interface SheetsClient {
  api<T>(path: string, init?: RequestInit): Promise<T>;
}

export function createSheetsClient(creds: SheetsCredentials): SheetsClient {
  const key = creds.privateKey.replace(/\\n/g, "\n");
  let token: { value: string; exp: number } | null = null;

  async function accessToken(): Promise<string> {
    const nowS = Math.floor(Date.now() / 1000);
    if (token && token.exp - 300 > nowS) return token.value;
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
      iss: creds.clientEmail,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowS,
      exp: nowS + 3600,
    })}`;
    const sig = createSign("RSA-SHA256").update(unsigned).sign(key, "base64url");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${unsigned}.${sig}`,
      }),
    });
    if (!res.ok) throw new Error(`Google auth failed: ${res.status}`);
    const json = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: json.access_token, exp: nowS + json.expires_in };
    return token.value;
  }

  return {
    async api<T>(path: string, init: RequestInit = {}): Promise<T> {
      const send = async () =>
        fetch(`https://sheets.googleapis.com/v4/spreadsheets/${creds.sheetId}${path}`, {
          ...init,
          headers: {
            authorization: `Bearer ${await accessToken()}`,
            "content-type": "application/json",
          },
          cache: "no-store",
        });
      let res = await send();
      // "Too many requests" (per-minute quota): Google rejected it, so trying again is
      // safe — twice, after ~1.5 s and ~3.5 s, before the visitor sees an error.
      for (const wait of [1500, 3500]) {
        if (res.status !== 429) break;
        await res.body?.cancel().catch(() => {});
        await new Promise((r) => setTimeout(r, wait + Math.random() * 500));
        res = await send();
      }
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Sheets ${init.method ?? "GET"} ${res.status}: ${body.slice(0, 300)}`);
      }
      return (await res.json()) as T;
    },
  };
}

export function createSheetsStore(creds: SheetsCredentials | SheetsClient): TableStore {
  const { api } = "api" in creds ? creds : createSheetsClient(creds);
  const headers = new Map<TabName, string[]>();
  const cache = new Map<TabName, { at: number; rows: StoredRow[] }>();
  // Reads under way (shared by `maxAgeMs` readers) and a write counter per tab, so a
  // read that started before a write never refills the cache with the old rows.
  const inflight = new Map<TabName, Promise<StoredRow[]>>();
  const writes = new Map<TabName, number>();
  const wrote = (tab: TabName) => {
    writes.set(tab, (writes.get(tab) ?? 0) + 1);
    cache.delete(tab);
    inflight.delete(tab);
  };

  const range = (tab: TabName, a1 = "") => encodeURIComponent(`'${tab}'${a1 ? `!${a1}` : ""}`);

  async function read(tab: TabName, opts: { fresh?: boolean; maxAgeMs?: number } = {}): Promise<StoredRow[]> {
    const hit = cache.get(tab);
    if (opts.maxAgeMs) {
      if (hit && Date.now() - hit.at < opts.maxAgeMs) return hit.rows;
      const running = inflight.get(tab);
      if (running) return running;
    } else if (!opts.fresh && hit && CACHED_TABS.has(tab) && Date.now() - hit.at < CACHE_MS) {
      return hit.rows;
    }
    const gen = writes.get(tab) ?? 0;
    const p = load(tab, gen);
    inflight.set(tab, p);
    try {
      return await p;
    } finally {
      if (inflight.get(tab) === p) inflight.delete(tab);
    }
  }

  async function load(tab: TabName, gen: number): Promise<StoredRow[]> {
    const data = await api<{ values?: string[][] }>(
      `/values/${range(tab)}?valueRenderOption=FORMATTED_VALUE`,
    );
    return parse(tab, data.values ?? [], gen);
  }

  // The sheet's tab names (one small request, kept 5 minutes): a batch read fails as
  // a whole if one tab is missing (e.g. a sheet not migrated yet), so ask only for tabs it has.
  let present: { at: number; tabs: Set<string> } | null = null;
  async function presentTabs(): Promise<Set<string>> {
    if (present && Date.now() - present.at < 5 * 60_000) return present.tabs;
    const meta = await api<{ sheets?: { properties?: { title?: string } }[] }>("?fields=sheets.properties.title");
    present = { at: Date.now(), tabs: new Set((meta.sheets ?? []).map((s) => s.properties?.title ?? "")) };
    return present.tabs;
  }

  async function readMany(tabs: TabName[], opts: { fresh?: boolean } = {}): Promise<StoredRow[][]> {
    const out = new Map<TabName, StoredRow[]>();
    const need: TabName[] = [];
    for (const tab of new Set(tabs)) {
      const hit = cache.get(tab);
      if (!opts.fresh && hit && CACHED_TABS.has(tab) && Date.now() - hit.at < CACHE_MS) out.set(tab, hit.rows);
      else need.push(tab);
    }
    if (need.length) {
      const have = await presentTabs();
      const get = need.filter((t) => have.has(t));
      for (const t of need) if (!have.has(t)) out.set(t, []);
      if (get.length) {
        const gens = get.map((t) => writes.get(t) ?? 0);
        const q = get.map((t) => `ranges=${range(t)}`).join("&");
        const data = await api<{ valueRanges?: { values?: string[][] }[] }>(
          `/values:batchGet?${q}&valueRenderOption=FORMATTED_VALUE`,
        );
        get.forEach((t, i) => out.set(t, parse(t, data.valueRanges?.[i]?.values ?? [], gens[i])));
      }
    }
    return tabs.map((t) => out.get(t) ?? []);
  }

  function parse(tab: TabName, values: string[][], gen: number): StoredRow[] {
    const head = (values[0] ?? []).map((h) => h.trim());
    headers.set(tab, head);
    const rows: StoredRow[] = [];
    values.slice(1).forEach((cells, i) => {
      if (!cells.some((c) => String(c).trim())) return; // skip blank rows
      const row: Row = {};
      head.forEach((h, j) => {
        if (h) row[h] = String(cells[j] ?? "");
      });
      rows.push({ rowNumber: i + 2, row });
    });
    if ((writes.get(tab) ?? 0) === gen) cache.set(tab, { at: Date.now(), rows });
    return rows;
  }

  async function headerOf(tab: TabName): Promise<string[]> {
    if (!headers.has(tab)) await read(tab, { fresh: true });
    const h = headers.get(tab) ?? [];
    if (!h.length) throw new Error(`Tab "${tab}" has no header row`);
    return h;
  }

  const toCells = (head: string[], row: Row) => head.map((h) => row[h] ?? "");

  return {
    read,
    readMany,
    async append(tab, row) {
      const head = await headerOf(tab);
      await api(`/values/${range(tab, "A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
        method: "POST",
        body: JSON.stringify({ values: [toCells(head, row)] }),
      });
      wrote(tab);
    },
    async update(tab, rowNumber, row) {
      const head = await headerOf(tab);
      await api(`/values/${range(tab, `A${rowNumber}`)}?valueInputOption=RAW`, {
        method: "PUT",
        body: JSON.stringify({ values: [toCells(head, row)] }),
      });
      wrote(tab);
    },
    async replaceAll(tab, rows) {
      const head = await headerOf(tab);
      await api(`/values/${range(tab, "A2:ZZ")}:clear`, { method: "POST", body: "{}" });
      if (rows.length) {
        await api(`/values/${range(tab, "A2")}?valueInputOption=RAW`, {
          method: "PUT",
          body: JSON.stringify({ values: rows.map((r) => toCells(head, r)) }),
        });
      }
      wrote(tab);
    },
  };
}

// ── In-memory implementation (tests) ──

export function createMemoryStore(initial: Partial<Record<TabName, Row[]>> = {}): TableStore & {
  dump(tab: TabName): Row[];
} {
  const data = new Map<TabName, Row[]>();
  for (const [k, v] of Object.entries(initial)) data.set(k as TabName, v.map((r) => ({ ...r })));
  const rows = (tab: TabName) => {
    if (!data.has(tab)) data.set(tab, []);
    return data.get(tab)!;
  };
  return {
    async read(tab) {
      return rows(tab).map((row, i) => ({ rowNumber: i + 2, row: { ...row } }));
    },
    async readMany(tabs) {
      return tabs.map((tab) => rows(tab).map((row, i) => ({ rowNumber: i + 2, row: { ...row } })));
    },
    async append(tab, row) {
      rows(tab).push({ ...row });
    },
    async update(tab, rowNumber, row) {
      const r = rows(tab);
      if (!r[rowNumber - 2]) throw new Error(`No row ${rowNumber} in ${tab}`);
      r[rowNumber - 2] = { ...row };
    },
    async replaceAll(tab, next) {
      data.set(tab, next.map((r) => ({ ...r })));
    },
    dump: (tab) => rows(tab).map((r) => ({ ...r })),
  };
}
