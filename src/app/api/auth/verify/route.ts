import type { NextRequest } from "next/server";
import { body, getService, handle, json, setResetCookie } from "@/server/http";

export const dynamic = "force-dynamic";

/** Forgot password step 2: check the code → a 15-minute cookie unlocks /api/auth/reset. */
export const POST = handle(async (req: NextRequest) => {
  const { phone, code } = await body<{ phone: string; code: string }>(req);
  const res = await getService().verifyCode(phone, code, "reset");
  if (!res.ok) return json(res, 400);
  return setResetCookie(json(res), res.phone ?? null);
});
