/**
 * Import customers from the arena's accounting workbook into the App DB
 * "Customers" tab (docs/13-sheets-schema.md → "Customer identity & matching").
 *
 * Customers = the "Current Assets" accounts in the workbook's Chart of Accounts
 * that are people (receivable accounts named after a person) — i.e. excluding
 * cash, bank and inventory accounts. Each unique name is imported once with no
 * phone and no password (`source = accounts-import`), `createdAt` = the first
 * journal date the account appears on. Names already in the Customers tab
 * (exact match) are skipped, so re-running only adds new customers.
 *
 * Dry run by default; writes only with --write. The workbook is read-only here
 * (the service account only needs Viewer on it).
 *
 *   node --env-file=.env.local scripts/import-customers.mts            # dry run
 *   node --env-file=.env.local scripts/import-customers.mts --write    # append
 *   ACCOUNTS_SHEET_ID=... GOOGLE_SHEETS_ID=... node --env-file=.env.local scripts/import-customers.mts
 */

import { createSign } from "node:crypto";

const ACCOUNTS_ID = process.env.ACCOUNTS_SHEET_ID ?? "1B-BigM36V32dajug2c1hXsRQygumAVNej38VGM52rKA";
const TARGET_ID = need("GOOGLE_SHEETS_ID");
const WRITE = process.argv.includes("--write");

/** Current-asset accounts that are not people. */
const NOT_A_PERSON = /\b(a\/c|inventory|cash|bank|receivable|advance|prepaid|deposit|wallet|stock)\b/i;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december"];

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

const clean = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ");

/** "1 July 2026" | "01/07/2026" | "2026-07-01" → ISO, else null. */
function isoDate(v: string): string | null {
  const s = clean(v);
  let m = /^(\d{1,2}) ([A-Za-z]+),? (\d{4})$/.exec(s);
  if (m) {
    const mi = MONTHS.findIndex((x) => x.startsWith(m![2].toLowerCase().slice(0, 3)));
    if (mi >= 0) return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

async function main() {
  const t = await token();
  const get = async (id: string, path: string) => {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}${path}`, {
      headers: { authorization: `Bearer ${t}` },
    });
    if (!res.ok) throw new Error(`GET ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  };

  // ── Source: Chart of Accounts + journals ──
  const meta = await get(ACCOUNTS_ID, "?fields=sheets.properties.title");
  const titles: string[] = meta.sheets.map((s: { properties: { title: string } }) => s.properties.title);
  const coaTitle = titles.find((x) => /chart of accounts/i.test(x));
  if (!coaTitle) throw new Error("No 'Chart of Accounts' tab in the accounting workbook");
  const journalTitles = titles.filter((x) => /general entries/i.test(x));
  const batch = await get(
    ACCOUNTS_ID,
    `/values:batchGet?${[coaTitle, ...journalTitles].map((x) => `ranges=${encodeURIComponent(`'${x}'`)}`).join("&")}`,
  );
  const [coa, ...journals] = (batch.valueRanges as { values?: string[][] }[]).map((v) => v.values ?? []);

  const hi = coa.findIndex((r) => r.some((c) => clean(c) === "Individual Accounts"));
  if (hi < 0) throw new Error("Chart of Accounts: header 'Individual Accounts' not found");
  const head = coa[hi].map(clean);
  const accCol = head.indexOf("Individual Accounts");
  const catCol = head.indexOf("Individual Accounts-Categories");

  const names: string[] = [];
  const seen = new Set<string>();
  let dupes = 0;
  let skippedNonPerson = 0;
  for (const r of coa.slice(hi + 1)) {
    const name = clean(r[accCol]);
    if (!name || clean(r[catCol]) !== "Current Assets") continue;
    if (NOT_A_PERSON.test(name)) {
      skippedNonPerson++;
      continue;
    }
    if (seen.has(name)) {
      dupes++;
      continue;
    }
    seen.add(name);
    names.push(name);
  }

  // First journal date per account.
  const firstSeen = new Map<string, string>();
  for (const rows of journals) {
    const jh = rows.findIndex((r) => r.some((c) => clean(c) === "Account"));
    if (jh < 0) continue;
    const h = rows[jh].map(clean);
    const dCol = h.indexOf("Date");
    const aCol = h.indexOf("Account");
    let lastDate: string | null = null;
    for (const r of rows.slice(jh + 1)) {
      lastDate = isoDate(r[dCol] ?? "") ?? lastDate; // voucher legs may leave Date blank
      const acc = clean(r[aCol]);
      if (!acc || !lastDate || !seen.has(acc)) continue;
      const prev = firstSeen.get(acc);
      if (!prev || lastDate < prev) firstSeen.set(acc, lastDate);
    }
  }

  // ── Target: existing Customers (skip exact-name matches → idempotent) ──
  const target = await get(TARGET_ID, `/values/${encodeURIComponent("'Customers'")}`);
  const trows: string[][] = target.values ?? [];
  const th = (trows[0] ?? []).map(clean);
  for (const col of ["phone", "firstName", "lastName", "passwordHash", "walkIn", "createdAt", "source"]) {
    if (!th.includes(col)) throw new Error(`Customers tab is missing column "${col}" — run init-sheet --format-only`);
  }
  const existing = new Set(
    trows.slice(1).map((r) => clean(`${r[th.indexOf("firstName")] ?? ""} ${r[th.indexOf("lastName")] ?? ""}`)),
  );

  const toAdd = names.filter((n) => !existing.has(n));
  const rows = toAdd.map((n) => {
    const [first, ...rest] = n.split(" ");
    const rec: Record<string, string> = {
      phone: "",
      firstName: first,
      lastName: rest.join(" "),
      passwordHash: "",
      walkIn: "TRUE",
      createdAt: firstSeen.get(n) ?? "",
      source: "accounts-import",
    };
    return th.map((col) => rec[col] ?? "");
  });

  console.log(`Chart of Accounts: ${names.length} unique customer names ` +
    `(${dupes} duplicate entries merged, ${skippedNonPerson} cash/bank/inventory accounts excluded)`);
  console.log(`  first-name only: ${names.filter((n) => !n.includes(" ")).length}`);
  console.log(`  with a journal date: ${names.filter((n) => firstSeen.has(n)).length}`);
  console.log(`Target Customers tab: ${trows.length - 1} existing rows; ${names.length - toAdd.length} already present`);
  console.log(`${WRITE ? "Appending" : "Would append"} ${rows.length} customers.`);
  if (!WRITE || !rows.length) {
    if (!WRITE) console.log("Dry run — re-run with --write to import.");
    return;
  }

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${TARGET_ID}/values/${encodeURIComponent("'Customers'!A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${t}`, "content-type": "application/json" },
      body: JSON.stringify({ values: rows }),
    },
  );
  if (!res.ok) throw new Error(`append ${res.status}: ${(await res.text()).slice(0, 300)}`);
  console.log(`✓ Imported ${rows.length} customers.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
