import type { NextRequest } from "next/server";
import type { Booking } from "@/types";
import { body, getCaller, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Customers may only cancel their own upcoming booking; staff may patch anything. */
export const PATCH = handle(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return json(await getService().updateBooking(getCaller(req), id, await body<Partial<Booking>>(req)));
});
