import type { NextRequest } from "next/server";
import { body, getService, handle, json, setCustomerCookie } from "@/server/http";

export const dynamic = "force-dynamic";

/** Code + new password → password changed and logged in. */
export const POST = handle(async (req: NextRequest) => {
  const { phone, code, password, remember } = await body<{
    phone: string;
    code: string;
    password: string;
    remember?: boolean;
  }>(req);
  const res = await getService().resetPassword(phone, code, password);
  return res.ok ? setCustomerCookie(json(res), res.session, remember === true) : json(res);
});
