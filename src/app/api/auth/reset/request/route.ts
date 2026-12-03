import type { NextRequest } from "next/server";
import { body, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Forgot password: send a 6-digit code by WhatsApp. Same answer for unknown phones. */
export const POST = handle(async (req: NextRequest) => {
  const { phone } = await body<{ phone: string }>(req);
  return json(await getService().requestPasswordReset(phone));
});
