/**
 * Tidy the look of the app's tabs in a "Smashers App DB" sheet — **formatting
 * only, never a value** (client, 2026-12-26). Dry run by default; `--write`
 * applies it. Safe to run again (it sets the same look each time).
 *
 *   node --env-file=.env.local scripts/format-sheet.mts            # dry run (dev sheet)
 *   node --env-file=.env.local scripts/format-sheet.mts --write    # apply
 *
 * For each app tab (the tabs in sheet-layout.mts — never the accounting books):
 *  - header row: bold white text on dark grey, centred, taller, frozen;
 *  - columns sized to their content (min 90 px, max 320 px); secret columns
 *    (password / code hashes, reset tokens) kept narrow and clipped;
 *  - long text columns (desc, note, address, value …) wrap; others stay on one line;
 *  - rows: vertically centred, light grey stripes, a small tab colour.
 * Number / date formats and cell values are not touched. Do not run against
 * production without the owner's go-ahead (CLAUDE.md safety rules).
 */

import { createSign } from "node:crypto";
import { TABS } from "./sheet-layout.mts";

const SHEET_ID = need("GOOGLE_SHEETS_ID");
const SA_EMAIL = need("GOOGLE_SERVICE_ACCOUNT_EMAIL");
const SA_KEY = need("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY").replace(/\\n/g, "\n");
const WRITE = process.argv.includes("--write");

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name} (see .env.example)`);
  return v;
}

const HEADER = { red: 0.2, green: 0.22, blue: 0.25 }; // #33383f, dark grey
const WHITE = { red: 1, green: 1, blue: 1 };
const STRIPE = { red: 0.965, green: 0.965, blue: 0.972 };
/** Columns that hold secrets or machine values: narrow, clipped. */
const SECRET = /hash|token|^reset|secret/i;
/** Columns with sentences: wrap inside a wider column. */
const LONG = /^(desc|description|note|notes|address|value|heroSub|footerBlurb|title|caption|changedFrom|reason)$/i;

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
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  if (!res.ok) throw new Error(`token: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

interface SheetMeta {
  properties: { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } };
  bandedRanges?: { bandedRangeId: number }[];
}

async function main() {
  const token = await accessToken();
  const api = async (path: string, init?: RequestInit) => {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    });
    if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
    return res.json();
  };

  const meta = await api("?fields=properties.title,sheets(properties(sheetId,title,gridProperties),bandedRanges(bandedRangeId))");
  console.log(`Sheet: "${meta.properties.title}" — ${WRITE ? "WRITE" : "dry run (add --write to apply)"}\n`);
  const appTabs = new Set(Object.keys(TABS));
  const sheets = (meta.sheets as SheetMeta[]).filter((s) => appTabs.has(s.properties.title));

  // Every app tab's values, to size the columns to their content.
  const ranges = sheets.map((s) => `ranges=${encodeURIComponent(`'${s.properties.title}'`)}`).join("&");
  const got = await api(`/values:batchGet?${ranges}&valueRenderOption=FORMATTED_VALUE`);
  const valuesByTab = new Map<string, string[][]>();
  sheets.forEach((s, i) => valuesByTab.set(s.properties.title, (got.valueRanges[i]?.values ?? []) as string[][]));

  const requests: object[] = [];
  for (const s of sheets) {
    const { sheetId, title, gridProperties } = s.properties;
    const values = valuesByTab.get(title) ?? [];
    const header = values[0] ?? [];
    const cols = Math.max(header.length, 1);
    const rows = Math.max(values.length, 2);
    const whole = { sheetId, startRowIndex: 0, endRowIndex: gridProperties.rowCount, startColumnIndex: 0, endColumnIndex: cols };

    // Header row.
    requests.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: cols },
        cell: {
          userEnteredFormat: {
            backgroundColor: HEADER,
            horizontalAlignment: "CENTER",
            verticalAlignment: "MIDDLE",
            wrapStrategy: "CLIP",
            textFormat: { bold: true, fontSize: 10, foregroundColor: WHITE },
          },
        },
        fields: "userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,wrapStrategy,textFormat)",
      },
    });
    requests.push({
      updateDimensionProperties: { range: { sheetId, dimension: "ROWS", startIndex: 0, endIndex: 1 }, properties: { pixelSize: 34 }, fields: "pixelSize" },
    });
    requests.push({
      updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 }, tabColor: HEADER }, fields: "gridProperties.frozenRowCount,tabColor" },
    });

    // Data rows: vertically centred, one line unless a long-text column.
    requests.push({
      repeatCell: {
        range: { ...whole, startRowIndex: 1 },
        cell: { userEnteredFormat: { verticalAlignment: "MIDDLE", wrapStrategy: "CLIP", textFormat: { fontSize: 10 } } },
        fields: "userEnteredFormat(verticalAlignment,wrapStrategy,textFormat.fontSize)",
      },
    });

    // Column widths from the content (characters × ~7 px), wrap for long text.
    const widths: string[] = [];
    header.forEach((name, c) => {
      const longest = Math.max(String(name).length + 2, ...values.slice(1, 400).map((r) => String(r[c] ?? "").length));
      let px = Math.round(longest * 7.2 + 24);
      if (SECRET.test(name)) px = 110;
      else if (LONG.test(name)) px = Math.min(Math.max(px, 160), 320);
      else px = Math.min(Math.max(px, 90), 260);
      widths.push(`${name}=${px}`);
      requests.push({
        updateDimensionProperties: { range: { sheetId, dimension: "COLUMNS", startIndex: c, endIndex: c + 1 }, properties: { pixelSize: px }, fields: "pixelSize" },
      });
      if (LONG.test(name) && !SECRET.test(name)) {
        requests.push({
          repeatCell: {
            range: { sheetId, startRowIndex: 1, endRowIndex: gridProperties.rowCount, startColumnIndex: c, endColumnIndex: c + 1 },
            cell: { userEnteredFormat: { wrapStrategy: "WRAP" } },
            fields: "userEnteredFormat.wrapStrategy",
          },
        });
      }
    });

    // Light stripes under the header (added once; existing ones get the same colours).
    const bandColors = { headerColor: HEADER, firstBandColor: WHITE, secondBandColor: STRIPE };
    for (const b of s.bandedRanges ?? []) {
      requests.push({ updateBanding: { bandedRange: { bandedRangeId: b.bandedRangeId, rowProperties: bandColors }, fields: "rowProperties" } });
    }
    if (!s.bandedRanges?.length) {
      requests.push({
        addBanding: {
          bandedRange: {
            range: { sheetId, startRowIndex: 0, endRowIndex: Math.max(rows, gridProperties.rowCount), startColumnIndex: 0, endColumnIndex: cols },
            rowProperties: bandColors,
          },
        },
      });
    }
    console.log(`• ${title}: ${cols} columns, ${values.length - 1} rows${s.bandedRanges?.length ? "" : " · add stripes"}\n    ${widths.join("  ")}`);
  }

  const skipped = (meta.sheets as SheetMeta[]).map((s) => s.properties.title).filter((t) => !appTabs.has(t));
  console.log(`\nNot touched (accounting / other tabs): ${skipped.join(", ") || "none"}`);
  if (!WRITE) {
    console.log(`\nDry run only — ${requests.length} formatting changes. Re-run with --write to apply.`);
    return;
  }
  await api(":batchUpdate", { method: "POST", body: JSON.stringify({ requests }) });
  console.log(`\n✓ Formatting applied (${requests.length} changes).`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
