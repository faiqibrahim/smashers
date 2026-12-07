import type { NextRequest } from "next/server";
import { body, clientIp, getService, handle, json, setCustomerCookie } from "@/server/http";

export const dynamic = "force-dynamic";

/** Phone + password → session cookie (`remember` = 30 days, else until the browser closes). */
export const POST = handle(async (req: NextRequest) => {
  const { phone, password, remember } = await body<{ phone: string; password: string; remember?: boolean }>(req);
  const res = await getService().login(phone, password, clientIp(req));
  if (!res.ok || !res.session) return json(res, res.error === "rate-limited" ? 429 : 400);
  return setCustomerCookie(json(res), res.session, remember !== false);
});
