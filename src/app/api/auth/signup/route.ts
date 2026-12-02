import type { NextRequest } from "next/server";
import {
  body,
  getService,
  getSignupPhone,
  handle,
  json,
  setCustomerCookie,
  setSignupCookie,
} from "@/server/http";
import { HttpError } from "@/server/service";

export const dynamic = "force-dynamic";

/** Finish sign-up for a number verified in the last 15 minutes. */
export const POST = handle(async (req: NextRequest) => {
  const phone = getSignupPhone(req);
  if (!phone) throw new HttpError(401, "verify-first", "Please verify your WhatsApp number again.");
  const { firstName, lastName } = await body<{ firstName: string; lastName: string }>(req);
  const session = await getService().completeSignup(phone, firstName, lastName);
  return setSignupCookie(setCustomerCookie(json({ ok: true, session }), session), null);
});
