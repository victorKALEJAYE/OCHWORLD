/**
 * Organic ranking (proposal §5, ADR-0002): stage 2 of discovery. Scores the
 * candidates Postgres returned, explains each score and never reads
 * advertising data (ADR-0003). Pure and deterministic: `now` is passed in.
 */
import { RANKING_DEFAULTS, type RankingSettings, type Trust, type Weights } from "./config";

export { RANKING_DEFAULTS, type RankingSettings, type Trust, type Weights } from "./config";

/** One listing as discovery_candidates() returns it. */
export type Candidate = {
  id: string;
  organizationId: string;
  district: string;
  listingType: "sale" | "rent";
  category: "residential" | "commercial" | "land";
  propertyType: string;
  price: number;
  bedrooms: number | null;
  publishedAt: string | null;
  isFeatured: boolean;
  photoCount: number;
  descriptionLength: number;
  hasAddress: boolean;
  hasArea: boolean;
  featureCount: number;
  trust: Trust;
  views30d: number;
  enquiries30d: number;
  saves30d: number;
};

export type RankingContext = {
  now: Date;
  /** Area slug → 0–1 from algorithms/location. Missing = no location known. */
  areaRelevance?: ReadonlyMap<string, number>;
  /** Display names for reasons ("Close to Kubwa"). */
  originName?: string;
  /** Phase 4: soft preferences and personal affinity, 0–1 per listing id. */
  preference?: ReadonlyMap<string, number>;
  affinity?: ReadonlyMap<string, number>;
  /** Homepage only: listings already shown this session, pushed down a little. */
  seen?: ReadonlySet<string>;
};

export type Components = { [K in keyof Weights]: number | null };
export type Ranked = { id: string; score: number; components: Components; reasons: string[] };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 0–1: photos matter most, then description, then address, size and features. */
export function qualityScore(c: Candidate): number {
  const q = RANKING_DEFAULTS.quality;
  return (
    0.4 * clamp01(c.photoCount / q.fullPhotos) +
    0.25 * clamp01(c.descriptionLength / q.fullDescription) +
    0.1 * (c.hasAddress ? 1 : 0) +
    0.1 * (c.hasArea ? 1 : 0) +
    0.15 * clamp01(c.featureCount / q.fullFeatures)
  );
}

/** 0–1 by days since first published (edits don't reset it). */
export function freshnessScore(c: Candidate, now: Date, days: number): number {
  if (!c.publishedAt) return 0;
  const age = (now.getTime() - new Date(c.publishedAt).getTime()) / 86_400_000;
  return Math.exp(-Math.max(0, age) / days);
}

/**
 * 0–1 from enquiries and saves per view over 30 days, smoothed so a listing
 * with one view can't score 100 %, capped, and only trusted for listings of
 * decent quality (popularity can't lift a poor listing).
 */
export function engagementScore(c: Candidate, quality: number): number {
  const e = RANKING_DEFAULTS.engagement;
  if (quality < e.minQuality) return e.belowQualityScore;
  const rate = (c.enquiries30d + e.saveWeight * c.saves30d + e.priorEnquiries) / (c.views30d + e.priorViews);
  return clamp01(rate / e.fullRate);
}

/**
 * Scores every candidate. Signals with no data (no location, no preferences
 * yet) are left out and the remaining weights renormalised, so a new visitor
 * gets a sensible order. Sorted best first; ties by newest, then id.
 */
export function rankCandidates(candidates: Candidate[], context: RankingContext, settings: RankingSettings = RANKING_DEFAULTS): Ranked[] {
  const ranked = candidates.map((c): Ranked & { publishedAt: string } => {
    const quality = qualityScore(c);
    const components: Components = {
      location: context.areaRelevance ? (context.areaRelevance.get(c.district) ?? null) : null,
      preference: context.preference ? (context.preference.get(c.id) ?? null) : null,
      quality,
      freshness: freshnessScore(c, context.now, settings.freshnessDays),
      engagement: engagementScore(c, quality),
      affinity: context.affinity ? (context.affinity.get(c.id) ?? null) : null,
    };
    let sum = 0;
    let weight = 0;
    for (const key of Object.keys(components) as (keyof Weights)[]) {
      const value = components[key];
      if (value === null) continue;
      sum += settings.weights[key] * value;
      weight += settings.weights[key];
    }
    const base = weight > 0 ? sum / weight : 0;
    const score = base * settings.trust[c.trust] * (context.seen?.has(c.id) ? settings.seenMultiplier : 1);
    return { id: c.id, score, components, reasons: reasonsFor(c, components, context), publishedAt: c.publishedAt ?? "" };
  });
  ranked.sort((a, b) => b.score - a.score || b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id));
  return ranked.map(({ publishedAt: _, ...r }) => r);
}

function reasonsFor(c: Candidate, k: Components, context: RankingContext): string[] {
  const reasons: string[] = [];
  if (k.location !== null && k.location >= 0.6) reasons.push(context.originName ? `Close to ${context.originName}` : "Close to your area");
  if ((k.preference ?? 0) >= 0.7 || (k.affinity ?? 0) >= 0.7) reasons.push("Like homes you've looked at");
  if (c.trust === "verified") reasons.push("Verified property manager or owner");
  if (c.photoCount >= RANKING_DEFAULTS.quality.fullPhotos) reasons.push("Plenty of photos");
  if (k.freshness !== null && k.freshness >= 0.8) reasons.push("Newly listed");
  if (k.engagement !== null && k.engagement >= 0.6) reasons.push("Popular with visitors");
  return reasons;
}
