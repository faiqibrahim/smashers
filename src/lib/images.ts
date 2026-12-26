/**
 * Site images (docs/13-sheets-schema.md "Images"): the owner keeps photos in a
 * Google Drive folder shared with the app's Google account, lists them in the
 * sheet's Images tab, and points events (and later slideshows / galleries) at
 * them. The browser loads them through `/api/images/<driveFileId>` — never the
 * Drive link itself. Pure helpers, shared by the server codec and the UI.
 */

/** One photo from the Images tab (active rows only reach the site). */
export interface SiteImage {
  /** The owner's short name, e.g. "league-banner" (what other tabs refer to). */
  id: string;
  /** Google Drive file id. */
  fileId: string;
  /** Where the site loads it from: `/api/images/<fileId>`. */
  src: string;
  /** Which part of the site it belongs to: "events", "slideshow", "club", "gallery", … */
  group: string;
  /** Caption + alt text. */
  title: string;
  /** Position within its group (1, 2, 3 …). */
  order: number;
  /** Where tapping it goes (offer banners): `#book`, `https://…`, `/…`; absent = not clickable. */
  url?: string;
}

/**
 * A safe click target from the sheet: a page section (`#book`), a site path
 * (`/…`) or a web / WhatsApp link (`https://…`, `wa.me/…`). Anything else → "".
 */
export function safeUrl(v: string): string {
  const t = (v ?? "").trim();
  if (!t || /\s/.test(t)) return "";
  if (/^#[A-Za-z][\w-]*$/.test(t)) return t;
  if (/^\/(?!\/)/.test(t)) return t;
  if (/^https?:\/\/[^/]+\.[^/]+/i.test(t)) return t;
  if (/^(wa\.me\/|www\.[^/]+\.[a-z]{2,})/i.test(t)) return `https://${t}`;
  return "";
}

/** Drive file ids are URL-safe base64-ish strings (typically 25–44 characters). */
const FILE_ID = /^[A-Za-z0-9_-]{20,100}$/;

export function isDriveFileId(v: string): boolean {
  return FILE_ID.test(v);
}

/**
 * The Drive file id in anything the owner might paste: a share link
 * (`…/file/d/<id>/view?usp=sharing`), an open / uc / thumbnail link
 * (`…?id=<id>`), a Docs-style link, or the bare id. `null` when there is none.
 */
export function driveFileId(link: string): string | null {
  const v = (link ?? "").trim();
  if (!v) return null;
  if (isDriveFileId(v)) return v;
  const path = /\/(?:file\/)?d\/([A-Za-z0-9_-]{20,100})/.exec(v);
  if (path) return path[1];
  const query = /[?&]id=([A-Za-z0-9_-]{20,100})/.exec(v);
  if (query) return query[1];
  return null;
}

/**
 * Photo file names in the shared Drive folder → file id, so the owner can type
 * `league.jpg` (or just `league`) instead of pasting a link. Keys are lower-case;
 * the first file wins a clash (pass files newest first).
 */
export type DriveNames = Map<string, string>;

export function buildDriveNames(files: { id: string; name: string }[]): DriveNames {
  const names: DriveNames = new Map();
  for (const f of files) {
    const full = f.name.trim().toLowerCase();
    if (!full) continue;
    const base = full.replace(/\.[a-z0-9]{2,5}$/, "");
    for (const k of base && base !== full ? [full, base] : [full]) if (!names.has(k)) names.set(k, f.id);
  }
  return names;
}

/** Could this cell be a file name (rather than a link)? Links contain "/". */
export function mayBeFileName(v: string): boolean {
  const t = (v ?? "").trim();
  return !!t && !t.includes("/");
}

/**
 * The Drive file id an owner's cell points at: a link, a file name from the
 * shared folder (with or without extension, any case), or a bare file id.
 */
export function lookupFileId(ref: string, names?: DriveNames): string | null {
  const v = (ref ?? "").trim();
  if (!v) return null;
  if (!mayBeFileName(v)) return driveFileId(v);
  const named = names?.get(v.toLowerCase());
  if (named) return named;
  return isDriveFileId(v) ? v : null;
}

/** The URL the site loads a Drive file from. */
export function imageSrc(fileId: string): string {
  return `/api/images/${fileId}`;
}

/**
 * What an `image` cell refers to → its `src`, or "" when nothing usable: the id
 * of an (active) Images row, a Drive link, a photo's file name in the shared
 * folder, or a bare file id.
 */
export function resolveImage(ref: string, images: SiteImage[], names?: DriveNames): string {
  const v = (ref ?? "").trim();
  if (!v) return "";
  const named = images.find((i) => i.id.toLowerCase() === v.toLowerCase());
  if (named) return named.src;
  const fileId = lookupFileId(v, names);
  return fileId ? imageSrc(fileId) : "";
}

/** The active images of one group, in order (for slideshows / galleries). */
export function imagesIn(images: SiteImage[], group: string): SiteImage[] {
  const g = group.trim().toLowerCase();
  return images.filter((i) => i.group === g).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
