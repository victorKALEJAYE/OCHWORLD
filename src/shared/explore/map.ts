/**
 * SnapMap drawing maths (owner's 15 Dec 2026 design): turns area centres into
 * positions on a flat map and listing counts into bubble sizes. Pure; used by
 * the SnapMap component and tested in tests/unit/explore-map.test.ts.
 */

import type { RatingCategory } from "@/shared/explore/constants";

export type MapPhase = "Phase 1" | "Phase 2" | "Phase 3" | "Phase 4" | "Phase 5" | "Satellite town";

/** One area on SnapMap. Everything here is public: centres, counts, team scores. */
export type MapArea = {
  slug: string;
  name: string;
  /** [latitude, longitude], approximate. */
  centre: [number, number];
  phase?: MapPhase;
  listingCount: number;
  /** Published listings with an OCHWORLD offer label (the homepage's "Hot deals"). */
  dealCount: number;
  /** The team's overall rating out of 5, or null before it is rated. */
  score: number | null;
  photo?: string;
  /** What the area is like, when we have written about it. */
  summary?: string;
  /** The team's score per category; missing ones aren't rated yet. */
  ratings: Partial<Record<RatingCategory, { score: number; note?: string }>>;
};

/** Opens the map with one area chosen. */
export const areaMapHref = (slug: string) => `/areas?area=${slug}`;

export type MapLandmark = { name: string; kind: string; districtSlug: string };

/**
 * One published listing on SnapMap (migration 29). `point` is the public,
 * approximate spot the database made 150-350 m from the agency's pin, never
 * the exact one.
 */
export type MapHome = {
  slug: string;
  title: string;
  /** "₦5,000,000 / year" */
  price: string;
  /** "₦5M/yr", for its tag on the map. */
  tag: string;
  listingType: "sale" | "rent";
  /** [latitude, longitude], approximate. */
  point: [number, number];
  photo?: string;
  isDeal: boolean;
  /** "Duplex", "Land"... */
  type: string;
  district?: string;
  bedrooms?: number;
  bathrooms?: number;
  /** The landlord or property manager passed OCHWORLD's verification (it says nothing about the home itself). */
  ownerVerified: boolean;
};

/** Map units: positions run 0..MAP_SIZE on both axes (before the view zooms). */
export const MAP_SIZE = 1000;

/**
 * Equirectangular projection fitted to the points, with longitude scaled by
 * cos(latitude) so distances look right at Abuja's latitude. North is up.
 * Returns positions in map units, centred, with `padding` units kept clear.
 */
export function projectCentres(centres: [number, number][], padding = 80): [number, number][] {
  if (centres.length === 0) return [];
  const lats = centres.map((c) => c[0]);
  const lngs = centres.map((c) => c[1]);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const k = Math.cos((midLat * Math.PI) / 180);
  const xs = lngs.map((l) => l * k);
  const ys = lats.map((l) => -l);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const scale = (MAP_SIZE - 2 * padding) / span;
  const offX = (MAP_SIZE - (maxX - minX) * scale) / 2;
  const offY = (MAP_SIZE - (maxY - minY) * scale) / 2;
  return xs.map((x, i) => [Math.round((x - minX) * scale + offX), Math.round((ys[i] - minY) * scale + offY)]);
}

/** Halo radius in pixels: 0 listings is a small dot, the busiest area the largest. Square-root so area grows with count. */
export function bubbleRadius(count: number, maxCount: number, min = 18, max = 70): number {
  if (count <= 0 || maxCount <= 0) return min;
  return Math.round(min + (max - min) * Math.sqrt(Math.min(count, maxCount) / maxCount));
}

/** Places several landmarks around one area's centre so they don't overlap (pixels). */
export function landmarkOffset(index: number, total: number, distance = 64): [number, number] {
  if (total <= 0) return [0, 0];
  const angle = -Math.PI / 4 + (2 * Math.PI * index) / total;
  return [Math.round(Math.cos(angle) * distance), Math.round(Math.sin(angle) * distance)];
}

/** [longitude, latitude], the order map libraries use. */
export type LngLat = [number, number];
/** West, south, east, north. */
export type Box = [number, number, number, number];
export type MapPadding = number | { top: number; bottom: number; left: number; right: number };

/** Where a point falls on the whole-world web map at a zoom level, in pixels (256-pixel tiles, as Google counts zoom). */
export function worldPixel([lng, lat]: LngLat, zoom: number): [number, number] {
  const size = 256 * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lng + 180) / 360) * size, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size];
}

export function fromWorldPixel([x, y]: [number, number], zoom: number): LngLat {
  const size = 256 * 2 ** zoom;
  return [(x / size) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI];
}

/**
 * Groups homes that would sit on top of each other at a zoom level (Google's
 * counting), so a busy street shows "12" instead of twelve price tags. Fewer
 * than `least` together stay single. Earlier items (the newest) lead.
 */
export function clusterHomes<T extends { point: [number, number] }>(items: T[], zoom: number, distance = 52, least = 3): { clusters: { centre: LngLat; items: T[] }[]; singles: T[] } {
  const at = items.map((i) => worldPixel([i.point[1], i.point[0]], zoom));
  const used = new Set<number>();
  const clusters: { centre: LngLat; items: T[] }[] = [];
  const singles: T[] = [];
  items.forEach((item, i) => {
    if (used.has(i)) return;
    const together = at.flatMap((p, j) => (!used.has(j) && Math.hypot(p[0] - at[i][0], p[1] - at[i][1]) <= distance ? [j] : []));
    if (together.length < least) return void singles.push(item);
    together.forEach((j) => used.add(j));
    const mean = (axis: 0 | 1) => together.reduce((sum, j) => sum + items[j].point[axis], 0) / together.length;
    clusters.push({ centre: [mean(1), mean(0)], items: together.map((j) => items[j]) });
  });
  // A home passed over as single may since have joined a later group.
  return { clusters, singles: singles.filter((s) => !used.has(items.indexOf(s))) };
}

/** A box reaching `km` from a point ([latitude, longitude]) in each direction. */
export function boxAround([lat, lng]: [number, number], km: number): Box {
  const dLat = km / 111.2;
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  return [lng - dLng, lat - dLat, lng + dLng, lat + dLat];
}

/** "about 350 m", "about 2.4 km": rounded, because public home pins are moved a little. */
export function formatDistance(km: number): string {
  const metres = Math.max(50, Math.round((km * 1000) / 50) * 50);
  return metres < 1000 ? `about ${metres} m` : `about ${Math.max(1, km).toFixed(1).replace(".0", "")} km`;
}

/** Today's line from Google's list of opening hours ("Monday: 9:00 AM – 5:00 PM"), by Abuja's calendar. */
export function hoursToday(lines: string[], now = new Date()): string | undefined {
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "Africa/Lagos" }).format(now);
  return lines.find((l) => l.startsWith(`${day}:`))?.slice(day.length + 1).trim() || undefined;
}

/** The closest whole zoom level, and centre, that show all of a box inside the padding. */
export function cameraForBox(box: Box, width: number, height: number, padding: MapPadding, minZoom: number, maxZoom: number): { centre: LngLat; zoom: number } {
  const p = typeof padding === "number" ? { top: padding, bottom: padding, left: padding, right: padding } : padding;
  const w = Math.max(1, width - p.left - p.right);
  const h = Math.max(1, height - p.top - p.bottom);
  let zoom = maxZoom;
  for (; zoom > minZoom; zoom--) {
    const [x1, y1] = worldPixel([box[0], box[3]], zoom);
    const [x2, y2] = worldPixel([box[2], box[1]], zoom);
    if (x2 - x1 <= w && y2 - y1 <= h) break;
  }
  const [x1, y1] = worldPixel([box[0], box[3]], zoom);
  const [x2, y2] = worldPixel([box[2], box[1]], zoom);
  return { zoom, centre: fromWorldPixel([(x1 + x2) / 2 - (p.left - p.right) / 2, (y1 + y2) / 2 - (p.top - p.bottom) / 2], zoom) };
}
