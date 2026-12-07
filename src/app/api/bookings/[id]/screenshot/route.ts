import type { NextRequest } from "next/server";
import { getCaller, getService, handle, json, validScreenshotToken } from "@/server/http";

export const dynamic = "force-dynamic";

/** Staff only: the payment screenshot (staff cookie, or the signed link in the sheet). */
export const GET = handle(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const allowed = getCaller(req).staff || validScreenshotToken(id, req.nextUrl.searchParams.get("t"));
  if (!allowed) return json({ error: "forbidden", message: "Not allowed" }, 403);
  const file = await getService().getScreenshot(id);
  if (!file) return json({ error: "not-found", message: "No screenshot" }, 404);
  return new Response(file.data as BodyInit, {
    headers: { "content-type": file.contentType, "cache-control": "private, no-store" },
  });
});
