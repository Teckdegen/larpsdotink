import { trending } from "@/lib/sources/trending";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The Ink tokens people are trading most right now. */
export async function GET() {
  const tokens = await trending();
  if (!tokens) return Response.json({ error: "Trending is down right now" }, { status: 502 });
  return Response.json({ tokens }, { headers: { "cache-control": "public, s-maxage=120, stale-while-revalidate=600" } });
}
