import { test } from "node:test";
import assert from "node:assert/strict";
import {
  areaRelevance,
  distanceKm,
  LOCATION_DEFAULTS,
  nearestArea,
  relevanceFromMinutes,
  type Area,
  type TravelTime,
} from "@/algorithms/location";

// Centres as in supabase/data/abuja-areas.json; Dutse and Gwagwalada approximate.
const AREAS: Area[] = [
  { slug: "kubwa", centre: [9.155, 7.322] },
  { slug: "dutse", centre: [9.17, 7.36] },
  { slug: "gwarinpa", centre: [9.11, 7.4] },
  { slug: "dawaki", centre: [9.135, 7.43] },
  { slug: "maitama", centre: [9.089, 7.493] },
  { slug: "wuse-ii", centre: [9.079, 7.47] },
  { slug: "gwagwalada", centre: [8.94, 7.08] },
  { slug: "kuje", centre: null },
];

// Illustrative off-peak / peak minutes from Kubwa (the real ones come from scripts/travel-times.mjs).
const FROM_KUBWA: TravelTime[] = [
  { from: "kubwa", to: "dutse", minutes: 14, peakMinutes: 25 },
  { from: "kubwa", to: "gwarinpa", minutes: 15, peakMinutes: 30 },
  { from: "kubwa", to: "dawaki", minutes: 12, peakMinutes: 20 },
  { from: "kubwa", to: "maitama", minutes: 35, peakMinutes: 60 },
  { from: "kubwa", to: "wuse-ii", minutes: 30, peakMinutes: 55 },
  { from: "kubwa", to: "gwagwalada", minutes: 50, peakMinutes: 70 },
];

const rel = (list: ReturnType<typeof areaRelevance>, slug: string) => list.find((r) => r.slug === slug)!;

test("relevance falls with travel time and never drops below the floor", () => {
  assert.equal(relevanceFromMinutes(0), 1);
  assert.ok(Math.abs(relevanceFromMinutes(10) - 0.67) < 0.01);
  assert.ok(Math.abs(relevanceFromMinutes(25) - 0.368) < 0.01);
  assert.equal(relevanceFromMinutes(200), LOCATION_DEFAULTS.floor);
  assert.ok(relevanceFromMinutes(10) > relevanceFromMinutes(20));
});

test("Kubwa visitor: nearby Dutse, Dawaki and Gwarinpa lead, Maitama stays in play", () => {
  const list = areaRelevance("kubwa", AREAS, FROM_KUBWA);
  assert.equal(list[0].slug, "kubwa");
  assert.deepEqual(list.slice(1, 4).map((r) => r.slug).sort(), ["dawaki", "dutse", "gwarinpa"]);
  assert.ok(rel(list, "dutse").relevance > rel(list, "maitama").relevance);
  // Influence, not dictate: every area keeps a real chance.
  for (const r of list) assert.ok(r.relevance >= LOCATION_DEFAULTS.floor, r.slug);
  assert.ok(rel(list, "maitama").relevance > 0.2);
});

test("a missing pair is estimated from centres; an area without a centre gets the floor", () => {
  const list = areaRelevance("kubwa", AREAS, FROM_KUBWA.filter((t) => t.to !== "gwarinpa"));
  const g = rel(list, "gwarinpa");
  assert.equal(g.estimated, true);
  assert.ok(g.minutes! > 10 && g.minutes! < 40, `estimated ${g.minutes} min`);
  const k = rel(list, "kuje");
  assert.equal(k.relevance, LOCATION_DEFAULTS.floor);
  assert.equal(k.minutes, null);
});

test("peak times lower the relevance of the same trips", () => {
  const offPeak = areaRelevance("kubwa", AREAS, FROM_KUBWA);
  const peak = areaRelevance("kubwa", AREAS, FROM_KUBWA, { at: "peak" });
  assert.ok(rel(peak, "maitama").relevance < rel(offPeak, "maitama").relevance);
});

test("travel times are directional", () => {
  const list = areaRelevance("maitama", AREAS, [...FROM_KUBWA, { from: "maitama", to: "kubwa", minutes: 28 }]);
  assert.equal(rel(list, "kubwa").minutes, 28);
});

test("settings can be overridden, and output is stable", () => {
  const strict = areaRelevance("kubwa", AREAS, FROM_KUBWA, { config: { floor: 0.05 } });
  assert.ok(rel(strict, "gwagwalada").relevance < LOCATION_DEFAULTS.floor);
  assert.deepEqual(areaRelevance("kubwa", AREAS, FROM_KUBWA), areaRelevance("kubwa", AREAS, FROM_KUBWA));
});

test("Use my location snaps to the nearest area, and refuses points outside Abuja", () => {
  assert.equal(nearestArea([9.16, 7.33], AREAS), "kubwa");
  assert.equal(nearestArea([9.085, 7.49], AREAS), "maitama");
  assert.equal(nearestArea([6.52, 3.38], AREAS), null); // Lagos
  assert.ok(Math.abs(distanceKm([9.0, 7.0], [9.0, 7.0])) < 1e-9);
});
