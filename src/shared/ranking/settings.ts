import { z } from "zod";

/**
 * Homepage and "Best match" ranking settings as the team edits them
 * (ranking_settings, migration 18). The form works in whole percentages;
 * the database stores fractions. Only settings the ranking code reads are here.
 */
export const RANKING_WEIGHT_FIELDS = [
  { key: "w_location", label: "Near the visitor's area", help: "Homes close to the area the visitor chose." },
  { key: "w_preference", label: "Matches their tastes", help: "Area, type and price like the homes they looked at." },
  { key: "w_quality", label: "Listing quality", help: "Photos, a full description and features filled in." },
  { key: "w_freshness", label: "Newly listed", help: "Recently published or updated." },
  { key: "w_engagement", label: "Popular", help: "Enquiries and saves compared with views." },
  { key: "w_affinity", label: "Similar to what they saved", help: "Homes like the ones the visitor saved or enquired about." },
] as const;

export type RankingWeightKey = (typeof RANKING_WEIGHT_FIELDS)[number]["key"];

export type RankingSettingsForm = Record<RankingWeightKey, number> & {
  unverified_multiplier: number;
  legacy_multiplier: number;
  seen_multiplier: number;
  freshness_days: number;
  max_per_organization: number;
  max_per_district: number;
};

export type RankingSettingsView = { values: RankingSettingsForm; version: number; updatedAt?: string };

/** The defaults from migration 18/19, in form units (percentages). */
export const RANKING_FORM_DEFAULTS: RankingSettingsForm = {
  w_location: 25,
  w_preference: 20,
  w_quality: 20,
  w_freshness: 10,
  w_engagement: 10,
  w_affinity: 15,
  unverified_multiplier: 80,
  legacy_multiplier: 90,
  seen_multiplier: 70,
  freshness_days: 30,
  max_per_organization: 2,
  max_per_district: 4,
};

const percent = z.coerce.number().int().min(0).max(100);

export const rankingSettingsSchema = z
  .object({
    w_location: percent,
    w_preference: percent,
    w_quality: percent,
    w_freshness: percent,
    w_engagement: percent,
    w_affinity: percent,
    unverified_multiplier: percent,
    legacy_multiplier: percent,
    seen_multiplier: percent,
    freshness_days: z.coerce.number().int().min(1).max(365),
    max_per_organization: z.coerce.number().int().min(1).max(10),
    max_per_district: z.coerce.number().int().min(1).max(20),
  })
  .refine((v) => RANKING_WEIGHT_FIELDS.some((f) => v[f.key] > 0), { message: "At least one weight must be above 0." });

/** Form percentages → database fractions. */
export function toRankingRow(v: RankingSettingsForm) {
  const f = (n: number) => Math.round(n) / 100;
  return {
    w_location: f(v.w_location),
    w_preference: f(v.w_preference),
    w_quality: f(v.w_quality),
    w_freshness: f(v.w_freshness),
    w_engagement: f(v.w_engagement),
    w_affinity: f(v.w_affinity),
    unverified_multiplier: f(v.unverified_multiplier),
    legacy_multiplier: f(v.legacy_multiplier),
    seen_multiplier: f(v.seen_multiplier),
    freshness_days: v.freshness_days,
    max_per_organization: v.max_per_organization,
    max_per_district: v.max_per_district,
  };
}

/** Each weight's share of the total, as the ranking uses them (renormalised). */
export function weightShares(v: Pick<RankingSettingsForm, RankingWeightKey>): Record<RankingWeightKey, number> {
  const total = RANKING_WEIGHT_FIELDS.reduce((n, f) => n + v[f.key], 0);
  return Object.fromEntries(RANKING_WEIGHT_FIELDS.map((f) => [f.key, total > 0 ? Math.round((v[f.key] / total) * 100) : 0])) as Record<
    RankingWeightKey,
    number
  >;
}
