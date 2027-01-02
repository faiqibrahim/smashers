/**
 * Migrate an existing "Smashers App DB" sheet to the current layout (Dec 2026
 * client update) **without touching Bookings, Customers or Registrations data**.
 * Dry run by default — prints what it would change; `--write` applies it.
 *
 *   node --env-file=.env.local scripts/migrate-sheet.mts            # dry run (dev sheet)
 *   node --env-file=.env.local scripts/migrate-sheet.mts --write    # apply
 *
 * What it does (each step is skipped when already done):
 *  (2026-12-04 update: business info, accounts with email + password reset,
 *  closures by time range, per-day event fees — see steps 2, 4b and 5.)
 *  1. Adds the **Hours** and **Tables** tabs with their default rows.
 *  2. Adds missing header columns (Bookings `session`; Customers `email` +
 *     reset columns; Registrations `dates`/`total`; Events `fee`/`status`;
 *     Maintenance `tables`/`start`/`end` — the old `table` column is still read).
 *  3. **Rates**: replaces the old peak-rate rules (from/to columns) with the
 *     session types (Singles / Doubles / Mix).
 *  4. **Events**: replaces the old sample events with the defaults (Ranking
 *     League, Group Training) — only when none of the default ids is there yet
 *     (events the owner added are never replaced).
 *  4b. **Events `fee`**: Ranking League 800, Group Training 2500, where blank.
 *  5. **Settings**: drops keys the app no longer reads (openFrom, openTo,
 *     hoursWeekday, hoursWeekend, defaultRate, membership, coaching, tables),
 *     adds new keys (closingBuffer, mapsUrl, mapsEmbedQuery, yt, googleRating,
 *     googleReviews, reviewsUrl), sets closingBuffer 30 → 0, and replaces text,
 *     contact details and social links **only where blank or still the old
 *     placeholder** (real values the owner typed are kept).
 *
 *  (2026-12-05 update: Plans + Deals tabs; account / discount / plan columns;
 *  ledger bookkeeping columns voucher / reversal; accounting Settings keys,
 *  with accountingSync = FALSE — steps 1, 2, 4c, 4d and 5.)
 *
 * The accounting tabs are never read or written. Do not run against production
 * without the owner's go-ahead (CLAUDE.md safety rules).
 */

import { createSign } from "node:crypto";
import { TABS, type Cell } from "./sheet-layout.mts";
import { TEXTS_FOR_CONFIG } from "../src/lib/texts.ts";

const SHEET_ID = need("GOOGLE_SHEETS_ID");
const SA_EMAIL = need("GOOGLE_SERVICE_ACCOUNT_EMAIL");
const SA_KEY = need("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY").replace(/\\n/g, "\n");
const WRITE = process.argv.includes("--write");

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name} (see .env.example)`);
  return v;
}

/** The sample copy the old defaults shipped with — replaced only if unchanged. */
const OLD_COPY: Record<string, string> = {
  heroEyebrow: "WAPDA TOWN · LAHORE · OPEN 9AM–11PM DAILY",
  heroSub:
    "Eight tournament-grade tables. Real-time booking. Leagues, coaching, and corporate nights — all under one roof in the heart of the city.",
  footerBlurb:
    "Lahore's home for serious table tennis. Eight pro tables, certified coaching, and a community that never stops rallying.",
};
/** Old placeholder values → replaced by the new defaults (business info). */
const PLACEHOLDERS: Record<string, string[]> = {
  arena: ["Smashers"],
  contactPhone: ["+92 300 000 0000"],
  contactEmail: ["hello@smashers.pk"],
  address: ["Block J3, Wapda Town\nLahore, Pakistan"],
  ig: ["#"],
  fb: ["#"],
  yt: ["#"],
  wa: ["#"],
  closingBuffer: ["30"],
};
const norm = (v: string) => v.replace(/\s+/g, " ").trim();
const EVENT_FEES: Record<string, number> = { "ranking-league": 800, "group-training": 2500 };
/** The previous default price text — blanked so the card shows the fee ("Rs 2,500 / day"). */
const OLD_EVENT_PRICE: Record<string, string> = {
  "ranking-league": "Rs 800 / player",
  "group-training": "Rs 2,500 / player",
};
const DROPPED_SETTINGS = new Set([
  "openFrom", "openTo", "hoursWeekday", "hoursWeekend", "defaultRate", "membership", "coaching", "tables",
]);
/** Settings the owner empties to hide a line on the site — a blank one is left blank. */
const BLANK_HIDES = new Set([
  "contactEmail", "mapsEmbedQuery", "reviewsUrl", "ig", "fb", "yt", "wa",
  "heroEyebrow", "heroTagline", "heroSub", "heroButton2", "heroStatTables", "heroStatHours",
]);
const NEW_TABS = ["Hours", "Tables", "Plans", "Deals", "Images", "Leagues", "League Results", "Texts"];
/** Revenue accounts in the books for the default events (accounting sync). */
const EVENT_ACCOUNTS: Record<string, string> = { "ranking-league": "Leagues", "group-training": "Training Session" };

async function accessToken(): Promise<string> {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: SA_EMAIL,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(SA_KEY, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${sig}`,
    }),
  });
  if (!res.ok) throw new Error(`token: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

async function main() {
  const token = await accessToken();
  const api = async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    });
    if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  };
  const range = (tab: string, a1 = "") => encodeURIComponent(`'${tab}'${a1 ? `!${a1}` : ""}`);
  const readTab = async (tab: string) =>
    ((await api<{ values?: string[][] }>(`/values/${range(tab)}`)).values ?? []).map((r) =>
      r.map((c) => String(c ?? "")),
    );
  const writeTab = async (tab: string, values: Cell[][]) => {
    await api(`/values/${range(tab)}:clear`, { method: "POST", body: "{}" });
    await api(`/values/${range(tab, "A1")}?valueInputOption=RAW`, {
      method: "PUT",
      body: JSON.stringify({ values }),
    });
  };

  const meta = await api<{
    properties: { title: string };
    sheets: { properties: { sheetId: number; title: string; gridProperties?: { columnCount?: number } } }[];
  }>("?fields=properties.title,sheets.properties(sheetId,title,gridProperties.columnCount)");
  console.log(`Sheet: "${meta.properties.title}" — ${WRITE ? "WRITING" : "dry run (add --write to apply)"}\n`);
  const existing = new Set(meta.sheets.map((s) => s.properties.title));
  const plan: string[] = [];
  const steps: (() => Promise<void>)[] = [];

  // Wording moved from Settings to Texts (2027-01-02): the owner's current Settings
  // value goes into the Texts row (an emptied one stays empty = hidden).
  const oldSettings = existing.has("Settings")
    ? new Map((await readTab("Settings")).slice(1).filter((r) => r[0]?.trim()).map((r) => [r[0].trim(), r[1] ?? ""]))
    : new Map<string, string>();
  const movedFrom = new Map<string, string>(Object.entries(TEXTS_FOR_CONFIG).map(([field, key]) => [key, field]));
  const textRow = (r: Cell[]): Cell[] => {
    const field = movedFrom.get(String(r[0]));
    const have = field != null ? oldSettings.get(field) : undefined;
    if (have == null || (OLD_COPY[field!] != null && have.trim() === OLD_COPY[field!])) return r;
    return [r[0], have, r[2]];
  };

  // 1. New tabs
  const missingTabs = NEW_TABS.filter((t) => !existing.has(t));
  for (const tab of missingTabs) {
    plan.push(`+ add tab ${tab} with ${TABS[tab].length - 1} default rows`);
  }
  if (missingTabs.length) {
    steps.push(async () => {
      await api(":batchUpdate", {
        method: "POST",
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
          })),
        }),
      });
      const after = await api<typeof meta>("?fields=properties.title,sheets.properties(sheetId,title)");
      // Plain-text cells + bold header, like init-sheet.
      await api(":batchUpdate", {
        method: "POST",
        body: JSON.stringify({
          requests: after.sheets
            .filter((s) => missingTabs.includes(s.properties.title))
            .flatMap((s) => [
              {
                repeatCell: {
                  range: { sheetId: s.properties.sheetId },
                  cell: { userEnteredFormat: { numberFormat: { type: "TEXT" } } },
                  fields: "userEnteredFormat.numberFormat",
                },
              },
              {
                repeatCell: {
                  range: { sheetId: s.properties.sheetId, startRowIndex: 0, endRowIndex: 1 },
                  cell: { userEnteredFormat: { textFormat: { bold: true } } },
                  fields: "userEnteredFormat.textFormat.bold",
                },
              },
            ]),
        }),
      });
      for (const tab of missingTabs) await writeTab(tab, tab === "Texts" ? TABS.Texts.map((r, i) => (i ? textRow(r) : r)) : TABS[tab]);
    });
  }

  // 2. Missing header columns on existing app tabs
  for (const tab of ["Bookings", "Customers", "Registrations", "Events", "Maintenance", "Tables", "Images"]) {
    if (!existing.has(tab)) continue;
    const head = (await readTab(tab))[0] ?? [];
    const missing = (TABS[tab][0] as string[]).filter((h) => !head.includes(h));
    if (!missing.length) continue;
    plan.push(`+ ${tab}: add column(s) ${missing.join(", ")}`);
    const col = colName(head.length);
    const sheet = meta.sheets.find((s) => s.properties.title === tab)!.properties;
    const needCols = head.length + missing.length - (sheet.gridProperties?.columnCount ?? 26);
    steps.push(async () => {
      // A tab only has so many columns: widen it first when the new headers don't fit.
      if (needCols > 0) {
        await api(":batchUpdate", {
          method: "POST",
          body: JSON.stringify({ requests: [{ appendDimension: { sheetId: sheet.sheetId, dimension: "COLUMNS", length: needCols } }] }),
        });
      }
      await api(`/values/${range(tab, `${col}1`)}?valueInputOption=RAW`, {
        method: "PUT",
        body: JSON.stringify({ values: [missing] }),
      });
    });
  }

  // 2b. Texts tab: add rows for text keys added since (the owner's own texts are kept).
  if (existing.has("Texts")) {
    const have = new Set((await readTab("Texts")).slice(1).map((r) => (r[0] ?? "").trim()));
    const add = TABS.Texts.slice(1).filter((r) => !have.has(String(r[0]))).map(textRow);
    if (add.length) {
      plan.push(`+ Texts: add ${add.length} row(s) (${add.map((r) => r[0]).join(", ")})`);
      steps.push(async () => {
        await api(`/values/${range("Texts", "A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
          method: "POST",
          body: JSON.stringify({ values: add }),
        });
      });
    }
  }

  // 3. Rates → session types
  if (existing.has("Rates")) {
    const rates = await readTab("Rates");
    const head = rates[0] ?? [];
    if (head.includes("from") || head.includes("to") || rates.length <= 1) {
      plan.push(
        `~ Rates: replace ${Math.max(rates.length - 1, 0)} old row(s) with ` +
          TABS.Rates.slice(1).map((r) => `${r[1]} Rs ${r[2]}/hr`).join(", "),
      );
      steps.push(() => writeTab("Rates", TABS.Rates));
    }
  }

  // 4. Events → defaults
  if (existing.has("Events")) {
    const events = await readTab("Events");
    const idCol = (events[0] ?? []).indexOf("id");
    const ids = events.slice(1).map((r) => r[idCol] ?? "").filter(Boolean);
    const want = TABS.Events.slice(1).map((r) => String(r[0]));
    if (!ids.some((id) => want.includes(id))) {
      const titleCol = (events[0] ?? []).indexOf("title");
      plan.push(
        `~ Events: replace [${events.slice(1).map((r) => r[titleCol]).join(", ")}] with [` +
          TABS.Events.slice(1).map((r) => r[1]).join(", ") + "]",
      );
      steps.push(() => writeTab("Events", TABS.Events));
    } else {
      // 4b. Per-day fees for the known events, where blank.
      const head = events[0] ?? [];
      const feeCol = head.indexOf("fee");
      const priceCol = head.indexOf("price");
      const todo = events
        .map((r, i) => ({ i, id: r[idCol] ?? "", fee: feeCol >= 0 ? (r[feeCol] ?? "").trim() : "" }))
        .filter((x) => x.i > 0 && EVENT_FEES[x.id] != null && !x.fee);
      const oldPrice = events
        .map((r, i) => ({ i, id: r[idCol] ?? "", price: priceCol >= 0 ? (r[priceCol] ?? "").trim() : "" }))
        .filter((x) => x.i > 0 && x.price && OLD_EVENT_PRICE[x.id] === x.price);
      if (oldPrice.length) {
        plan.push(`~ Events: clear old price text (${oldPrice.map((x) => `${x.id} "${x.price}"`).join(", ")}) → shown from fee`);
        steps.push(async () => {
          for (const x of oldPrice) {
            await api(`/values/${range("Events", `${colName(priceCol)}${x.i + 1}`)}?valueInputOption=RAW`, {
              method: "PUT",
              body: JSON.stringify({ values: [[""]] }),
            });
          }
        });
      }
      if (todo.length) {
        plan.push(`~ Events: set fee ${todo.map((x) => `${x.id}=${EVENT_FEES[x.id]}`).join(", ")}`);
        steps.push(async () => {
          // Re-read: step 2 may just have added the fee column.
          const now = await readTab("Events");
          const col = (now[0] ?? []).indexOf("fee");
          if (col < 0) throw new Error("Events has no fee column");
          for (const x of todo) {
            await api(`/values/${range("Events", `${colName(col)}${x.i + 1}`)}?valueInputOption=RAW`, {
              method: "PUT",
              body: JSON.stringify({ values: [[EVENT_FEES[x.id]]] }),
            });
          }
        });
      }
    }
  }

  // 4c. Events `account` for the known events, where blank.
  if (existing.has("Events")) {
    const events = await readTab("Events");
    const head = events[0] ?? [];
    const idCol = head.indexOf("id");
    const accCol = head.indexOf("account");
    const todo = events
      .map((r, i) => ({ i, id: r[idCol] ?? "", acc: accCol >= 0 ? (r[accCol] ?? "").trim() : "" }))
      .filter((x) => x.i > 0 && EVENT_ACCOUNTS[x.id] && !x.acc);
    if (todo.length) {
      plan.push(`~ Events: set account ${todo.map((x) => `${x.id}=${EVENT_ACCOUNTS[x.id]}`).join(", ")}`);
      steps.push(async () => {
        const now = await readTab("Events");
        const col = (now[0] ?? []).indexOf("account");
        if (col < 0) throw new Error("Events has no account column");
        for (const x of todo) {
          await api(`/values/${range("Events", `${colName(col)}${x.i + 1}`)}?valueInputOption=RAW`, {
            method: "PUT",
            body: JSON.stringify({ values: [[EVENT_ACCOUNTS[x.id]]] }),
          });
        }
      });
    }
  }

  // 4d. Tables `account` ("Table N", the revenue accounts in the books), where blank.
  if (existing.has("Tables")) {
    const tables = await readTab("Tables");
    const head = tables[0] ?? [];
    const numCol = head.indexOf("table");
    const accCol = head.indexOf("account");
    const todo = tables
      .map((r, i) => ({ i, n: (r[numCol] ?? "").trim() || String(i), acc: accCol >= 0 ? (r[accCol] ?? "").trim() : "" }))
      .filter((x) => x.i > 0 && !x.acc && (tables[x.i] ?? []).some((c) => c.trim()));
    if (todo.length) {
      plan.push(`~ Tables: set account ${todo.map((x) => `Table ${x.n}`).join(", ")}`);
      steps.push(async () => {
        const now = await readTab("Tables");
        const col = (now[0] ?? []).indexOf("account");
        if (col < 0) throw new Error("Tables has no account column");
        for (const x of todo) {
          await api(`/values/${range("Tables", `${colName(col)}${x.i + 1}`)}?valueInputOption=RAW`, {
            method: "PUT",
            body: JSON.stringify({ values: [[`Table ${x.n}`]] }),
          });
        }
      });
    }
  }

  // 5. Settings
  if (existing.has("Settings")) {
    const rows = (await readTab("Settings")).slice(1);
    const current = new Map(rows.filter((r) => r[0]?.trim()).map((r) => [r[0].trim(), r[1] ?? ""]));
    const next: Cell[][] = [["key", "value"]];
    const changes: string[] = [];
    for (const [key, def] of TABS.Settings.slice(1) as [string, Cell][]) {
      const have = current.get(key);
      const isOldCopy = have != null && OLD_COPY[key] != null && have.trim() === OLD_COPY[key];
      const isPlaceholder = have != null && (PLACEHOLDERS[key] ?? []).some((p) => norm(p) === norm(have));
      if (have != null && have.trim() === "" && BLANK_HIDES.has(key)) {
        next.push([key, ""]); // emptied on purpose = hidden on the site (client, 2026-12-28)
      } else if (have == null || have.trim() === "") {
        next.push([key, def]);
        if (have == null) changes.push(`add ${key}=${JSON.stringify(def)}`);
        else if (String(def) !== "") changes.push(`fill blank ${key}=${JSON.stringify(def)}`);
      } else if (isOldCopy) {
        next.push([key, def]);
        changes.push(`update ${key} (old sample text)`);
      } else if (isPlaceholder) {
        next.push([key, def]);
        changes.push(`update ${key}: ${JSON.stringify(have)} → ${JSON.stringify(def)}`);
      } else {
        next.push([key, have]);
      }
    }
    // Keep any unknown custom keys the owner may have added; drop obsolete ones.
    for (const [key, value] of current) {
      if (DROPPED_SETTINGS.has(key)) changes.push(`remove ${key}`);
      else if (key in TEXTS_FOR_CONFIG) changes.push(`move ${key} → Texts`);
      else if (!TABS.Settings.some((r) => r[0] === key)) next.push([key, value]);
    }
    if (changes.length) {
      plan.push(`~ Settings: ${changes.join("; ")}`);
      steps.push(() => writeTab("Settings", next));
    }
  }

  if (!plan.length) {
    console.log("Nothing to do — the sheet is already on the current layout.");
    return;
  }
  for (const p of plan) console.log(p);
  if (!WRITE) {
    console.log("\nDry run only. Re-run with --write to apply.");
    return;
  }
  for (const step of steps) await step();
  console.log("\n✓ Migration applied.");
}

/** 0-based column index → A1 letters (0 → A, 26 → AA). */
function colName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
