/** An area with the approximate centre we already show publicly. */
export type RoutePoint = { slug: string; name: string; centre: [number, number] | null };

/**
 * Google Maps Embed address for a drive between two areas, or null when there
 * is nothing to draw. Area centres only: never a listing's pin or the pickup
 * address the customer typed.
 */
export function routeMapUrl(key: string | undefined, from: RoutePoint | undefined, to: RoutePoint | undefined): string | null {
  if (!key || !from?.centre || !to?.centre || from.slug === to.slug) return null;
  const params = new URLSearchParams({
    key,
    origin: from.centre.join(","),
    destination: to.centre.join(","),
    mode: "driving",
    units: "metric",
    region: "ng",
  });
  return `https://www.google.com/maps/embed/v1/directions?${params}`;
}
