import type { NextRequest } from "next/server";
import { getCaller, getService, handle, json } from "@/server/http";
import { HttpError } from "@/server/service";

export const dynamic = "force-dynamic";

/** Upload / replace the logged-in customer's profile picture (multipart field `file`). */
export const POST = handle(async (req: NextRequest) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob)) throw new HttpError(400, "bad-request", "Please choose a photo.");
  const data = new Uint8Array(await file.arrayBuffer());
  return json(await getService().setPhoto(getCaller(req), { data, contentType: file.type }));
});

/** Remove the profile picture. */
export const DELETE = handle(async (req: NextRequest) => json(await getService().removePhoto(getCaller(req))));
