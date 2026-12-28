import type { Box, LngLat } from "@/shared/explore/map";

/** [latitude, longitude], as listings and areas store them. */
export type Point = [number, number];
export type DrivingRoute = { path: LngLat[]; km: number; minutes: number };

const ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";

/**
 * One driving route from Google (Routes API, "Essentials": no live traffic).
 * Its answer may only be shown on a Google map and must not be stored.
 */
export function routeRequest(key: string, from: Point, to: Point): [string, RequestInit] {
  const at = ([latitude, longitude]: Point) => ({ location: { latLng: { latitude, longitude } } });
  return [
    ROUTES_URL,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.distanceMeters,routes.duration,routes.polyline.geoJsonLinestring" },
      body: JSON.stringify({ origin: at(from), destination: at(to), travelMode: "DRIVE", polylineEncoding: "GEO_JSON_LINESTRING", regionCode: "NG" }),
    },
  ];
}

/** Google's answer as a line, distance and time, or null when there is no road between the two. */
export function readRoute(answer: unknown): DrivingRoute | null {
  const route = (answer as { routes?: { distanceMeters?: number; duration?: string; polyline?: { geoJsonLinestring?: { coordinates?: LngLat[] } } }[] } | null)?.routes?.[0];
  const path = route?.polyline?.geoJsonLinestring?.coordinates;
  const seconds = parseInt(route?.duration ?? "", 10);
  if (!path || path.length < 2 || !Number.isFinite(seconds)) return null;
  return { path, km: (route?.distanceMeters ?? 0) / 1000, minutes: seconds / 60 };
}

/** "8.4 km, about 17 min". */
export function formatRoute({ km, minutes }: Pick<DrivingRoute, "km" | "minutes">): string {
  const m = Math.max(1, Math.round(minutes));
  const time = [m >= 60 ? `${Math.floor(m / 60)} hr` : "", m % 60 ? `${m % 60} min` : ""].filter(Boolean).join(" ");
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km, about ${time}`;
}

/** The box around some points, never smaller than a few streets. */
export function boxOfPoints(points: Point[]): Box {
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  const pad = 0.002;
  return [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad];
}

/** Turn-by-turn directions to a spot in the Google Maps app or website. */
export const directionsUrl = (to: Point) => `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: to.join(",") })}`;
/** A spot opened in Google Maps, e.g. to send to a driver. */
export const spotUrl = (at: Point) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: at.join(",") })}`;
