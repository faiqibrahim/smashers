import type { NextRequest } from "next/server";
import type { NewBooking } from "@/lib/data/types";
import { body, getCaller, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** All bookings; other people's personal fields are redacted unless staff. */
export const GET = handle(async (req: NextRequest) =>
  json(await getService().listBookings(getCaller(req))),
);

/** Create a booking (guest, customer or staff). Re-checks availability; 409 on clash. */
export const POST = handle(async (req: NextRequest) =>
  json(await getService().createBooking(getCaller(req), await body<NewBooking>(req)), 201),
);
