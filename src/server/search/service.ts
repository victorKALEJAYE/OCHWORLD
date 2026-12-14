import { hasFilters, parseSearchIntent, type SearchIntent } from "@/algorithms/search-intent";
import { getAreaDictionary } from "@/server/search/queries";
import type { PropertyFilters } from "@/shared/properties/filters";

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
