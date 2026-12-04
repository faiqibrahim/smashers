import type { NextRequest } from "next/server";
import { getCaller, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/**
 * Staff-only catch-up for the accounting sync: posts anything the automatic
 * after-response sync missed. Append-only and safe to re-run. Does nothing
 * unless Settings accountingSync = TRUE and accountingFrom is set.
 */
export const POST = handle(async (req: NextRequest) =>
  json(await getService().syncAccounting(getCaller(req))),
);
