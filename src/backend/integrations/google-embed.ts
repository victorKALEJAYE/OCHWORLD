/**
 * Key for the Google route map on the booking form (Maps Embed API: free, no
 * usage limit). Visitors can see it in the map's address, so it must be a key
 * of its own, limited in Google Cloud to our websites and to the Maps Embed
 * API. Without it the form shows the drawn trip only.
 */
export function mapsEmbedKey(): string | undefined {
  return process.env.GOOGLE_MAPS_EMBED_KEY?.trim() || undefined;
}

/**
 * Key for the Explore map on Google Maps (owner, 28 Dec 2026): Maps JavaScript
 * API and Places API (New). Visitors can see it, so in Google Cloud it must be
 * limited to our websites and those two APIs, with daily quotas so it can't run
 * up a bill. Without it Explore uses the free street map.
 */
export function mapsBrowserKey(): string | undefined {
  return process.env.GOOGLE_MAPS_BROWSER_KEY?.trim() || undefined;
}
