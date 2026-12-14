/**
 * Sponsored slots (proposal §7.4, ADR-0003). Organic ranking never sees ad
 * data; this module only decides which paid listing, if any, fills each fixed
 * "Sponsored" slot around an organic page that is already ranked.
 */
import { SPONSORED_DEFAULTS, type SlotRule } from "./config";

export { SPONSORED_DEFAULTS, type SlotRule } from "./config";

/** A live campaign as the database returns it (already paid, in its dates, under its cap, verified). */
export type Campaign = {
  campaignId: string;
  propertyId: string;
  startsAt: Date;
  endsAt: Date;
  impressions: number;
  impressionsCap: number | null;
};

export type SponsoredPick = { campaignId: string; propertyId: string; position: number; reasons: string[] };

/**
 * Pacing weight: above 1 when a capped campaign is behind an even delivery
 * schedule, below 1 when ahead. Uncapped campaigns are 1.
 */
export function pacing(c: Campaign, now: Date, rules = SPONSORED_DEFAULTS.pacing): number {
  if (!c.impressionsCap) return 1;
  const span = c.endsAt.getTime() - c.startsAt.getTime();
  const expected = span > 0 ? Math.min(1, Math.max(0, (now.getTime() - c.startsAt.getTime()) / span)) : 1;
  const delivered = Math.min(1, c.impressions / c.impressionsCap);
  const ratio = (expected + rules.smoothing) / (delivered + rules.smoothing);
  return Math.min(rules.max, Math.max(rules.min, ratio));
}

/**
 * 0-based indexes in the merged list where sponsored cards go, for a page of
 * `organicCount` cards. Position p means "the p-th card shown". A slot needs
 * at least one organic card before it (never first) and one after it.
 */
export function slotIndexes(organicCount: number, rule: SlotRule): number[] {
  const out: number[] = [];
  const fits = (p: number) => {
    const organicBefore = p - 1 - out.length;
    return organicBefore >= 1 && organicBefore < organicCount;
  };
  if ("positions" in rule) {
    for (const p of [...rule.positions].sort((a, b) => a - b)) if (fits(p)) out.push(p - 1);
  } else {
    for (let p = rule.first; fits(p); p += rule.every) out.push(p - 1);
  }
  return out;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Small seeded generator (FNV-1a hash → mulberry32): same seed, same sequence. */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type FillInput = {
  campaigns: Campaign[];
  /** Organic ids on this page, in order. */
  pageIds: string[];
  /** Organic score of every listing that passes the request's hard filters (the page and beyond). */
  scores: ReadonlyMap<string, number>;
  rule: SlotRule;
  now: Date;
  /** e.g. visitor-day + placement + page: the same visitor sees the same picks during a visit. */
  seed: string;
  relevanceFloor?: number;
};

/**
 * Chooses campaigns for the page's sponsored slots.
 * 1. Eligible: the listing passes the request's hard filters (it has a score),
 *    isn't already on this page, and scores at least 60 % of the page's median.
 * 2. Weighted random by organic score × pacing, seeded, without repeats.
 * Slots without an eligible campaign stay empty (the organic list carries on).
 */
export function fillSponsoredSlots(input: FillInput): SponsoredPick[] {
  const floorShare = input.relevanceFloor ?? SPONSORED_DEFAULTS.relevanceFloor;
  const indexes = slotIndexes(input.pageIds.length, input.rule);
  if (indexes.length === 0) return [];

  const onPage = new Set(input.pageIds);
  const pageMedian = median(input.pageIds.map((id) => input.scores.get(id) ?? 0));
  const floor = floorShare * pageMedian;

  const seenProperty = new Set<string>();
  const pool = input.campaigns
    .filter((c) => {
      const score = input.scores.get(c.propertyId);
      if (score === undefined || onPage.has(c.propertyId) || score < floor || seenProperty.has(c.propertyId)) return false;
      seenProperty.add(c.propertyId);
      return true;
    })
    .map((c) => ({ c, weight: Math.max(1e-6, input.scores.get(c.propertyId)! * pacing(c, input.now)) }))
    .sort((a, b) => a.c.campaignId.localeCompare(b.c.campaignId)); // stable order before the seeded draw

  const rand = seededRandom(input.seed);
  const picks: SponsoredPick[] = [];
  for (const position of indexes) {
    if (pool.length === 0) break;
    const total = pool.reduce((sum, p) => sum + p.weight, 0);
    let r = rand() * total;
    let i = 0;
    while (i < pool.length - 1 && r >= pool[i].weight) r -= pool[i++].weight;
    const [{ c, weight }] = pool.splice(i, 1);
    picks.push({
      campaignId: c.campaignId,
      propertyId: c.propertyId,
      position,
      reasons: [`organic score ${input.scores.get(c.propertyId)!.toFixed(2)} ≥ floor ${floor.toFixed(2)}`, `weight ${weight.toFixed(2)}`],
    });
  }
  return picks;
}

/** Merges picks into the organic list at their positions. */
export function mergeSponsored<T, S>(organic: T[], picks: { position: number; item: S }[]): ({ kind: "organic"; item: T } | { kind: "sponsored"; item: S })[] {
  const out: ({ kind: "organic"; item: T } | { kind: "sponsored"; item: S })[] = organic.map((item) => ({ kind: "organic", item }));
  for (const p of [...picks].sort((a, b) => a.position - b.position)) {
    out.splice(Math.min(p.position, out.length), 0, { kind: "sponsored", item: p.item });
  }
  return out;
}
