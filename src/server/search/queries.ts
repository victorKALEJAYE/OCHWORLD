import { cache } from "react";
import type { AreaEntry } from "@/algorithms/search-intent";
import { DataLoadError } from "@/server/db/errors";
import { createClient } from "@/server/db/server";
import type { ListingType, RentPeriod } from "@/shared/properties/types";

/** Every Abuja area with its other spellings, for the search-intent parser and suggestions. */
export const getAreaDictionary = cache(async (): Promise<AreaEntry[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("districts").select("slug, name, aliases").order("name");
  if (!error) return data.map((d) => ({ slug: d.slug, name: d.name, aliases: d.aliases ?? [] }));
  // 42703: aliases (migration 16) not in this database yet; names still work.
  if (error.code !== "42703") throw new DataLoadError("districts", error);
  const fallback = await supabase.from("districts").select("slug, name").order("name");
  if (fallback.error) throw new DataLoadError("districts", fallback.error);
  return fallback.data.map((d) => ({ slug: d.slug, name: d.name, aliases: [] }));
});

export type ListingSuggestion = {
  slug: string;
  title: string;
  district: string;
  price: number;
  listingType: ListingType;
  rentPeriod: RentPeriod | null;
};

/** Up to five published listings matching what someone is typing (prefixes and typos allowed). */
export async function suggestListings(text: string): Promise<ListingSuggestion[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_suggest", { p_q: text.slice(0, 100), p_limit: 5 });
  // PGRST202: search_suggest (migration 17) isn't in this database yet; suggest areas only.
  if (error?.code === "PGRST202") return [];
  if (error) throw new DataLoadError("search suggestions", error);
  return (data ?? []).map((r) => ({
    slug: r.slug,
    title: r.title,
    district: r.district,
    price: r.price,
    listingType: r.listing_type,
    rentPeriod: r.rent_period,
  }));
}
