/**
 * Location relevance for Abuja (proposal §6, ADR-0005). Pure: data in, results out.
 * Travel time, not distance, decides how "near" an area is, and a floor keeps
 * far areas in play so location influences ranking without dictating it.
 */
import { LOCATION_DEFAULTS, type LocationConfig } from "./config";

export { LOCATION_DEFAULTS, type LocationConfig } from "./config";

/** An area with an approximate centre ([lat, lng]); null when unknown. */
export type Area = { slug: string; centre: [number, number] | null };

/** Typical car minutes from one area to another (directional). */
export type TravelTime = { from: string; to: string; minutes: number; peakMinutes?: number | null };

export type TimeOfDay = "off_peak" | "peak";

function settings(overrides?: Partial<LocationConfig>): LocationConfig {
  return { ...LOCATION_DEFAULTS, ...overrides };
}

/** 0–1: 1 for the same place, falling with travel time, never below the floor. */
export function relevanceFromMinutes(minutes: number, overrides?: Partial<LocationConfig>): number {
  const c = settings(overrides);
  if (!Number.isFinite(minutes) || minutes <= 0) return 1;
  return Math.max(c.floor, Math.exp(-minutes / c.tauMinutes));
}

/** Great-circle distance in km between two [lat, lng] points. */
export function distanceKm(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Fallback estimate when no travel time is stored: straight line × road factor at an average speed. */
export function estimateMinutes(a: Area, b: Area, overrides?: Partial<LocationConfig>): number | null {
  if (!a.centre || !b.centre) return null;
  const c = settings(overrides);
  return (distanceKm(a.centre, b.centre) * c.roadFactor * 60) / c.averageSpeedKmh;
}

export type AreaRelevance = { slug: string; relevance: number; minutes: number | null; estimated: boolean };

/**
 * Relevance of every area to a visitor in `origin`. Uses stored travel times
 * (peak or off-peak), falls back to an estimate from centres, and to the floor
 * when nothing is known. Sorted nearest first; ties by slug for stable output.
 */
export function areaRelevance(
  origin: string,
  areas: Area[],
  travel: TravelTime[],
  options: { at?: TimeOfDay; config?: Partial<LocationConfig> } = {}
): AreaRelevance[] {
  const c = settings(options.config);
  const bySlug = new Map(areas.map((a) => [a.slug, a]));
  const from = bySlug.get(origin);
  const stored = new Map<string, number>();
  for (const t of travel) {
    if (t.from !== origin) continue;
    const m = options.at === "peak" && t.peakMinutes != null ? t.peakMinutes : t.minutes;
    stored.set(t.to, m);
  }
  return areas
    .map((a): AreaRelevance => {
      if (a.slug === origin) return { slug: a.slug, relevance: 1, minutes: 0, estimated: false };
      const known = stored.get(a.slug);
      if (known !== undefined) return { slug: a.slug, relevance: relevanceFromMinutes(known, c), minutes: known, estimated: false };
      const guess = from ? estimateMinutes(from, a, c) : null;
      if (guess !== null) return { slug: a.slug, relevance: relevanceFromMinutes(guess, c), minutes: Math.round(guess), estimated: true };
      return { slug: a.slug, relevance: c.floor, minutes: null, estimated: true };
    })
    .sort((x, y) => y.relevance - x.relevance || x.slug.localeCompare(y.slug));
}

/**
 * The area whose centre is nearest a point (from "Use my location"), or null
 * when the point is outside Abuja. The caller must discard the coordinates.
 */
export function nearestArea(point: [number, number], areas: Area[], overrides?: Partial<LocationConfig>): string | null {
  const c = settings(overrides);
  let best: { slug: string; km: number } | null = null;
  for (const a of areas) {
    if (!a.centre) continue;
    const km = distanceKm(point, a.centre);
    if (!best || km < best.km || (km === best.km && a.slug < best.slug)) best = { slug: a.slug, km };
  }
  return best && best.km <= c.maxSnapKm ? best.slug : null;
}
