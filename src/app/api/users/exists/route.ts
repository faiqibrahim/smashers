import type { NextRequest } from "next/server";
import { getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** `?phone=` → `{ exists }`: the sign-up form warns when a number is already registered. */
export const GET = handle(async (req: NextRequest) => {
  const phone = req.nextUrl.searchParams.get("phone") ?? "";
  return json({ exists: phone ? await getService().phoneRegistered(phone) : false });
});
