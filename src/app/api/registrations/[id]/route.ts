import type { NextRequest } from "next/server";
import type { Registration } from "@/types";
import { body, getCaller, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

export const PATCH = handle(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  return json(
    await getService().updateRegistration(getCaller(req), id, await body<Partial<Registration>>(req)),
  );
});
