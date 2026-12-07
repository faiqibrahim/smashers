import type { NextRequest } from "next/server";
import type { NewRegistration } from "@/lib/data/types";
import { body, clientIp, getCaller, getService, handle, json } from "@/server/http";
import { HttpError } from "@/server/service";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: NextRequest) =>
  json(await getService().listRegistrations(getCaller(req))),
);

/**
 * Logged-in customers register themselves; idempotent; 409 when the event is
 * full. A paid registration is multipart: `data` (the JSON registration) +
 * `file` (the bank-transfer screenshot) → `awaiting` staff approval. Plain JSON
 * still works for free events and staff.
 */
export const POST = handle(async (req: NextRequest) => {
  const caller = getCaller(req);
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const raw = form?.get("data");
    const file = form?.get("file");
    let input: NewRegistration;
    try {
      input = JSON.parse(typeof raw === "string" ? raw : "") as NewRegistration;
    } catch {
      throw new HttpError(400, "bad-request", "Invalid registration.");
    }
    const shot = file instanceof Blob
      ? { data: new Uint8Array(await file.arrayBuffer()), contentType: file.type }
      : undefined;
    return json(await getService().createRegistration(caller, input, shot, clientIp(req)), 201);
  }
  return json(await getService().createRegistration(caller, await body<NewRegistration>(req), undefined, clientIp(req)), 201);
});
