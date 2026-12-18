"use client";

import { nearestArea } from "@/algorithms/location";
import { getAreaCentres, type AreaCentre } from "@/backend/discovery/actions";

export type FoundArea = { ok: true; area: AreaCentre } | { ok: false; reason: "unsupported" | "denied" | "unavailable" | "outside" };

/**
 * Asks the browser for the visitor's position (the browser shows its own
 * permission prompt the first time), turns it into the nearest Abuja area
 * here in the browser and returns only that area. The coordinates are
 * dropped at once: they never reach the server or any storage.
 */
export async function findMyArea(): Promise<FoundArea> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) return { ok: false, reason: "unsupported" };
  const position = await new Promise<GeolocationPosition | GeolocationPositionError>((resolve) =>
    navigator.geolocation.getCurrentPosition(resolve, resolve, { enableHighAccuracy: false, maximumAge: 10 * 60 * 1000, timeout: 10_000 })
  );
  if (!("coords" in position)) return { ok: false, reason: position.code === position.PERMISSION_DENIED ? "denied" : "unavailable" };
  const areas = await getAreaCentres().catch((): AreaCentre[] => []);
  const slug = nearestArea([position.coords.latitude, position.coords.longitude], areas);
  const area = areas.find((a) => a.slug === slug);
  return area ? { ok: true, area } : { ok: false, reason: "outside" };
}

/** True when this site already has location permission (no prompt would appear). */
export async function locationAlreadyAllowed(): Promise<boolean> {
  try {
    const status = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
    return status?.state === "granted";
  } catch {
    return false;
  }
}

export const LOCATION_MESSAGES: Record<Exclude<FoundArea, { ok: true }>["reason"], string> = {
  unsupported: "This browser can't share a location. You can pick your area instead.",
  denied: "Location is blocked in your browser. You can still browse everything, or pick your area instead.",
  unavailable: "We couldn't get your location just now. You can try again later or pick your area.",
  outside: "You seem to be outside Abuja, so we'll keep showing homes from all over the city.",
};
