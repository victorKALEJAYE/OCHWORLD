import { PIN_BOUNDS } from "@/shared/validation/listing";

/**
 * Address to map point with Google's Geocoding API (owner's choice, 16 Dec
 * 2026: suggest a listing's pin from its address, then the agent drags it to
 * the right spot). Server only: GOOGLE_MAPS_API_KEY is a server variable,
 * never NEXT_PUBLIC_, and the same key the travel-times script uses. Without
 * it the listing form simply doesn't offer a suggestion. Google bills about
 * US$5 per 1,000 lookups after its monthly free allowance; we only look up
 * when an agent presses "Suggest from address".
 */

export function geocodingConfigured(): boolean {
  return Boolean(process.env.GOOGLE_MAPS_API_KEY);
}

type GeocodeResponse = {
  status: string;
  results?: { geometry: { location: { lat: number; lng: number }; location_type: string } }[];
};

/** A point inside Abuja for the address, or null when Google finds nothing there. Throws when Google refuses the request. */
export async function geocodeAbujaAddress(address: string): Promise<{ lat: number; lng: number; rough: boolean } | null> {
  const params = new URLSearchParams({
    address,
    components: "country:NG",
    bounds: `${PIN_BOUNDS.south},${PIN_BOUNDS.west}|${PIN_BOUNDS.north},${PIN_BOUNDS.east}`,
    region: "ng",
    key: process.env.GOOGLE_MAPS_API_KEY ?? "",
  });
  const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`geocoding HTTP ${res.status}`);
  const body = (await res.json()) as GeocodeResponse;
  if (body.status === "ZERO_RESULTS") return null;
  if (body.status !== "OK") throw new Error(`geocoding ${body.status}`);

  const hit = body.results?.find(({ geometry: { location: p } }) =>
    p.lat >= PIN_BOUNDS.south && p.lat <= PIN_BOUNDS.north && p.lng >= PIN_BOUNDS.west && p.lng <= PIN_BOUNDS.east
  );
  if (!hit) return null;
  const { lat, lng } = hit.geometry.location;
  // Anything short of a rooftop or street match is only the neighbourhood.
  return { lat, lng, rough: !["ROOFTOP", "RANGE_INTERPOLATED"].includes(hit.geometry.location_type) };
}
