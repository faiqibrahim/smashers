import type { NextRequest } from "next/server";
import { body, getService, handle, json, setCustomerCookie, setSignupCookie } from "@/server/http";

export const dynamic = "force-dynamic";

/**
 * Check the WhatsApp code. A known customer is logged in (`remember` = 30-day
 * cookie, else until the browser closes); a new number gets a short-lived
 * "verified" cookie and must then POST name + email to /api/auth/signup.
 */
export const POST = handle(async (req: NextRequest) => {
  const { phone, code, remember } = await body<{ phone: string; code: string; remember?: boolean }>(req);
  const res = await getService().verifyLoginCode(phone, code);
  if (!res.ok) return json(res, 400);
  if (res.session) return setSignupCookie(setCustomerCookie(json(res), res.session, remember !== false), null);
  return setSignupCookie(json(res), res.phone ?? null);
});
