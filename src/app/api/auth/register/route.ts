import type { NextRequest } from "next/server";
import type { NewUser } from "@/lib/data/types";
import { body, getService, handle, json, setCustomerCookie } from "@/server/http";

export const dynamic = "force-dynamic";

export const POST = handle(async (req: NextRequest) => {
  const input = await body<NewUser>(req);
  const res = await getService().register(input);
  return res.ok ? setCustomerCookie(json(res), res.session, input.remember === true) : json(res);
});
