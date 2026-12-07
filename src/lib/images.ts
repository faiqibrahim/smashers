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

/** The URL the site loads a Drive file from. */
export function imageSrc(fileId: string): string {
  return `/api/images/${fileId}`;
}

/**
 * What an `image` cell refers to → its `src`, or "" when nothing usable: the id
 * of an (active) Images row, or a Drive link / file id pasted directly.
 */
export function resolveImage(ref: string, images: SiteImage[]): string {
  const v = (ref ?? "").trim();
  if (!v) return "";
  const named = images.find((i) => i.id.toLowerCase() === v.toLowerCase());
  if (named) return named.src;
  const fileId = driveFileId(v);
  return fileId ? imageSrc(fileId) : "";
}

/** The active images of one group, in order (for slideshows / galleries). */
export function imagesIn(images: SiteImage[], group: string): SiteImage[] {
  const g = group.trim().toLowerCase();
  return images.filter((i) => i.group === g).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
