import type { NextRequest } from "next/server";
import { getDrive, getService, handle } from "@/server/http";
import { isDriveFileId } from "@/lib/images";

export const dynamic = "force-dynamic";

/** Browsers keep a photo an hour; Netlify's CDN a day (and serves a stale copy while it refreshes). */
const CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

const notFound = () =>
  new Response("Not found", { status: 404, headers: { "cache-control": "public, max-age=60" } });

/**
 * A site photo from the owner's Google Drive folder. Only files the sheet uses
 * (Images tab rows + Events `image`) are served — never any other file the app's
 * Google account can read (e.g. the spreadsheet itself).
 */
export const GET = handle(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  if (!isDriveFileId(id)) return notFound();
  const cfg = await getService().getConfig();
  const used = new Set([
    ...cfg.images.map((i) => i.fileId),
    ...cfg.events.map((e) => e.image?.replace(/^\/api\/images\//, "")).filter(Boolean),
    ...cfg.tableList.map((t) => t.image?.replace(/^\/api\/images\//, "")).filter(Boolean),
    cfg.bankQr.replace(/^\/api\/images\//, ""),
  ].filter(Boolean));
  if (!used.has(id)) return notFound();
  const image = await getDrive().getImage(id);
  if (!image) return notFound();
  return new Response(image.data as BodyInit, {
    headers: {
      "content-type": image.contentType,
      "cache-control": CACHE,
      // durable: one copy shared by every Netlify edge (a cold region doesn't go back to Drive).
      "netlify-cdn-cache-control": "public, durable, max-age=86400, stale-while-revalidate=604800",
      "x-content-type-options": "nosniff",
    },
  });
});
