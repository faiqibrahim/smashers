import type { NextRequest } from "next/server";
import type { BookingChange } from "@/lib/data/types";
import { body, clientIp, getCaller, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** A customer moves their own confirmed booking (new date / start / tables; same length + session). */
export const POST = handle(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return json(await getService().changeBooking(getCaller(req), id, await body<BookingChange>(req), clientIp(req)));
});
