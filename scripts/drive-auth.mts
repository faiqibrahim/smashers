/**
 * One-time Google permission for profile pictures (docs/13-sheets-schema.md
 * "Profile photos"). The club's Google account (the Drive the photos should go
 * to) signs in once and presses Allow; this prints nothing secret — it saves
 * the long-lived refresh token to a private file for you to copy into Netlify.
 *
 *   GOOGLE_DRIVE_CLIENT_ID=… GOOGLE_DRIVE_CLIENT_SECRET=… node scripts/drive-auth.mts
 *
 * Scope: `drive.file` — the website can only see and change files it created
 * itself (the "Smashers players" folder and the photos in it), never anything
 * else in that Drive.
 */

import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const clientId = need("GOOGLE_DRIVE_CLIENT_ID");
const clientSecret = need("GOOGLE_DRIVE_CLIENT_SECRET");
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const OUT_DIR = join(homedir(), ".config", "smashers");
const OUT = join(OUT_DIR, "drive-refresh-token.txt");

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name} — the OAuth client from Google Cloud Console (see docs/13 "Profile photos").`);
  return v;
}

const state = randomBytes(16).toString("hex");
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname !== "/callback") return void res.writeHead(404).end();
  const code = url.searchParams.get("code");
  if (url.searchParams.get("state") !== state || !code) {
    res.writeHead(400, { "content-type": "text/plain" }).end("Something went wrong — run the script again.");
    return;
  }
  const redirect = `http://127.0.0.1:${(server.address() as { port: number }).port}/callback`;
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, grant_type: "authorization_code" }),
  });
  const json = (await tokenRes.json()) as { refresh_token?: string; error?: string };
  if (!tokenRes.ok || !json.refresh_token) {
    res.writeHead(500, { "content-type": "text/plain" }).end(`Google said: ${json.error ?? tokenRes.status}. Run the script again.`);
    console.error(`✗ No refresh token (${json.error ?? tokenRes.status}).`);
    process.exit(1);
  }
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT, json.refresh_token + "\n", { mode: 0o600 });
  res.writeHead(200, { "content-type": "text/html" }).end("<h2>Done — Smashers can now save profile photos to this Drive. You can close this tab.</h2>");
  console.log(`✓ Permission given. Refresh token saved to ${OUT} (private file).`);
  console.log("  Next: Netlify → Site configuration → Environment variables → add");
  console.log("  GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET and GOOGLE_DRIVE_REFRESH_TOKEN (the file's contents),");
  console.log("  then redeploy. Never paste the token into chat or the repo.");
  server.close();
});

server.listen(0, "127.0.0.1", () => {
  const port = (server.address() as { port: number }).port;
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `http://127.0.0.1:${port}/callback`,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  console.log("Open this link, sign in with the club's Google account (the Drive for the photos), and press Allow:\n");
  console.log(auth.toString() + "\n");
});
