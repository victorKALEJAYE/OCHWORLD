import { hasFilters, parseSearchIntent, type SearchIntent } from "@/algorithms/search-intent";
import { diversify } from "@/algorithms/discovery";
import { areaRelevance } from "@/algorithms/location";
import { rankCandidates } from "@/algorithms/ranking";
import { getAreas, getDiscoverySettings, getRankingSignals, getTravelTimes } from "@/backend/discovery/queries";
import { getChosenArea, getVisitorSignals, personalScores, timeOfDay } from "@/backend/discovery/service";
import {
  getPropertyCardsByIds,
  RANKED_SEARCH_LIMIT,
  searchProperties,
  searchPropertyIds,
  type SearchResult,
} from "@/backend/properties/queries";
import { getAreaDictionary } from "@/backend/search/queries";
import { sponsoredCards } from "@/backend/ads/service";
import { PAGE_SIZE, type SortOption } from "@/shared/properties/constants";
import type { PropertyFilters } from "@/shared/properties/filters";
import type { PropertyCardData } from "@/shared/properties/types";

/**
 * What the search box text means, merged into the filters already in the URL.
 * Filters the visitor set explicitly always win over words in the text.
 * Returns null when the text holds no filters (plain text search).
 */
export async function understandSearch(
  filters: PropertyFilters
): Promise<{ filters: PropertyFilters; intent: SearchIntent } | null> {
  if (!filters.q) return null;
  const areas = await getAreaDictionary().catch((error) => {
    console.error(error);
    return [];
  });
  const intent = parseSearchIntent(filters.q, areas);
  if (!hasFilters(intent)) return null;

  const merged: PropertyFilters = { ...filters, q: intent.text || undefined, page: 1 };
  merged.listing ??= intent.listing;
  merged.period ??= intent.period;
  merged.category ??= intent.category;
  merged.type ??= intent.type;
  merged.beds ??= intent.beds;
  merged.minPrice ??= intent.minPrice;
  merged.maxPrice ??= intent.maxPrice;
  merged.district ??= intent.district;
  return { filters: merged, intent };
}

export type ListingSearch = SearchResult & {
  /** The order actually used ("best" falls back to "newest" before migration 19). */
  sort: SortOption;
  /** Ids on this page, in order, and the position of the first one (for search outcomes). */
  ids: string[];
  offset: number;
  rankingVersion: number | null;
  /** True when more matches exist than a ranked search considers. */
  capped: boolean;
  /** Paid cards for this page's "Sponsored" slots ("Best match" only), with their positions. */
  sponsored: { position: number; card: PropertyCardData }[];
};

/**
 * Search results for /properties. "Best match" ranks every match (up to
 * RANKED_SEARCH_LIMIT, newest first) with the discovery engine: the chosen
 * area (unless the search names one), the visitor's taste and listing
 * quality. Hard filters are never traded off. Other sorts are plain
 * database order. No seen-penalty here: search results don't reshuffle.
 */
export async function findListings(filters: PropertyFilters): Promise<ListingSearch> {
  const offset = (filters.page - 1) * PAGE_SIZE;
  const plain = async (sort: SortOption): Promise<ListingSearch> => {
    const result = await searchProperties({ ...filters, sort });
    return { ...result, sort, ids: result.items.map((p) => p.id), offset, rankingVersion: null, capped: false, sponsored: [] };
  };
  if (filters.sort !== "best") return plain(filters.sort);

  const ids = await searchPropertyIds(filters);
  const candidates = await getRankingSignals(ids);
  if (!candidates) return plain("newest");

  const [settings, area, visitor] = await Promise.all([getDiscoverySettings(), getChosenArea(), getVisitorSignals()]);
  const now = new Date();
  let relevance: Map<string, number> | undefined;
  if (area && !filters.district) {
    const [areas, travel] = await Promise.all([getAreas(), getTravelTimes()]);
    relevance = new Map(areaRelevance(area.slug, areas, travel, { at: timeOfDay(now) }).map((r) => [r.slug, r.relevance]));
  }
  const ranked = rankCandidates(
    candidates,
    { now, areaRelevance: relevance, originName: area?.name, ...personalScores(candidates, visitor.profile) },
    settings.ranking
  );
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const ordered = diversify(
    ranked.map((r) => byId.get(r.id)!),
    { ...settings.diversity, districtChosen: !!filters.district }
  );

  const total = ordered.length;
  const pageIds = ordered.slice(offset, offset + PAGE_SIZE).map((c) => c.id);
  // Sponsored slots (ADR-0003): chosen after organic ranking, among listings that pass these filters.
  const [cards, sponsored] = await Promise.all([
    getPropertyCardsByIds(pageIds),
    sponsoredCards({
      placement: "search_results",
      pageIds,
      scores: new Map(ranked.map((r) => [r.id, r.score])),
      page: filters.page,
      now,
    }).catch((error) => {
      console.error("sponsored search slots failed", error);
      return [];
    }),
  ]);
  const items = pageIds.map((id) => cards.get(id)).filter((c): c is PropertyCardData => !!c);
  return {
    items,
    total,
    page: filters.page,
    pageCount: Math.ceil(total / PAGE_SIZE),
    sort: "best",
    ids: items.map((p) => p.id),
    offset,
    rankingVersion: settings.ranking.version,
    capped: ids.length >= RANKED_SEARCH_LIMIT,
    sponsored,
  };
}
