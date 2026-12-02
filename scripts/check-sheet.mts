/**
 * Connectivity check: can the service account in .env.local read the sheet?
 * Prints the spreadsheet title and its tabs (no data).
 *
 *   node --env-file=.env.local scripts/check-sheet.mts
 */

import { createSign } from "node:crypto";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name} (run: npm run setup:dev)`);
  return v;
}

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
  iss: need("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
  scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
  aud: "https://oauth2.googleapis.com/token",
  iat: now,
  exp: now + 600,
})}`;
const sig = createSign("RSA-SHA256")
  .update(unsigned)
  .sign(need("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY").replace(/\\n/g, "\n"), "base64url");

const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
});
if (!tokenRes.ok) {
  console.error(`✗ Google auth failed (${tokenRes.status}) — is the key valid / not deleted?`);
  process.exit(1);
}
const { access_token } = (await tokenRes.json()) as { access_token: string };
const res = await fetch(
  `https://sheets.googleapis.com/v4/spreadsheets/${need("GOOGLE_SHEETS_ID")}?fields=properties.title,sheets.properties.title`,
  { headers: { authorization: `Bearer ${access_token}` } },
);
if (!res.ok) {
  console.error(`✗ Cannot read the sheet (${res.status}) — is it shared with the service account as Editor?`);
  process.exit(1);
}
const meta = (await res.json()) as { properties: { title: string }; sheets: { properties: { title: string } }[] };
console.log(`✓ "${meta.properties.title}" — tabs: ${meta.sheets.map((s) => s.properties.title).join(", ")}`);
