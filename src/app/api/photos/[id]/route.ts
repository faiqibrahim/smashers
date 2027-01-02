import type { NextRequest } from "next/server";
import { getService, handle } from "@/server/http";

export const dynamic = "force-dynamic";

const notFound = () =>
  new Response("Not found", { status: 404, headers: { "cache-control": "public, max-age=60" } });

/**
 * A player's profile picture (src/server/photos.ts). Only pictures a customer
 * currently uses are served. A new upload gets a new id (new URL), so long
 * caching is safe: a changed photo shows at once everywhere.
 */
export const GET = handle(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const photo = await getService().getPhoto(id);
  if (!photo) return notFound();
  return new Response(photo.data as BodyInit, {
    headers: {
      "content-type": photo.contentType,
      "cache-control": "public, max-age=86400, s-maxage=604800, immutable",
      "x-content-type-options": "nosniff",
    },
  });
});
