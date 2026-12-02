import type { NextRequest } from "next/server";
import type { NewRegistration } from "@/lib/data/types";
import { body, getCaller, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: NextRequest) =>
  json(await getService().listRegistrations(getCaller(req))),
);

/** Logged-in customers register themselves; idempotent; 409 when the event is full. */
export const POST = handle(async (req: NextRequest) =>
  json(await getService().createRegistration(getCaller(req), await body<NewRegistration>(req)), 201),
);
