import { cache } from "react";
import { PAGE_SIZE } from "@/shared/properties/constants";
import { sanitizeSearchText, type PropertyFilters } from "@/shared/properties/filters";
import {
  CARD_COLUMNS,
  DETAIL_COLUMNS,
  toDistrictSummary,
  toOrganizationSummary,
  toPropertyCard,
  toPropertyDetail,
} from "@/server/properties/mappers";
import type {
  DistrictSummary,
  OrganizationSummary,
  OrganizationProfile,
  OrganizationType,
  PartnerSummary,
  PropertyCardData,
  PropertyDetail,
} from "@/shared/properties/types";
import { getViewer } from "@/server/auth/viewer";
import { createClient } from "@/server/db/server";
import { DataLoadError } from "@/server/db/errors";

/**
 * Read-only queries for the public marketplace. Server-side only.
 *
 * Every query runs with the visitor's own session (anon or signed in), so the
 * database's RLS policies decide what is visible: only published listings.
 * The explicit `status = published` filters below are for index use and
 * clarity, not security.
 */

export type SearchResult = {
  items: PropertyCardData[];
  total: number;
  page: number;
  pageCount: number;
};

/** Districts with their published-listing counts. Cached per request. */
export const getDistricts = cache(async (): Promise<DistrictSummary[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("district_listing_counts")
    .select("id, name, slug, listing_count")
    .order("name");
  if (error) throw new DataLoadError("districts", error);
  return data.map(toDistrictSummary);
});

/** All organizations (agencies, landlords, developers), alphabetical. */
export const getOrganizations = cache(async (): Promise<OrganizationSummary[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .select("name, slug, type, about")
    .order("name");
  if (error) throw new DataLoadError("agents", error);
  return data.map(toOrganizationSummary);
});

/** Public organization details. Private landlord phone numbers stay withheld by the database view. */
export const getOrganizationProfile = cache(async (slug: string): Promise<OrganizationProfile | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .select("id, name, slug, type, about, website, logo_url")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new DataLoadError("organization profile", error);
  if (!data) return null;

  const { data: contact, error: contactError } = await supabase
    .from("organization_contacts")
    .select("phone")
    .eq("id", data.id)
    .maybeSingle();
  if (contactError) throw new DataLoadError("organization contact", contactError);

  return {
    id: data.id,
    name: data.name,
    slug: data.slug,
    type: data.type,
    about: data.about ?? undefined,
    website: data.website ?? undefined,
    logoUrl: data.logo_url ?? undefined,
    phone: contact?.phone ?? undefined,
  };
});

/** Public, published listings for one organization profile. */
export async function getOrganizationProperties(organizationId: string, limit = 100): Promise<PropertyCardData[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select(CARD_COLUMNS)
    .eq("organization_id", organizationId)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .order("position", { referencedTable: "property_images" })
    .limit(1, { referencedTable: "property_images" })
    .limit(limit);
  if (error) throw new DataLoadError("organization listings", error);
  return data.map(toPropertyCard);
}

/** Featured listings first, then the newest. Used on the homepage. */
export async function getFeaturedProperties(limit = 6): Promise<PropertyCardData[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select(CARD_COLUMNS)
    .eq("status", "published")
    .order("is_featured", { ascending: false })
    .order("published_at", { ascending: false })
    .order("position", { referencedTable: "property_images" })
    .limit(1, { referencedTable: "property_images" })
    .limit(limit);
  if (error) throw new DataLoadError("featured properties", error);
  return data.map(toPropertyCard);
}

/** Card data for the given listings (published only), keyed by id; order is the caller's. */
export async function getPropertyCardsByIds(ids: string[]): Promise<Map<string, PropertyCardData>> {
  if (ids.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select(CARD_COLUMNS)
    .eq("status", "published")
    .in("id", ids)
    .order("position", { referencedTable: "property_images" })
    .limit(1, { referencedTable: "property_images" });
  if (error) throw new DataLoadError("listing cards", error);
  return new Map(data.map((row) => [row.id, toPropertyCard(row)]));
}

/** Filter values resolved from URL slugs to ids, or null when nothing can match. */
type ResolvedFilters = { textSearch?: string; district?: number; organization?: string; ownerIds?: string[] };

async function resolveFilters(filters: PropertyFilters): Promise<ResolvedFilters | null> {
  // Area names, types, bedrooms and budgets in the text were already turned
  // into filters by the search page (server/search/service.ts); what is left is
  // searched as words.
  const textSearch = filters.q ? sanitizeSearchText(filters.q) || undefined : undefined;
  // Filters arrive as slugs (readable URLs); the table stores ids.
  const [districtId, organizationId, ownerIds] = await Promise.all([
    filters.district ? idForSlug("districts", filters.district) : undefined,
    filters.agency ? idForSlug("organizations", filters.agency) : undefined,
    filters.owner ? organizationIdsOfType(filters.owner) : undefined,
  ]);
  if (districtId === null || organizationId === null) return null; // unknown slug: nothing matches
  if (ownerIds && ownerIds.length === 0) return null;
  return { textSearch, district: districtId ?? undefined, organization: organizationId ?? undefined, ownerIds };
}

/** The query-builder methods the listing filters use. */
interface Filterable<T> {
  eq(column: string, value: string | number | boolean): T;
  in(column: string, values: string[]): T;
  gte(column: string, value: number): T;
  lte(column: string, value: number): T;
  or(filters: string): T;
}

/** Applies the hard filters (the same for every sort). */
function applyFilters<T extends Filterable<T>>(query: T, filters: PropertyFilters, r: ResolvedFilters, textMatch: "indexed" | "contains"): T {
  let q = query.eq("status", "published");
  if (filters.listing) q = q.eq("listing_type", filters.listing);
  if (filters.category) q = q.eq("category", filters.category);
  if (filters.type) q = q.eq("property_type", filters.type);
  if (r.district !== undefined) q = q.eq("district_id", r.district);
  if (r.organization !== undefined) q = q.eq("organization_id", r.organization);
  if (r.ownerIds) q = q.in("organization_id", r.ownerIds);
  if (filters.period) q = q.eq("rent_period", filters.period);
  if (filters.minPrice) q = q.gte("price", filters.minPrice);
  if (filters.maxPrice) q = q.lte("price", filters.maxPrice);
  if (filters.beds) q = q.gte("bedrooms", filters.beds);
  if (r.textSearch) {
    // Quoted values so spaces and full stops in the text can't change the filter.
    const like = `"%${r.textSearch}%"`;
    q =
      textMatch === "indexed"
        ? // Whole words anywhere (full-text index), or part of the title (trigram index).
          q.or(`search_document.wfts(simple)."${r.textSearch}",title.ilike.${like}`)
        : q.or(`title.ilike.${like},address.ilike.${like},description.ilike.${like}`);
  }
  return q;
}

/** Filtered, sorted, paginated search for /properties (newest or price order). */
export async function searchProperties(filters: PropertyFilters): Promise<SearchResult> {
  const supabase = await createClient();
  const empty: SearchResult = { items: [], total: 0, page: filters.page, pageCount: 0 };
  const resolved = await resolveFilters(filters);
  if (!resolved) return empty;

  const from = (filters.page - 1) * PAGE_SIZE;

  function run(textMatch: "indexed" | "contains") {
    let query = applyFilters(supabase.from("properties").select(CARD_COLUMNS, { count: "exact" }), filters, resolved!, textMatch);
    query =
      filters.sort === "price_asc"
        ? query.order("price", { ascending: true })
        : filters.sort === "price_desc"
          ? query.order("price", { ascending: false })
          : query.order("published_at", { ascending: false });

    return query
      .order("id") // tie-breaker so pages don't overlap
      .order("position", { referencedTable: "property_images" })
      .limit(1, { referencedTable: "property_images" })
      .range(from, from + PAGE_SIZE - 1);
  }

  let { data, error, count } = await run("indexed");
  // 42703: the search index (migration 17) isn't in this database yet. Search
  // the slow way rather than failing, until the migration has been applied.
  if (resolved.textSearch && error?.code === "42703") ({ data, error, count } = await run("contains"));

  // PGRST103: the requested page is past the last result (e.g. an old shared link).
  if (error?.code === "PGRST103") return empty;
  if (error || !data) throw new DataLoadError("properties", error);

  const total = count ?? 0;
  return {
    items: data.map(toPropertyCard),
    total,
    page: filters.page,
    pageCount: Math.ceil(total / PAGE_SIZE),
  };
}

/** Most listings a ranked search considers (newest first). */
export const RANKED_SEARCH_LIMIT = 500;

/**
 * Ids of listings matching the hard filters, newest first, at most
 * RANKED_SEARCH_LIMIT: the candidates for a "Best match" search.
 */
export async function searchPropertyIds(filters: PropertyFilters): Promise<string[]> {
  const supabase = await createClient();
  const resolved = await resolveFilters(filters);
  if (!resolved) return [];
  const run = (textMatch: "indexed" | "contains") =>
    applyFilters(supabase.from("properties").select("id"), filters, resolved, textMatch)
      .order("published_at", { ascending: false })
      .order("id")
      .limit(RANKED_SEARCH_LIMIT);
  let { data, error } = await run("indexed");
  if (resolved.textSearch && error?.code === "42703") ({ data, error } = await run("contains"));
  if (error || !data) throw new DataLoadError("properties", error);
  return data.map((row) => row.id);
}

/** A published listing with photos and its organization, or null. */
export const getPropertyBySlug = cache(async (slug: string): Promise<(PropertyDetail & { id: string }) | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select(DETAIL_COLUMNS)
    .eq("slug", slug)
    .eq("status", "published")
    .order("position", { referencedTable: "property_images" })
    .maybeSingle();
  if (error) throw new DataLoadError("this property", error);
  if (!data) return null;

  const property = toPropertyDetail(data);
  // Contact columns aren't publicly readable on `organizations`; the
  // `organization_contacts` view returns business numbers only (never landlords').
  if (property.organization.id) {
    const { data: contact } = await supabase
      .from("organization_contacts")
      .select("phone")
      .eq("id", property.organization.id)
      .maybeSingle();
    property.organization.phone = contact?.phone ?? undefined;
  }
  return property;
});

/** Other published listings in the same district, excluding the current one. */
export async function getSimilarProperties(districtSlug: string, excludeId: string, limit = 3) {
  const districtId = await idForSlug("districts", districtSlug);
  if (!districtId) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select(CARD_COLUMNS)
    .eq("status", "published")
    .eq("district_id", districtId)
    .neq("id", excludeId)
    .order("published_at", { ascending: false })
    .order("position", { referencedTable: "property_images" })
    .limit(1, { referencedTable: "property_images" })
    .limit(limit);
  if (error) throw new DataLoadError("similar properties", error);
  return data.map(toPropertyCard);
}

/**
 * Which of these listings the signed-in user has favourited. Empty for guests.
 * One query per page of cards; RLS limits it to the user's own rows. Failure
 * is non-fatal: hearts just start empty.
 */
export async function getFavouriteIds(propertyIds: string[]): Promise<Set<string>> {
  if (propertyIds.length === 0 || !(await getViewer())) return new Set();
  const supabase = await createClient();
  const { data, error } = await supabase.from("saved_properties").select("property_id").in("property_id", propertyIds);
  if (error) {
    console.error(error);
    return new Set();
  }
  return new Set(data.map((row) => row.property_id));
}

/** Whether the signed-in user has saved this property (RLS limits the check to their own rows). */
export async function isPropertySaved(propertyId: string): Promise<boolean> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("saved_properties")
    .select("property_id", { count: "exact", head: true })
    .eq("property_id", propertyId);
  if (error) throw new DataLoadError("saved state", error);
  return (count ?? 0) > 0;
}

/** Resolves a slug to its id. undefined = no filter, null = unknown slug. */
async function idForSlug(table: "districts", slug: string): Promise<number | null>;
async function idForSlug(table: "organizations", slug: string): Promise<string | null>;
async function idForSlug(table: "districts" | "organizations", slug: string): Promise<number | string | null> {
  const supabase = await createClient();
  // Two literal queries (rather than .from(table)) keep the result types precise.
  const { data, error } =
    table === "districts"
      ? await supabase.from("districts").select("id").eq("slug", slug).maybeSingle()
      : await supabase.from("organizations").select("id").eq("slug", slug).maybeSingle();
  if (error) throw new DataLoadError(table, error);
  return data?.id ?? null;
}

/** Typed district names to slugs, allowing common spellings ("Wuse 2", "CBD"). */
/** Ids of every organization of one type (e.g. private landlords). */
async function organizationIdsOfType(type: OrganizationType): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("organizations").select("id").eq("type", type);
  if (error) throw new DataLoadError("organizations", error);
  return data.map((o) => o.id);
}

/**
 * Hot deals: published listings the OCHWORLD team has given an offer label
 * ("No agency fee", "Price reduced"…), newest first. Never throws: the homepage
 * simply leaves the section out.
 */
export async function getHotDeals(limit = 8): Promise<PropertyCardData[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select(CARD_COLUMNS)
    .eq("status", "published")
    .not("deal_label", "is", null)
    .order("published_at", { ascending: false })
    .order("position", { referencedTable: "property_images" })
    .limit(1, { referencedTable: "property_images" })
    .limit(limit);
  if (error) {
    console.error(new DataLoadError("hot deals", error));
    return [];
  }
  return data.map(toPropertyCard);
}

/** How many published listings cost at most each amount (for the price packages). */
export async function countListingsUpTo(amounts: number[]): Promise<Record<number, number | null>> {
  const supabase = await createClient();
  const counts = await Promise.all(
    amounts.map(async (amount) => {
      const { count, error } = await supabase
        .from("properties")
        .select("id", { count: "exact", head: true })
        .eq("status", "published")
        .lte("price", amount);
      if (error) console.error(new DataLoadError("listing counts", error));
      return [amount, error ? null : (count ?? 0)] as const;
    })
  );
  return Object.fromEntries(counts);
}

/** Organizations the OCHWORLD team shows as premium partners. Never throws. */
export async function getPremiumPartners(limit = 8): Promise<PartnerSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .select("name, slug, type, logo_url")
    .eq("is_premium_partner", true)
    .order("name")
    .limit(limit);
  if (error) {
    console.error(new DataLoadError("premium partners", error));
    return [];
  }
  return data.map((o) => ({ name: o.name, slug: o.slug, type: o.type, logoUrl: o.logo_url ?? undefined }));
}
