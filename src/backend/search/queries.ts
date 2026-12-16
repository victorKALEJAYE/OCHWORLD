import { cache } from "react";
import type { AreaEntry } from "@/algorithms/search-intent";
import { DataLoadError } from "@/backend/db/errors";
import { createClient } from "@/backend/db/server";
import type { ListingType, RentPeriod } from "@/shared/properties/types";

/** Every Abuja area with its other spellings, for the search-intent parser and suggestions. */
export const getAreaDictionary = cache(async (): Promise<AreaEntry[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("districts").select("slug, name, aliases").order("name");
  if (error) throw new DataLoadError("districts", error);
  return data.map((d) => ({ slug: d.slug, name: d.name, aliases: d.aliases ?? [] }));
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
