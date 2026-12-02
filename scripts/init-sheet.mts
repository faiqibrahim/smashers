/**
 * One-off setup for a "Smashers App DB" Google Sheet: creates the app's tabs
 * with header rows and fills Settings / Rates / Events / Maintenance from
 * DEFAULT_CONFIG. Bookings, Customers and Registrations start empty.
 *
 * Usage (Node ≥ 22.18, which strips TS types natively; reads .env.local):
 *   node --env-file=.env.local scripts/init-sheet.mts          # refuses if tabs exist
 *   node --env-file=.env.local scripts/init-sheet.mts --force  # overwrite tab contents
 *   node --env-file=.env.local scripts/init-sheet.mts --format-only  # formatting + add missing header columns, keep data
 *
 * Needs GOOGLE_SHEETS_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL and
 * GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY, and the sheet shared with that service
 * account as Editor. No dependencies: signs the OAuth JWT with node:crypto.
 * Layout is documented in docs/13-sheets-schema.md.
 */

import { createSign } from "node:crypto";
import { DEFAULT_CONFIG } from "../src/lib/config.ts";

const SHEET_ID = need("GOOGLE_SHEETS_ID");
const SA_EMAIL = need("GOOGLE_SERVICE_ACCOUNT_EMAIL");
const SA_KEY = need("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY").replace(/\\n/g, "\n");
const FORCE = process.argv.includes("--force");
const FORMAT_ONLY = process.argv.includes("--format-only");

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name} (see .env.example)`);
  return v;
}

// ── Value formatting (must match the future sheets adapter) ──
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Day-minutes → "HH:MM" (hours may exceed 23, e.g. 1500 → "25:00"). */
const hhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const list = (xs: number[]) => xs.join(",");
const days = (xs: number[]) => xs.map((d) => DOW[d]).join(",");

type Cell = string | number | boolean;
const c = DEFAULT_CONFIG;

const TABS: Record<string, Cell[][]> = {
  Bookings: [
    ["id", "createdAt", "date", "start", "end", "tables", "phone", "firstName", "lastName",
     "players", "durLabel", "baseTotal", "total", "status", "cancelledBy", "source",
     "holdExpiresAt", "submittedAt", "decidedBy", "decidedAt", "screenshot"],
  ],
  Customers: [["phone", "firstName", "lastName", "passwordHash", "walkIn", "createdAt", "source"]],
  Registrations: [["id", "createdAt", "eventId", "phone", "name", "status"]],
  Events: [
    ["id", "title", "desc", "day", "month", "time", "price", "color", "public", "capacity",
     "tables", "start", "end", "days", "date"],
    ...c.events.map((e) => [
      e.id, e.title, e.desc, e.day, e.month, e.time, e.price, e.color, e.public, e.capacity,
      list(e.tables), hhmm(e.startMin), hhmm(e.endMin), days(e.days), e.dateISO ?? "",
    ]),
  ],
  Rates: [
    ["id", "label", "from", "to", "price", "tables", "days"],
    ...c.pricing.rules.map((r) => [
      r.id, r.label, hhmm(r.from), hhmm(r.to), r.price, list(r.tables), days(r.days),
    ]),
  ],
  Maintenance: [
    ["id", "table", "date", "note"],
    ...c.maintenance.map((m) => [m.id, m.table, m.dateISO ?? "", m.note]),
  ],
  Settings: [
    ["key", "value"],
    ["arena", c.arena],
    ["heroEyebrow", c.heroEyebrow],
    ["heroSub", c.heroSub],
    ["footerBlurb", c.footerBlurb],
    ["tables", c.tables],
    ["defaultRate", c.pricing.defaultRate],
    ["membership", c.pricing.membership],
    ["coaching", c.pricing.coaching],
    ["hoursWeekday", c.hoursWeekday],
    ["hoursWeekend", c.hoursWeekend],
    ["openFrom", c.openFrom],
    ["openTo", c.openTo],
    ["contactPhone", c.contactPhone],
    ["contactEmail", c.contactEmail],
    ["address", c.address],
    ["ig", c.social.ig],
    ["fb", c.social.fb],
    ["wa", c.social.wa],
    ["bankName", c.bankName],
    ["bankAccountTitle", c.bankAccountTitle],
    ["bankAccountNumber", c.bankAccountNumber],
  ],
};

// ── Auth: service-account JWT → access token ──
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
  const api = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    });
    if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
    return res.json();
  };

  const meta = (await api("?fields=sheets.properties(sheetId,title)")) as {
    sheets: { properties: { sheetId: number; title: string } }[];
  };
  const existing = new Map(meta.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
  if (FORMAT_ONLY) {
    await applyFormatting(api, meta.sheets);
    console.log("✓ formatting applied (plain-text cells, bold frozen header)");
    // Schema migration: append any expected header the tab is missing (data untouched).
    for (const [tab, rows] of Object.entries(TABS)) {
      if (!existing.has(tab)) continue;
      const got = ((await api(`/values/${encodeURIComponent(`'${tab}'!1:1`)}`)) as { values?: string[][] })
        .values?.[0] ?? [];
      const missing = (rows[0] as string[]).filter((h) => !got.includes(h));
      if (!missing.length) continue;
      const col = colName(got.length);
      await api(`/values/${encodeURIComponent(`'${tab}'!${col}1`)}?valueInputOption=RAW`, {
        method: "PUT",
        body: JSON.stringify({ values: [missing] }),
      });
      console.log(`✓ ${tab}: added column(s) ${missing.join(", ")}`);
    }
    // Settings migration: append any missing keys (with their default values).
    const keys = (((await api(`/values/${encodeURIComponent("'Settings'!A:A")}`)) as { values?: string[][] })
      .values ?? []).map((r) => r[0]);
    const newRows = (TABS.Settings.slice(1) as Cell[][]).filter((r) => !keys.includes(String(r[0])));
    if (newRows.length) {
      await api(`/values/${encodeURIComponent("'Settings'!A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
        method: "POST",
        body: JSON.stringify({ values: newRows }),
      });
      console.log(`✓ Settings: added ${newRows.map((r) => r[0]).join(", ")}`);
    }
    return;
  }
  const clash = Object.keys(TABS).filter((t) => existing.has(t));
  if (clash.length && !FORCE) {
    throw new Error(`Tabs already exist: ${clash.join(", ")}. Re-run with --force to overwrite.`);
  }

  // Add missing tabs (frozen, bold header row); drop the blank default "Sheet1".
  const requests: object[] = Object.keys(TABS)
    .filter((t) => !existing.has(t))
    .map((title) => ({
      addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
    }));
  const blank = existing.get("Sheet1");
  if (blank !== undefined) requests.push({ deleteSheet: { sheetId: blank } });
  if (requests.length) await api(":batchUpdate", { method: "POST", body: JSON.stringify({ requests }) });

  // Clear + write values. RAW keeps phones / "09:00" / "1,2" as literal text.
  await api("/values:batchClear", {
    method: "POST",
    body: JSON.stringify({ ranges: Object.keys(TABS).map((t) => `'${t}'`) }),
  });
  await api("/values:batchUpdate", {
    method: "POST",
    body: JSON.stringify({
      valueInputOption: "RAW",
      data: Object.entries(TABS).map(([t, values]) => ({ range: `'${t}'!A1`, values })),
    }),
  });

  const after = (await api("?fields=sheets.properties(sheetId,title)")) as typeof meta;
  await applyFormatting(api, after.sheets);

  for (const [t, rows] of Object.entries(TABS)) console.log(`✓ ${t}: header + ${rows.length - 1} rows`);
}

/** 0-based column index → A1 letters (0 → A, 26 → AA). */
function colName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/**
 * Every cell is plain TEXT so hand-typed values stay literal (Sheets would
 * otherwise turn "03001234567" into 3001234567 and "17:00" into a time);
 * header row bold + frozen.
 */
async function applyFormatting(
  api: (path: string, init?: RequestInit) => Promise<unknown>,
  sheets: { properties: { sheetId: number; title: string } }[],
) {
  const requests = sheets
    .filter((s) => s.properties.title in TABS)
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
      {
        updateSheetProperties: {
          properties: { sheetId: s.properties.sheetId, gridProperties: { frozenRowCount: 1 } },
          fields: "gridProperties.frozenRowCount",
        },
      },
    ]);
  await api(":batchUpdate", { method: "POST", body: JSON.stringify({ requests }) });
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
