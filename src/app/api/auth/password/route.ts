import type { NextRequest } from "next/server";
import { body, getCaller, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Logged in: change the password (`{ current, next }`). A wrong current password → `{ ok: false, error: "bad-password" }`. */
export const POST = handle(async (req: NextRequest) => {
  const { current, next } = await body<{ current: string; next: string }>(req);
  return json(await getService().changePassword(getCaller(req), current, next));
});
