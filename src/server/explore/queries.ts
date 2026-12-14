import { cache } from "react";
import { DataLoadError } from "@/server/db/errors";
import { overallScore, type RatingCategory } from "@/shared/explore/constants";
import { createClient } from "@/server/db/server";

export type DistrictRating = { score: number; note?: string; updatedAt: string };
export type DistrictRatings = Partial<Record<RatingCategory, DistrictRating>>;

/** A district by slug with its published-listing count, or null. */
export const getDistrict = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("district_listing_counts")
    .select("id, name, slug, listing_count")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new DataLoadError("this district", error);
  return data ? { id: data.id, name: data.name, slug: data.slug, listingCount: data.listing_count } : null;
});

/** The OCHWORLD team's scores for a district. Missing categories aren't rated yet. */
export async function getDistrictRatings(districtId: number): Promise<DistrictRatings> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("district_ratings")
    .select("category, score, note, updated_at")
    .eq("district_id", districtId);
  // Ratings are extra information: if the table isn't there yet, show "not yet rated".
  if (error) {
    console.error(new DataLoadError("district ratings", error));
    return {};
  }
  return Object.fromEntries(
    data.map((r) => [r.category, { score: r.score, note: r.note ?? undefined, updatedAt: r.updated_at }])
  ) as DistrictRatings;
}

export type RatedDistrict = { name: string; slug: string; score: number };

/**
 * Districts with the highest overall team rating (average of rated categories),
 * best first. Empty when nothing is rated yet. Never throws.
 */
export async function getTopRatedDistricts(limit = 4): Promise<RatedDistrict[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("district_ratings").select("category, score, district:districts(name, slug)");
  if (error) {
    console.error(new DataLoadError("district ratings", error));
    return [];
  }
  const byDistrict = new Map<string, { name: string; scores: Partial<Record<RatingCategory, number>> }>();
  for (const row of data) {
    if (!row.district) continue;
    const entry = byDistrict.get(row.district.slug) ?? { name: row.district.name, scores: {} };
    entry.scores[row.category] = row.score;
    byDistrict.set(row.district.slug, entry);
  }
  return [...byDistrict.entries()]
    .map(([slug, d]) => ({ slug, name: d.name, score: overallScore(d.scores) ?? 0 }))
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}
