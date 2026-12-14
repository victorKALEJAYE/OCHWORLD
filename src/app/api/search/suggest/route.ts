import { NextResponse, type NextRequest } from "next/server";
import { suggestAreas } from "@/algorithms/search-intent";
import { getAreaDictionary, suggestListings } from "@/server/search/queries";

/**
 * GET /api/search/suggest?q=… → { areas, listings } for the search box.
 * Public data only (published listings), the same for every visitor, so the
 * CDN may cache each query for a minute. Queries are not logged or stored.
 */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 100).trim();
  if (q.length < 2) return NextResponse.json({ areas: [], listings: [] });

  // One half failing (for example before migration 17 is applied) still returns the other.
  const [areas, listings] = await Promise.allSettled([getAreaDictionary(), suggestListings(q)]);
  for (const r of [areas, listings]) if (r.status === "rejected") console.error(r.reason);
  const body = {
    areas: areas.status === "fulfilled" ? suggestAreas(q, areas.value, 4) : [],
    listings: listings.status === "fulfilled" ? listings.value : [],
  };
  const complete = areas.status === "fulfilled" && listings.status === "fulfilled";
  return NextResponse.json(body, {
    // Only complete answers are cached, so a passing failure isn't served for a minute.
    headers: { "Cache-Control": complete ? "public, s-maxage=60, stale-while-revalidate=300" : "no-store" },
  });
}
