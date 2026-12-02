import type { NextRequest } from "next/server";
import type { Config } from "@/types";
import { body, getCaller, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Public site config (the staff passcode is never included). */
export const GET = handle(async () => json(await getService().getConfig()));

/** Staff only: replace the config (Settings / Rates / Events / Maintenance tabs). */
export const PUT = handle(async (req: NextRequest) =>
  json(await getService().saveConfig(getCaller(req), await body<Config>(req))),
);
