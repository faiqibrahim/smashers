import { createSign } from "node:crypto";

/**
 * Read-only Google Drive access for site photos (docs/13-sheets-schema.md
 * "Images"). Uses the same service account as the Sheets backend, with the
 * `drive.readonly` scope: it can only read files shared with that account (the
 * owner's "Smashers images" folder), never change them.
 */

export interface DriveCredentials {
  clientEmail: string;
  /** PEM; literal `\n` sequences (as stored in env vars) are accepted. */
  privateKey: string;
}

export interface DriveImage {
  data: Uint8Array;
  contentType: string;
}

export interface DriveClient {
  /** The image's bytes, or `null` if it doesn't exist / isn't shared / isn't an image / is too large. */
  getImage(fileId: string): Promise<DriveImage | null>;
  /** Every photo shared with the app's account (id + file name), newest first; cached a minute. */
  listImages(): Promise<{ id: string; name: string }[]>;
}

/** Larger originals are refused unless Drive can give a resized copy. */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
/**
 * Originals above this are fetched as Drive's resized copy instead (`RESIZED`
 * px on the long side): a 108-MP phone photo is 20+ MB, its copy ~700 KB and
 * looks the same on any screen (client photos, 2026-12-26).
 */
export const RESIZE_ABOVE_BYTES = 700 * 1024; // was 3 MB; 2 MB posters made the first view take ~6 s (2027-01-02)
const RESIZED = 1600;
const MEMORY_TTL_MS = 10 * 60_000;
const MEMORY_MAX = 40;
const LIST_TTL_MS = 60_000;

export function createDriveClient(creds: DriveCredentials, fetchImpl: typeof fetch = fetch): DriveClient {
  const key = creds.privateKey.replace(/\\n/g, "\n");
  let token: { value: string; exp: number } | null = null;
  // Warm-instance cache so a page full of photos doesn't hit Drive for each one.
  const memory = new Map<string, { at: number; image: DriveImage | null }>();
  let listed: { at: number; files: { id: string; name: string }[] } | null = null;

  async function accessToken(): Promise<string> {
    const nowS = Math.floor(Date.now() / 1000);
    if (token && token.exp - 300 > nowS) return token.value;
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
      iss: creds.clientEmail,
      scope: "https://www.googleapis.com/auth/drive.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowS,
      exp: nowS + 3600,
    })}`;
    const sig = createSign("RSA-SHA256").update(unsigned).sign(key, "base64url");
    const res = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Google auth failed: ${res.status}`);
    const json = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: json.access_token, exp: nowS + json.expires_in };
    return token.value;
  }

  async function load(fileId: string): Promise<DriveImage | null> {
    const auth = { authorization: `Bearer ${await accessToken()}` };
    const base = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`;
    const meta = await fetchImpl(`${base}?fields=mimeType,size,trashed,thumbnailLink&supportsAllDrives=true`, {
      headers: auth,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (meta.status === 404 || meta.status === 403) return null; // missing or not shared with us
    if (!meta.ok) throw new Error(`Drive metadata ${meta.status}`);
    const m = (await meta.json()) as { mimeType?: string; size?: string; trashed?: boolean; thumbnailLink?: string };
    if (m.trashed || !m.mimeType?.startsWith("image/")) return null;
    const size = Number(m.size ?? 0);
    if (size > RESIZE_ABOVE_BYTES && m.thumbnailLink) {
      const resized = await fetchImpl(m.thumbnailLink.replace(/=s\d+(-[\w-]+)?$/, "") + `=s${RESIZED}`, {
        headers: auth,
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      }).catch(() => null);
      const type = resized?.headers.get("content-type") ?? "";
      if (resized?.ok && type.startsWith("image/")) {
        const data = new Uint8Array(await resized.arrayBuffer());
        if (data.byteLength > 0 && data.byteLength <= MAX_IMAGE_BYTES) return { data, contentType: type.split(";")[0] };
      }
    }
    if (size > MAX_IMAGE_BYTES) return null;
    const res = await fetchImpl(`${base}?alt=media&supportsAllDrives=true`, {
      headers: auth,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Drive download ${res.status}`);
    const data = new Uint8Array(await res.arrayBuffer());
    if (data.byteLength > MAX_IMAGE_BYTES) return null;
    return { data, contentType: m.mimeType };
  }

  return {
    async listImages() {
      if (listed && Date.now() - listed.at < LIST_TTL_MS) return listed.files;
      const files: { id: string; name: string }[] = [];
      let pageToken = "";
      do {
        const q = encodeURIComponent("trashed = false and mimeType contains 'image/'");
        const res = await fetchImpl(
          `https://www.googleapis.com/drive/v3/files?q=${q}&fields=nextPageToken,files(id,name)&orderBy=modifiedTime desc` +
            `&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true${pageToken ? `&pageToken=${pageToken}` : ""}`,
          { headers: { authorization: `Bearer ${await accessToken()}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) },
        );
        if (!res.ok) throw new Error(`Drive list ${res.status}`);
        const page = (await res.json()) as { nextPageToken?: string; files?: { id: string; name: string }[] };
        files.push(...(page.files ?? []));
        pageToken = page.nextPageToken ?? "";
      } while (pageToken && files.length < 5000);
      listed = { at: Date.now(), files };
      return files;
    },
    async getImage(fileId) {
      const hit = memory.get(fileId);
      if (hit && Date.now() - hit.at < MEMORY_TTL_MS) return hit.image;
      const image = await load(fileId);
      if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value!);
      memory.set(fileId, { at: Date.now(), image });
      return image;
    },
  };
}
