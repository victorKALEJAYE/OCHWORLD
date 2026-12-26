import { cache } from "react";
import { DISCOVERY_DEFAULTS, type DiversityRules } from "@/algorithms/discovery";
import type { Area, TravelTime } from "@/algorithms/location";
import type { Taste } from "@/algorithms/preferences";
import { RANKING_DEFAULTS, type Candidate, type RankingSettings } from "@/algorithms/ranking";
import { DISTRICT_PROFILES } from "@/shared/content/explore/districts";
import { DataLoadError } from "@/backend/db/errors";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import { RANKING_FORM_DEFAULTS, type RankingSettingsView } from "@/shared/ranking/settings";

// Postgres error codes for "not in this database yet" (migrations 13, 16 or 18
// not applied): undefined table/column, unknown function.
const NOT_YET = new Set(["42P01", "42703", "PGRST202", "PGRST205"]);

export type DiscoverySettings = { ranking: RankingSettings; diversity: DiversityRules };

/** Weights and diversity rules from ranking_settings, or the defaults. */
export const getDiscoverySettings = cache(async (): Promise<DiscoverySettings> => {
  const defaults = { ranking: RANKING_DEFAULTS, diversity: DISCOVERY_DEFAULTS };
  const db = untyped(await createClient());
  const { data, error } = await db.from("ranking_settings").select("*").maybeSingle();
  if (error && !NOT_YET.has(error.code)) console.error(new DataLoadError("ranking settings", error));
  if (!data) return defaults;
  const n = (v: unknown, fallback: number) => (v === null || v === undefined ? fallback : Number(v));
  return {
    ranking: {
      version: n(data.version, 0),
      weights: {
        location: n(data.w_location, RANKING_DEFAULTS.weights.location),
        preference: n(data.w_preference, RANKING_DEFAULTS.weights.preference),
        quality: n(data.w_quality, RANKING_DEFAULTS.weights.quality),
        freshness: n(data.w_freshness, RANKING_DEFAULTS.weights.freshness),
        engagement: n(data.w_engagement, RANKING_DEFAULTS.weights.engagement),
        affinity: n(data.w_affinity, RANKING_DEFAULTS.weights.affinity),
      },
      trust: {
        verified: 1,
        legacy: n(data.legacy_multiplier, RANKING_DEFAULTS.trust.legacy),
        unverified: n(data.unverified_multiplier, RANKING_DEFAULTS.trust.unverified),
      },
      freshnessDays: n(data.freshness_days, RANKING_DEFAULTS.freshnessDays),
      seenMultiplier: n(data.seen_multiplier, RANKING_DEFAULTS.seenMultiplier),
    },
    diversity: {
      maxPerOrganization: n(data.max_per_organization, DISCOVERY_DEFAULTS.maxPerOrganization),
      maxPerDistrict: n(data.max_per_district, DISCOVERY_DEFAULTS.maxPerDistrict),
      window: DISCOVERY_DEFAULTS.window,
    },
  };
});

export type AreaInfo = Area & { name: string };

/**
 * Every area with its centre. Centres come from the database (migration 16),
 * or from the Explore Abuja profiles where the database has none yet.
 */
export const getAreas = cache(async (): Promise<AreaInfo[]> => {
  const supabase = await createClient();
  const db = untyped(supabase);
  let rows: { slug: string; name: string; lat?: number | null; lng?: number | null }[];
  const full = await db.from("districts").select("slug, name, lat, lng").order("name");
  if (!full.error) rows = full.data;
  else if (NOT_YET.has(full.error.code)) {
    const basic = await supabase.from("districts").select("slug, name").order("name");
    if (basic.error) throw new DataLoadError("areas", basic.error);
    rows = basic.data;
  } else throw new DataLoadError("areas", full.error);
  return rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    centre:
      r.lat != null && r.lng != null ? [Number(r.lat), Number(r.lng)] : (DISTRICT_PROFILES[r.slug]?.centre ?? null),
  }));
});

/** Stored travel times between areas (empty until the maps script or the team fills them). */
export const getTravelTimes = cache(async (): Promise<TravelTime[]> => {
  const db = untyped(await createClient());
  type Row = { minutes: number; peak_minutes: number | null; from: { slug: string }; to: { slug: string } };
  // 33 areas make 1,056 pairs, and Supabase returns at most 1,000 rows at a time: read both pages.
  const pages = await Promise.all(
    [0, 1000].map((start) =>
      db
        .from("inspection_travel_times")
        .select("minutes, peak_minutes, from:districts!from_district_id(slug), to:districts!to_district_id(slug)")
        .order("from_district_id")
        .order("to_district_id")
        .range(start, start + 999)
    )
  );
  const error = pages.find((p) => p.error)?.error;
  if (error) {
    if (!NOT_YET.has(error.code)) console.error(new DataLoadError("travel times", error));
    return [];
  }
  return pages.flatMap((p) => p.data as unknown as Row[]).map((r) => ({
    from: r.from.slug,
    to: r.to.slug,
    minutes: r.minutes,
    peakMinutes: r.peak_minutes,
  }));
});

type CandidateRow = {
  id: string; organization_id: string; district: string; listing_type: Candidate["listingType"];
  category: Candidate["category"]; property_type: string; price: number; bedrooms: number | null;
  published_at: string | null; is_featured: boolean; photo_count: number; description_length: number;
  has_address: boolean; has_area: boolean; feature_count: number; trust: Candidate["trust"];
  views_30d: number; enquiries_30d: number; saves_30d: number;
};

const toCandidate = (r: CandidateRow): Candidate => ({
  id: r.id,
  organizationId: r.organization_id,
  district: r.district,
  listingType: r.listing_type,
  category: r.category,
  propertyType: r.property_type,
  price: Number(r.price),
  bedrooms: r.bedrooms,
  publishedAt: r.published_at,
  isFeatured: r.is_featured,
  photoCount: r.photo_count,
  descriptionLength: r.description_length,
  hasAddress: r.has_address,
  hasArea: r.has_area,
  featureCount: r.feature_count,
  trust: r.trust,
  views30d: r.views_30d,
  enquiries30d: r.enquiries_30d,
  saves30d: r.saves_30d,
});

/** Ranking signals for the given listings (published only). Null if migration 19 isn't applied. */
export async function getRankingSignals(ids: string[]): Promise<Candidate[] | null> {
  if (ids.length === 0) return [];
  const db = untyped(await createClient());
  const { data, error } = await db.rpc("ranking_signals", { p_ids: ids.slice(0, 500) });
  if (error) {
    if (NOT_YET.has(error.code)) return null;
    throw new DataLoadError("ranking signals", error);
  }
  return (data as CandidateRow[]).map(toCandidate);
}

export type CandidateFilters = {
  listing?: "sale" | "rent";
  category?: "residential" | "commercial" | "land";
  featuredOnly?: boolean;
  limit?: number;
};

/** Stage 1: published listings passing the hard filters, with ranking signals. Null if migration 18 isn't applied. */
export async function getCandidates(filters: CandidateFilters = {}): Promise<Candidate[] | null> {
  const db = untyped(await createClient());
  const { data, error } = await db.rpc("discovery_candidates", {
    p_listing: filters.listing ?? null,
    p_category: filters.category ?? null,
    p_featured_only: filters.featuredOnly ?? false,
    p_limit: filters.limit ?? 300,
  });
  if (error) {
    if (NOT_YET.has(error.code)) return null;
    throw new DataLoadError("discovery candidates", error);
  }
  return (data as CandidateRow[]).map(toCandidate);
}

/**
 * The signed-in user's aggregate taste (user_preferences), recalculated from
 * their saves and enquiries when older than an hour. Null for guests or when
 * the database lacks migration 19.
 */
export const getAccountTaste = cache(async (): Promise<Taste | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const db = untyped(supabase);
  type Row = { districts: Record<string, number>; property_types: Record<string, number>; listing_types: Record<string, number>; log_price: number | null; signal_weight: number; updated_at: string };
  const { data: stored, error } = await db.from("user_preferences").select("*").maybeSingle();
  if (error) {
    if (!NOT_YET.has(error.code)) console.error(new DataLoadError("account preferences", error));
    return null;
  }
  let row = stored as Row | null;
  if (!row || Date.now() - new Date(row.updated_at).getTime() > 60 * 60 * 1000) {
    const refreshed = await db.rpc("refresh_my_preferences");
    if (refreshed.error) {
      if (!NOT_YET.has(refreshed.error.code)) console.error(new DataLoadError("account preferences", refreshed.error));
    } else row = refreshed.data as Row;
  }
  if (!row) return null;
  const nums = (m: Record<string, number>) => Object.fromEntries(Object.entries(m ?? {}).map(([k, v]) => [k, Number(v)]));
  return {
    districts: nums(row.districts),
    types: nums(row.property_types),
    listing: nums(row.listing_types),
    logPrice: row.log_price === null ? null : Number(row.log_price),
    weight: Number(row.signal_weight),
  };
});

/** Ranking settings for the team's settings screen, in form units. Null before migration 18. */
export async function getRankingSettingsForTeam(): Promise<RankingSettingsView | null> {
  const db = untyped(await createClient());
  const { data, error } = await db.from("ranking_settings").select("*").maybeSingle();
  if (error) {
    if (NOT_YET.has(error.code)) return null;
    throw new DataLoadError("ranking settings", error);
  }
  if (!data) return null;
  const pct = (v: unknown, fallback: number) => (v === null || v === undefined ? fallback : Math.round(Number(v) * 100));
  const int = (v: unknown, fallback: number) => (v === null || v === undefined ? fallback : Number(v));
  const d = RANKING_FORM_DEFAULTS;
  return {
    version: int(data.version, 0),
    updatedAt: (data.updated_at as string | null) ?? undefined,
    values: {
      w_location: pct(data.w_location, d.w_location),
      w_preference: pct(data.w_preference, d.w_preference),
      w_quality: pct(data.w_quality, d.w_quality),
      w_freshness: pct(data.w_freshness, d.w_freshness),
      w_engagement: pct(data.w_engagement, d.w_engagement),
      w_affinity: pct(data.w_affinity, d.w_affinity),
      unverified_multiplier: pct(data.unverified_multiplier, d.unverified_multiplier),
      legacy_multiplier: pct(data.legacy_multiplier, d.legacy_multiplier),
      seen_multiplier: pct(data.seen_multiplier, d.seen_multiplier),
      freshness_days: int(data.freshness_days, d.freshness_days),
      max_per_organization: int(data.max_per_organization, d.max_per_organization),
      max_per_district: int(data.max_per_district, d.max_per_district),
    },
  };
}
