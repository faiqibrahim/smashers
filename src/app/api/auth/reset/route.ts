import type { NextRequest } from "next/server";
import { body, getResetPhone, getService, handle, json, setCustomerCookie, setResetCookie } from "@/server/http";
import { HttpError } from "@/server/service";

export const dynamic = "force-dynamic";

/** Forgot password step 3: the new password for the number verified in the last 15 minutes. */
export const POST = handle(async (req: NextRequest) => {
  const phone = getResetPhone(req);
  if (!phone) throw new HttpError(401, "verify-first", "Your code has expired — please request a new one.");
  const { password, remember } = await body<{ password: string; remember?: boolean }>(req);
  const res = await getService().resetPassword(phone, password);
  if (!res.ok || !res.session) return json(res, 400);
  return setResetCookie(setCustomerCookie(json(res), res.session, remember !== false), null);
});
