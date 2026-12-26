/**
 * Key for the Google route map on the booking form (Maps Embed API: free, no
 * usage limit). Visitors can see it in the map's address, so it must be a key
 * of its own, limited in Google Cloud to our websites and to the Maps Embed
 * API. Without it the form shows the drawn trip only.
 */
export function mapsEmbedKey(): string | undefined {
  return process.env.GOOGLE_MAPS_EMBED_KEY?.trim() || undefined;
}
