import type { NextRequest } from "next/server";
import type { NewUser } from "@/lib/data/types";
import { body, getService, handle, json, setCustomerCookie } from "@/server/http";

export const dynamic = "force-dynamic";

/** Sign-up form + WhatsApp code → account created and logged in. */
export const POST = handle(async (req: NextRequest) => {
  const { remember, ...input } = await body<NewUser & { remember?: boolean }>(req);
  const res = await getService().register(input);
  if (!res.ok || !res.session) return json(res, 400);
  return setCustomerCookie(json(res), res.session, remember !== false);
});
