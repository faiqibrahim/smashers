/**
 * Players' profile pictures (client, 2026-12-25). Two homes, same interface:
 *
 * - **Google Drive** (production): saved in the club's own Drive, in a folder
 *   "Smashers players", through the Drive owner's one-time permission
 *   (OAuth refresh token, `drive.file` scope — the app can only see and change
 *   files it created itself, never the rest of the Drive). A service account
 *   can't do this: it has no Drive storage of its own. Set up with
 *   `scripts/drive-auth.mts` (docs/13-sheets-schema.md "Profile photos").
 * - **App storage** (Netlify Blobs / `.data/` locally) until that's set up, so
 *   uploads work everywhere.
 *
 * The Customers `photo` cell holds a reference: `drive:<fileId>` or `app:<key>`.
 */

import type { KV } from "./storage";

export interface Photo {
  data: Uint8Array;
  contentType: string;
}

export interface PhotoStore {
  where: "drive" | "app";
  /** Save a picture; returns the reference for the Customers `photo` cell. */
  put(photo: Photo, name: string): Promise<string>;
  get(ref: string): Promise<Photo | null>;
  /** Remove an old picture (Drive: to the trash; recoverable for 30 days). */
  remove(ref: string): Promise<void>;
}

/** The public id in a photo URL (`/api/photos/<id>`) for a stored reference. */
export function photoId(ref: string): string {
  return ref.replace(/^(drive|app):/, "").replace(/^photos\//, "");
}

export interface DriveOAuth {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  /** A folder id to save into; blank = the app's own "Smashers players" folder (created on first use). */
  folderId?: string;
}

export const PHOTO_FOLDER = "Smashers players";
const API = "https://www.googleapis.com/drive/v3/files";

export function createDrivePhotos(creds: DriveOAuth, fetchImpl: typeof fetch = fetch): PhotoStore {
  let token: { value: string; exp: number } | null = null;
  let folder = creds.folderId ?? "";

  async function accessToken(): Promise<string> {
    if (token && token.exp - 60_000 > Date.now()) return token.value;
    const res = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        refresh_token: creds.refreshToken,
        grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Drive sign-in failed: ${res.status} (has the permission been removed?)`);
    const json = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: json.access_token, exp: Date.now() + json.expires_in * 1000 };
    return token.value;
  }

  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    return fetchImpl(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${await accessToken()}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  }

  /** The "Smashers players" folder the app made (found again by name, else created). */
  async function folderId(): Promise<string> {
    if (folder) return folder;
    const q = encodeURIComponent(`name = '${PHOTO_FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
    const found = await call(`${API}?q=${q}&fields=files(id)&pageSize=1`);
    if (!found.ok) throw new Error(`Drive folder lookup ${found.status}`);
    const id = ((await found.json()) as { files?: { id: string }[] }).files?.[0]?.id;
    if (id) return (folder = id);
    const made = await call(`${API}?fields=id`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: PHOTO_FOLDER, mimeType: "application/vnd.google-apps.folder" }),
    });
    if (!made.ok) throw new Error(`Drive folder create ${made.status}`);
    return (folder = ((await made.json()) as { id: string }).id);
  }

  return {
    where: "drive",
    async put(photo, name) {
      const boundary = `smashers${Date.now().toString(36)}`;
      const meta = JSON.stringify({ name, parents: [await folderId()], mimeType: photo.contentType });
      const head = `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: ${photo.contentType}\r\n\r\n`;
      const tail = `\r\n--${boundary}--`;
      const body = new Uint8Array([...new TextEncoder().encode(head), ...photo.data, ...new TextEncoder().encode(tail)]);
      const res = await call("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
        method: "POST",
        headers: { "content-type": `multipart/related; boundary=${boundary}` },
        body,
      });
      if (!res.ok) throw new Error(`Drive upload ${res.status}`);
      return `drive:${((await res.json()) as { id: string }).id}`;
    },
    async get(ref) {
      if (!ref.startsWith("drive:")) return null;
      const res = await call(`${API}/${encodeURIComponent(photoId(ref))}?alt=media`);
      if (res.status === 404 || res.status === 403) return null;
      if (!res.ok) throw new Error(`Drive download ${res.status}`);
      return { data: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get("content-type") || "image/jpeg" };
    },
    async remove(ref) {
      if (!ref.startsWith("drive:")) return;
      await call(`${API}/${encodeURIComponent(photoId(ref))}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ trashed: true }),
      });
    },
  };
}

/** App storage (no Google setup needed): `app:photos/<random>`. */
export function createAppPhotos(kv: KV): PhotoStore {
  return {
    where: "app",
    async put(photo) {
      const key = `photos/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      await kv.putFile(key, photo.data, photo.contentType);
      return `app:${key}`;
    },
    async get(ref) {
      return ref.startsWith("app:") ? kv.getFile(ref.slice(4)) : null;
    },
    async remove(ref) {
      if (ref.startsWith("app:")) await kv.delete(ref.slice(4)).catch(() => undefined);
    },
  };
}

/** Reads any reference (a player may have an older app-stored photo after Drive is switched on). */
export function combinedPhotos(primary: PhotoStore, others: PhotoStore[]): PhotoStore {
  const all = [primary, ...others];
  const owner = (ref: string) => all.find((s) => ref.startsWith(`${s.where}:`));
  return {
    where: primary.where,
    put: (photo, name) => primary.put(photo, name),
    get: async (ref) => (await owner(ref)?.get(ref)) ?? null,
    remove: async (ref) => {
      await owner(ref)?.remove(ref);
    },
  };
}
