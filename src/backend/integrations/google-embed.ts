/**
 * Key for the Explore and booking maps on Google Maps (owner, 28 Dec 2026): Maps
 * JavaScript API, Places API (New) and Routes API. Visitors can see it, so in Google Cloud it must be
 * limited to our websites and those three APIs, with daily quotas so it can't run
 * up a bill. Without it both use the free street map.
 */
export function mapsBrowserKey(): string | undefined {
  return process.env.GOOGLE_MAPS_BROWSER_KEY?.trim() || undefined;
}
