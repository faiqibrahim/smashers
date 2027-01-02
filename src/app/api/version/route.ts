export const dynamic = "force-dynamic";

/** The build the server runs (see next.config `NEXT_PUBLIC_BUILD_ID`); the app compares it with its own. */
export function GET() {
  return Response.json(
    { build: process.env.NEXT_PUBLIC_BUILD_ID ?? "" },
    { headers: { "cache-control": "no-store" } },
  );
}
