import type { NextRequest } from "next/server";
import { body, getService, handle, json, setCustomerCookie } from "@/server/http";

export const dynamic = "force-dynamic";

export const POST = handle(async (req: NextRequest) => {
  const { phone, password } = await body<{ phone: string; password: string }>(req);
  const res = await getService().login(phone, password);
  return res.ok ? setCustomerCookie(json(res), res.session) : json(res);
});
