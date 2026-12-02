import type { NextRequest } from "next/server";
import type { User } from "@/types";
import { body, getCaller, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Staff only. Passwords are never returned (`password: null`; see `walkIn`). */
export const GET = handle(async (req: NextRequest) =>
  json(await getService().listUsers(getCaller(req))),
);

/** Staff only: upsert a customer by phone (walk-ins, edits). Never sets passwords. */
export const PUT = handle(async (req: NextRequest) =>
  json(await getService().saveUser(getCaller(req), await body<User>(req))),
);
