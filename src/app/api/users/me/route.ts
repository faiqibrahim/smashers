import type { NextRequest } from "next/server";
import type { ProfileUpdate } from "@/lib/data/types";
import { body, getCaller, getService, handle, json, refreshCustomerCookie } from "@/server/http";

export const dynamic = "force-dynamic";

/** The logged-in customer's own profile (or `null`). */
export const GET = handle(async (req: NextRequest) => json(await getService().getProfile(getCaller(req))));

/** Change name / email; the session cookie is re-issued with the new name. */
export const PATCH = handle(async (req: NextRequest) => {
  const res = await getService().updateProfile(getCaller(req), await body<ProfileUpdate>(req));
  return res.session ? refreshCustomerCookie(req, json(res), res.session) : json(res);
});
