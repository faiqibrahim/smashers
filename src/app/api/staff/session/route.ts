import type { NextRequest } from "next/server";
import { body, getCaller, getService, handle, json, setStaffCookie } from "@/server/http";

export const dynamic = "force-dynamic";

/** `{ unlocked }` — whether this browser holds a valid staff cookie. */
export const GET = handle(async (req: NextRequest) => json({ unlocked: getCaller(req).staff }));

/** Unlock with the passcode (env `STAFF_PASSCODE`). */
export const POST = handle(async (req: NextRequest) => {
  const { pass } = await body<{ pass: string }>(req);
  const ok = getService().verifyStaffPass(pass);
  return ok ? setStaffCookie(json({ unlocked: true }), true) : json({ unlocked: false }, 401);
});

/** Lock the staff gate. */
export const DELETE = handle(async () => setStaffCookie(json({ unlocked: false }), false));
