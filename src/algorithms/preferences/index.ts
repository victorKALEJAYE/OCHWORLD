/**
 * Preference learning (proposal §5.5): small aggregate "tastes" built from
 * searches and actions, and a 0–1 match between a listing and a taste.
 * Pure and deterministic. No raw history is kept: a taste is a handful of
 * weights and one price centre.
 */
import { PREFERENCE_DEFAULTS, type PreferenceConfig } from "./config";

export { PREFERENCE_DEFAULTS, type PreferenceConfig } from "./config";

export type Taste = {
  districts: Record<string, number>;
  types: Record<string, number>;
  listing: Record<string, number>;
  /** Weighted mean of ln(price), or null if no price seen. */
  logPrice: number | null;
  /** Total weight of the signals behind this taste. */
  weight: number;
};

/**
 * A visitor's profile: `intent` from searches (feeds "preference"),
 * `affinity` from viewed, saved and enquired listings (feeds "affinity").
 */
export type Profile = { intent: Taste; affinity: Taste };

export type ListingFacts = { district: string; propertyType: string; listingType: string; price: number };
export type SearchFacts = { district?: string; type?: string; listing?: string; minPrice?: number; maxPrice?: number };
export type Action = "view" | "save" | "enquiry";

export const emptyTaste = (): Taste => ({ districts: {}, types: {}, listing: {}, logPrice: null, weight: 0 });
export const emptyProfile = (): Profile => ({ intent: emptyTaste(), affinity: emptyTaste() });

const round = (x: number) => Math.round(x * 1000) / 1000;

function bump(map: Record<string, number>, key: string | undefined, w: number, decay: number, keep: number) {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(map)) out[k] = v * decay;
  if (key) out[key] = (out[key] ?? 0) + w;
  return Object.fromEntries(
    Object.entries(out)
      .filter(([, v]) => v >= 0.01)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, keep)
      .map(([k, v]) => [k, round(v)])
  );
}

/** Adds one signal to a taste; older signals fade a little. */
export function addSignal(
  taste: Taste,
  facts: { district?: string; type?: string; listing?: string; price?: number },
  w: number,
  config: PreferenceConfig = PREFERENCE_DEFAULTS
): Taste {
  const d = config.decay;
  const priorWeight = taste.weight * d;
  let logPrice = taste.logPrice;
  if (facts.price && facts.price > 0) {
    const lp = Math.log(facts.price);
    logPrice = logPrice === null || priorWeight === 0 ? lp : (logPrice * priorWeight + lp * w) / (priorWeight + w);
  }
  return {
    districts: bump(taste.districts, facts.district, w, d, config.maxDistricts),
    types: bump(taste.types, facts.type, w, d, config.maxTypes),
    listing: bump(taste.listing, facts.listing, w, d, 2),
    logPrice: logPrice === null ? null : round(logPrice),
    weight: round(priorWeight + w),
  };
}

/** Learns from a search's parsed filters (never its words). */
export function learnFromSearch(profile: Profile, search: SearchFacts, config: PreferenceConfig = PREFERENCE_DEFAULTS): Profile {
  const { minPrice, maxPrice } = search;
  // A budget's middle; "under X" usually means a bit under X.
  const price = minPrice && maxPrice ? Math.sqrt(minPrice * maxPrice) : maxPrice ? maxPrice * 0.75 : minPrice ? minPrice * 1.25 : undefined;
  if (!search.district && !search.type && !search.listing && !price) return profile;
  return {
    ...profile,
    intent: addSignal(profile.intent, { district: search.district, type: search.type, listing: search.listing, price }, config.actionWeight.search, config),
  };
}

/** Learns from a listing the visitor viewed, saved or enquired about. */
export function learnFromListing(profile: Profile, listing: ListingFacts, action: Action, config: PreferenceConfig = PREFERENCE_DEFAULTS): Profile {
  return {
    ...profile,
    affinity: addSignal(
      profile.affinity,
      { district: listing.district, type: listing.propertyType, listing: listing.listingType, price: listing.price },
      config.actionWeight[action],
      config
    ),
  };
}

/** Combines two tastes (e.g. this browser's and the signed-in account's). */
export function mergeTastes(a: Taste, b: Taste, config: PreferenceConfig = PREFERENCE_DEFAULTS): Taste {
  const add = (x: Record<string, number>, y: Record<string, number>, keep: number) => {
    const out: Record<string, number> = { ...x };
    for (const [k, v] of Object.entries(y)) out[k] = (out[k] ?? 0) + v;
    return Object.fromEntries(Object.entries(out).sort((p, q) => q[1] - p[1] || p[0].localeCompare(q[0])).slice(0, keep).map(([k, v]) => [k, round(v)]));
  };
  const weight = a.weight + b.weight;
  const logPrice =
    a.logPrice !== null && b.logPrice !== null && weight > 0
      ? round((a.logPrice * a.weight + b.logPrice * b.weight) / weight)
      : (a.logPrice ?? b.logPrice);
  return {
    districts: add(a.districts, b.districts, config.maxDistricts),
    types: add(a.types, b.types, config.maxTypes),
    listing: add(a.listing, b.listing, 2),
    logPrice,
    weight: round(weight),
  };
}

const share = (map: Record<string, number>, key: string) => {
  const max = Math.max(0, ...Object.values(map));
  return max > 0 ? (map[key] ?? 0) / max : null;
};

/**
 * 0–1: how well a listing fits a taste. Null when the taste is too thin to
 * judge, so the ranking leaves this signal out instead of guessing.
 */
export function tasteMatch(listing: ListingFacts, taste: Taste, config: PreferenceConfig = PREFERENCE_DEFAULTS): number | null {
  if (taste.weight < config.minWeight) return null;
  const parts: [number, number | null][] = [
    [
      config.mix.price,
      taste.logPrice !== null && listing.price > 0
        ? Math.exp(-((Math.log(listing.price) - taste.logPrice) ** 2) / (2 * config.priceSigma ** 2))
        : null,
    ],
    [config.mix.type, share(taste.types, listing.propertyType)],
    [config.mix.district, share(taste.districts, listing.district)],
    [config.mix.listing, share(taste.listing, listing.listingType)],
  ];
  let sum = 0;
  let weight = 0;
  for (const [w, v] of parts) {
    if (v === null) continue;
    sum += w * v;
    weight += w;
  }
  return weight > 0 ? sum / weight : null;
}

// ---------------------------------------------------------------------------
// Compact form for the browser cookie. Decoding never trusts its input.
// ---------------------------------------------------------------------------

const KEY = /^[a-z0-9_-]{1,40}$/;

function readTaste(value: unknown, config: PreferenceConfig): Taste | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const map = (m: unknown, keep: number) => {
    if (!m || typeof m !== "object" || Array.isArray(m)) return {};
    return Object.fromEntries(
      Object.entries(m as Record<string, unknown>)
        .filter(([k, n]) => KEY.test(k) && typeof n === "number" && Number.isFinite(n) && n > 0 && n < 1000)
        .slice(0, keep) as [string, number][]
    );
  };
  const lp = typeof v.p === "number" && Number.isFinite(v.p) && v.p > 0 && v.p < 30 ? v.p : null;
  const w = typeof v.w === "number" && Number.isFinite(v.w) && v.w >= 0 && v.w < 10_000 ? v.w : 0;
  return { districts: map(v.d, config.maxDistricts), types: map(v.t, config.maxTypes), listing: map(v.l, 2), logPrice: lp, weight: w };
}

const writeTaste = (t: Taste) => ({ d: t.districts, t: t.types, l: t.listing, p: t.logPrice, w: t.weight });

export function encodeProfile(profile: Profile): string {
  return JSON.stringify({ v: 1, i: writeTaste(profile.intent), a: writeTaste(profile.affinity) });
}

export function decodeProfile(text: string | undefined | null, config: PreferenceConfig = PREFERENCE_DEFAULTS): Profile | null {
  if (!text || text.length > 3000) return null;
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    if (raw?.v !== 1) return null;
    const intent = readTaste(raw.i, config);
    const affinity = readTaste(raw.a, config);
    return intent && affinity ? { intent, affinity } : null;
  } catch {
    return null;
  }
}
