import type { NextRequest } from "next/server";
import { getCaller, handle, json, setCustomerCookie } from "@/server/http";

export const dynamic = "force-dynamic";

/** The logged-in customer from the signed cookie, or `null`. */
export const GET = handle(async (req: NextRequest) => json(getCaller(req).customer));

/** Log out. */
export const DELETE = handle(async () => setCustomerCookie(json(null), null));
