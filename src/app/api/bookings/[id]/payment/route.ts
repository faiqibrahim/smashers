import type { NextRequest } from "next/server";
import { clientIp, getCaller, getService, handle, json } from "@/server/http";
import { HttpError } from "@/server/service";

export const dynamic = "force-dynamic";

/** Upload the bank-transfer screenshot (multipart field `file`) for a held booking. */
export const POST = handle(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob)) throw new HttpError(400, "bad-request", "Please attach the payment screenshot.");
  const data = new Uint8Array(await file.arrayBuffer());
  return json(await getService().submitPayment(getCaller(req), id, { data, contentType: file.type }, clientIp(req)));
});
