import type { NextRequest } from "next/server";
import { body, clientIp, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Send a 6-digit login code to a WhatsApp number (rate-limited). */
export const POST = handle(async (req: NextRequest) => {
  const { phone } = await body<{ phone: string }>(req);
  const res = await getService().requestLoginCode(phone, clientIp(req));
  return json(res, res.ok ? 200 : res.error === "rate-limited" ? 429 : 400);
});
