/**
 * Copy the arena's accounting workbook into the App DB so one spreadsheet is the
 * single source of truth (docs/13-sheets-schema.md → "Accounting tabs").
 *
 * Every tab is copied as a live sheet (formulas, pivot tables, formatting,
 * conditional formats) via the Sheets `copyTo` API, renamed to its original
 * title, then:
 *  - pivot tables are repointed at the copied journals (copyTo leaves them
 *    pointing at the source workbook);
 *  - formulas that reference other tabs are re-applied once every tab exists
 *    under its real name;
 *  - the target adopts the source's locale/timezone (date display, e.g. DD/MM);
 *  - every cell's displayed value is compared with the source.
 *
 * Re-runnable until cut-over with --replace (existing accounting tabs in the
 * target are deleted and re-copied). After cut-over the App DB is the books —
 * do NOT use --replace then, it would discard entries made there. App tabs
 * (Bookings, Customers, …) are never touched. The source workbook is only read.
 *
 *   node --env-file=.env.local scripts/copy-accounts.mts                      # plan only
 *   node --env-file=.env.local scripts/copy-accounts.mts --write              # first copy + verify
 *   node --env-file=.env.local scripts/copy-accounts.mts --write --replace    # re-sync (pre-cut-over only)
 */

import { createSign } from "node:crypto";

const SOURCE = process.env.ACCOUNTS_SHEET_ID ?? "1B-BigM36V32dajug2c1hXsRQygumAVNej38VGM52rKA";
const TARGET = need("GOOGLE_SHEETS_ID");
const WRITE = process.argv.includes("--write");
/** Overwrite accounting tabs already in the target. NEVER after cut-over: it discards edits made there. */
const REPLACE = process.argv.includes("--replace");
const APP_TABS = new Set(["Bookings", "Customers", "Registrations", "Events", "Rates", "Maintenance", "Settings"]);

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

async function token(): Promise<string> {
  const key = need("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY").replace(/\\n/g, "\n");
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: need("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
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
  if (!res.ok) throw new Error(`token: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

type SheetMeta = { properties: { sheetId: number; title: string; index: number } };
type Cell = {
  pivotTable?: { source: { sheetId: number } & Record<string, unknown> } & Record<string, unknown>;
  userEnteredValue?: { formulaValue?: string };
};

async function main() {
  const t = await token();
  async function api<T>(id: string, path: string, init: RequestInit = {}): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}${path}`, {
        ...init,
        headers: { authorization: `Bearer ${t}`, "content-type": "application/json" },
      });
      if (res.status === 429 && attempt < 5) {
        await new Promise((r) => setTimeout(r, 15_000)); // quota: back off and retry
        continue;
      }
      if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path.slice(0, 80)}: ${res.status} ${(await res.text()).slice(0, 300)}`);
      return (await res.json()) as T;
    }
  }
  const sheetsOf = async (id: string) =>
    (await api<{ sheets: SheetMeta[] }>(id, "?fields=sheets.properties(sheetId,title,index)")).sheets;
  const q = (title: string) => encodeURIComponent(`'${title}'`);

  const src = await sheetsOf(SOURCE);
  console.log(`Source tabs (${src.length}): ${src.map((s) => s.properties.title).join(", ")}`);
  const clash = src.filter((s) => APP_TABS.has(s.properties.title));
  if (clash.length) throw new Error(`Source has app-reserved tab names: ${clash.map((s) => s.properties.title)}`);
  if (!WRITE) {
    console.log("Plan only — re-run with --write to copy into the target.");
    return;
  }

  // 0. Match the source's locale + timezone so dates/numbers display identically.
  const srcProps = await api<{ properties: { locale: string; timeZone: string } }>(
    SOURCE,
    "?fields=properties(locale,timeZone)",
  );
  await api(TARGET, ":batchUpdate", {
    method: "POST",
    body: JSON.stringify({
      requests: [{ updateSpreadsheetProperties: { properties: srcProps.properties, fields: "locale,timeZone" } }],
    }),
  });
  console.log(`✓ target locale/timezone set to ${srcProps.properties.locale} / ${srcProps.properties.timeZone}`);

  // 1. Replace any previous copies, then copy every tab and give it its real name.
  const before = await sheetsOf(TARGET);
  const stale = before.filter((s) => src.some((x) => x.properties.title === s.properties.title));
  if (stale.length && !REPLACE) {
    throw new Error(
      `Target already has accounting tabs (${stale.map((s) => s.properties.title).join(", ")}). ` +
        "Re-sync with --replace ONLY before cut-over — it overwrites entries made in the App DB.",
    );
  }
  if (stale.length) {
    await api(TARGET, ":batchUpdate", {
      method: "POST",
      body: JSON.stringify({ requests: stale.map((s) => ({ deleteSheet: { sheetId: s.properties.sheetId } })) }),
    });
    console.log(`Removed ${stale.length} previous copies`);
  }
  const idMap = new Map<number, number>(); // source sheetId → target sheetId
  for (const s of src) {
    const copied = await api<{ sheetId: number }>(SOURCE, `/sheets/${s.properties.sheetId}:copyTo`, {
      method: "POST",
      body: JSON.stringify({ destinationSpreadsheetId: TARGET }),
    });
    idMap.set(s.properties.sheetId, copied.sheetId);
    await api(TARGET, ":batchUpdate", {
      method: "POST",
      body: JSON.stringify({
        requests: [{ updateSheetProperties: { properties: { sheetId: copied.sheetId, title: s.properties.title }, fields: "title" } }],
      }),
    });
    console.log(`✓ copied ${s.properties.title}`);
  }

  // 2. Repoint pivots and re-apply cross-tab formulas, tab by tab.
  for (const s of src) {
    const title = s.properties.title;
    const data = await api<{ sheets: { data: { startRow?: number; rowData?: { values?: Cell[] }[] }[] }[] }>(
      SOURCE,
      `?ranges=${q(title)}&fields=sheets(data(rowData(values(pivotTable,userEnteredValue(formulaValue)))))`,
    );
    const rows = data.sheets[0].data?.[0]?.rowData ?? [];
    const requests: object[] = [];
    rows.forEach((rd, r) =>
      (rd.values ?? []).forEach((v, c) => {
        const at = { sheetId: idMap.get(s.properties.sheetId)!, rowIndex: r, columnIndex: c };
        if (v.pivotTable) {
          const pivot = {
            ...v.pivotTable,
            source: { ...v.pivotTable.source, sheetId: idMap.get(v.pivotTable.source.sheetId) },
          };
          requests.push({ updateCells: { start: at, rows: [{ values: [{ pivotTable: pivot }] }], fields: "pivotTable" } });
        }
        const f = v.userEnteredValue?.formulaValue;
        if (f && /'[^']+'!|\b[A-Za-z_][\w ]*!/.test(f)) {
          requests.push({
            updateCells: { start: at, rows: [{ values: [{ userEnteredValue: { formulaValue: f } }] }], fields: "userEnteredValue" },
          });
        }
      }),
    );
    for (let i = 0; i < requests.length; i += 500) {
      await api(TARGET, ":batchUpdate", { method: "POST", body: JSON.stringify({ requests: requests.slice(i, i + 500) }) });
    }
    if (requests.length) console.log(`✓ ${title}: re-linked ${requests.length} pivot/cross-tab cells`);
  }

  // 3. Verify: every displayed value must match the source.
  let bad = 0;
  for (const s of src) {
    const title = s.properties.title;
    const [a, b] = await Promise.all(
      [SOURCE, TARGET].map((id) =>
        api<{ values?: string[][] }>(id, `/values/${q(title)}?valueRenderOption=FORMATTED_VALUE`).then((x) => x.values ?? []),
      ),
    );
    let diffs = 0;
    let first = "";
    const n = Math.max(a.length, b.length);
    for (let r = 0; r < n; r++) {
      const ra = a[r] ?? [];
      const rb = b[r] ?? [];
      for (let c = 0; c < Math.max(ra.length, rb.length); c++) {
        if ((ra[c] ?? "") !== (rb[c] ?? "")) {
          diffs++;
          if (!first) first = `row ${r + 1} col ${c + 1}: "${ra[c] ?? ""}" vs "${rb[c] ?? ""}"`;
        }
      }
    }
    bad += diffs;
    console.log(`${diffs ? "✗" : "✓"} verify ${title}: ${a.length} rows${diffs ? `, ${diffs} differing cells (first: ${first})` : " identical"}`);
  }
  if (bad) {
    console.error(`${bad} cells differ — investigate before cut-over.`);
    process.exit(2);
  }
  console.log("All accounting tabs copied and identical to the source.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
