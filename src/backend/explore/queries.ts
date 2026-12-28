import { cache } from "react";
import { DataLoadError } from "@/backend/db/errors";
import { overallScore, type RatingCategory } from "@/shared/explore/constants";
import { createClient } from "@/backend/db/server";
import { getViewer } from "@/backend/auth/viewer";
import { districtPhoto } from "@/shared/config/photos";
import { ATTRACTIONS } from "@/shared/content/explore/attractions";
import { DISTRICT_PROFILES } from "@/shared/content/explore/districts";
import { getAreas } from "@/backend/discovery/queries";
import type { MapArea, MapHome, MapLandmark } from "@/shared/explore/map";
import { cardUrlFor } from "@/shared/media";
import { PROPERTY_TYPE_LABELS } from "@/shared/properties/constants";
import { formatPrice, formatPriceTag } from "@/shared/format";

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

/** Every rated district's scores and notes by category. Never throws: empty on failure. */
async function getAllRatings(): Promise<Map<string, MapArea["ratings"]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("district_ratings").select("category, score, note, district:districts(slug)");
  if (error) {
    console.error(new DataLoadError("district ratings", error));
    return new Map();
  }
  const byDistrict = new Map<string, MapArea["ratings"]>();
  for (const row of data) {
    if (!row.district) continue;
    const ratings = byDistrict.get(row.district.slug) ?? {};
    ratings[row.category] = { score: row.score, note: row.note ?? undefined };
    byDistrict.set(row.district.slug, ratings);
  }
  return byDistrict;
}

/**
 * SnapMap: every area with a centre, its published listings, hot deals and
 * team score, busiest first; plus landmarks placed in their district (we hold
 * no exact landmark points). Only public data.
 */
/** Published listings with a pin, at their approximate public point. Empty before migration 29 (logged). */
/** A part of the map: west, south, east, north (degrees). */
export type MapBounds = { west: number; south: number; east: number; north: number };

/** Most pins sent for one view; past this the map asks the visitor to zoom in. */
export const MAP_PIN_LIMIT = 300;

/**
 * Published listings with a public (approximate) point, either inside a part
 * of the map or with the given slugs. Pins load for what's on screen only, so
 * the page stays light however many listings there are.
 */
export async function findMapHomes(where: { bounds: MapBounds } | { slugs: string[] }): Promise<MapHome[]> {
  const supabase = await createClient();
  let query = supabase
    .from("properties")
    .select("slug, title, price, listing_type, rent_period, deal_label, map_lat, map_lng, property_type, bedrooms, bathrooms, district:districts(name), organization:organizations(verification_status, verified_until), property_images(url, position)")
    .eq("status", "published")
    .not("map_lat", "is", null);
  if ("bounds" in where) {
    const { west, south, east, north } = where.bounds;
    query = query.gte("map_lat", south).lte("map_lat", north).gte("map_lng", west).lte("map_lng", east);
  } else {
    if (where.slugs.length === 0) return [];
    query = query.in("slug", where.slugs);
  }
  const { data, error } = await query
    .order("position", { referencedTable: "property_images" })
    .limit(1, { referencedTable: "property_images" })
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(MAP_PIN_LIMIT);
  if (error) {
    console.error(new DataLoadError("listing pins", error));
    return [];
  }
  return data.flatMap((p) =>
    p.map_lat === null || p.map_lng === null
      ? []
      : [
          {
            slug: p.slug,
            title: p.title,
            price: formatPrice(p.price, p.rent_period ?? undefined),
            tag: formatPriceTag(p.price, p.rent_period ?? undefined),
            listingType: p.listing_type,
            point: [p.map_lat, p.map_lng] as [number, number],
            photo: p.property_images[0] ? cardUrlFor(p.property_images[0].url) : undefined,
            isDeal: p.deal_label !== null,
            type: PROPERTY_TYPE_LABELS[p.property_type],
            district: p.district?.name,
            bedrooms: p.bedrooms ?? undefined,
            bathrooms: p.bathrooms ?? undefined,
            ownerVerified:
              p.organization?.verification_status === "approved" &&
              (p.organization.verified_until === null || new Date(p.organization.verified_until).getTime() > Date.now()),
          },
        ]
  );
}

/** Areas and landmarks for SnapMap. Home pins load separately, for the part of the map in view. */
export async function getMapData(): Promise<{ areas: MapArea[]; landmarks: MapLandmark[] }> {
  const supabase = await createClient();
  const [areas, counts, deals, ratings] = await Promise.all([
    getAreas(),
    supabase.from("district_listing_counts").select("slug, listing_count"),
    supabase.from("properties").select("district:districts(slug)").eq("status", "published").not("deal_label", "is", null),
    getAllRatings(),
  ]);
  if (counts.error) throw new DataLoadError("areas", counts.error);
  if (deals.error) console.error(new DataLoadError("hot deals", deals.error));

  const listingsBySlug = new Map(counts.data.map((r) => [r.slug, r.listing_count]));
  const dealsBySlug = new Map<string, number>();
  for (const row of deals.data ?? []) {
    const slug = row.district?.slug;
    if (slug) dealsBySlug.set(slug, (dealsBySlug.get(slug) ?? 0) + 1);
  }

  const mapAreas: MapArea[] = areas
    .filter((a): a is typeof a & { centre: [number, number] } => a.centre !== null)
    .map((a) => ({
      slug: a.slug,
      name: a.name,
      centre: a.centre,
      phase: DISTRICT_PROFILES[a.slug]?.phase,
      listingCount: listingsBySlug.get(a.slug) ?? 0,
      dealCount: dealsBySlug.get(a.slug) ?? 0,
      score: overallScore(Object.fromEntries(Object.entries(ratings.get(a.slug) ?? {}).map(([k, r]) => [k, r.score]))),
      photo: districtPhoto(a.slug),
      summary: DISTRICT_PROFILES[a.slug]?.summary,
      ratings: ratings.get(a.slug) ?? {},
    }))
    .sort((x, y) => y.listingCount - x.listingCount || (y.score ?? 0) - (x.score ?? 0) || x.name.localeCompare(y.name));

  const onMap = new Set(mapAreas.map((a) => a.slug));
  const landmarks: MapLandmark[] = ATTRACTIONS.filter((a) => a.districtSlug && onMap.has(a.districtSlug)).map((a) => ({
    name: a.name,
    kind: a.kind,
    districtSlug: a.districtSlug!,
  }));
  return { areas: mapAreas, landmarks };
}

export type HomeDistrict = {
  slug: string;
  name: string;
  phase?: string;
  summary?: string;
  listingCount: number;
  score: number | null;
  photo?: string;
  ratings: DistrictRatings;
};

/**
 * Homepage "District Rating" panel: the best-rated districts with their scores,
 * or, before the team rates any, the busiest ones. Never throws.
 */
export async function getHomeDistricts(limit = 4): Promise<HomeDistrict[]> {
  try {
    const supabase = await createClient();
    const [rated, counts] = await Promise.all([
      getTopRatedDistricts(limit),
      supabase.from("district_listing_counts").select("id, slug, name, listing_count"),
    ]);
    if (counts.error) throw new DataLoadError("districts", counts.error);
    const bySlug = new Map(counts.data.map((d) => [d.slug, d]));
    const picks =
      rated.length > 0
        ? rated.map((r) => ({ slug: r.slug, score: r.score as number | null }))
        : [...counts.data]
            .sort((a, b) => b.listing_count - a.listing_count || a.name.localeCompare(b.name))
            .slice(0, limit)
            .map((d) => ({ slug: d.slug, score: null }));
    return await Promise.all(
      picks.map(async ({ slug, score }) => {
        const row = bySlug.get(slug);
        return {
          slug,
          name: row?.name ?? slug,
          phase: DISTRICT_PROFILES[slug]?.phase,
          summary: DISTRICT_PROFILES[slug]?.summary,
          listingCount: row?.listing_count ?? 0,
          score,
          photo: districtPhoto(slug),
          ratings: row && score !== null ? await getDistrictRatings(row.id) : {},
        };
      })
    );
  } catch (error) {
    console.error(error);
    return [];
  }
}

/**
 * Slugs of the signed-in visitor's saved homes, for SnapMap's "Saved" tab;
 * null when signed out. RLS limits it to the visitor's own rows and to
 * listings still published. Failure is logged and shows an empty tab.
 */
export async function getSavedHomeSlugs(): Promise<string[] | null> {
  if (!(await getViewer())) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("saved_properties").select("property:properties(slug)").limit(500);
  if (error) {
    console.error(new DataLoadError("saved homes for the map", error));
    return [];
  }
  return data.flatMap((row) => (row.property ? [row.property.slug] : []));
}

/** The visitor's saved homes for the map's Saved tab: all their slugs, and pins for those with a point. Null when signed out. */
export async function getSavedMapHomes(): Promise<{ slugs: string[]; homes: MapHome[] } | null> {
  const slugs = await getSavedHomeSlugs();
  if (slugs === null) return null;
  return { slugs, homes: await findMapHomes({ slugs }) };
}
