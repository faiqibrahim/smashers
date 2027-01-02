import type { NextRequest } from "next/server";
import type { CodePurpose } from "@/lib/data/types";
import { body, clientIp, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/**
 * Send a 6-digit WhatsApp code (rate-limited): `purpose` "signup" (the number
 * must be new) or "reset" (forgot password; the number must have an account).
 */
export const POST = handle(async (req: NextRequest) => {
  const { phone, purpose } = await body<{ phone: string; purpose: CodePurpose }>(req);
  const res = await getService().requestCode(phone, purpose, clientIp(req));
  return json(res, res.ok ? 200 : res.error === "rate-limited" || res.error === "busy" ? 429 : 400);
});
