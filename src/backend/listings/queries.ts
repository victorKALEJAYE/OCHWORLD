import { DataLoadError } from "@/backend/db/errors";
import type { ListingType, PropertyType, RentPeriod } from "@/shared/properties/types";
import type { Enums, Tables } from "@/shared/database.types";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import { getTeam } from "@/backend/team/queries";
import { cardUrlFor } from "@/shared/media";

/**
 * Listing management (agent/landlord dashboard). RLS limits every row to the
 * signed-in user's organizations, so these never see another tenant's data.
 */

export type ListingStatus = Enums<"listing_status">;

export type ManagedListing = {
  id: string;
  slug: string;
  title: string;
  status: ListingStatus;
  listingType: ListingType;
  price: number;
  rentPeriod?: RentPeriod;
  district: string;
  imageUrl?: string;
  isFeatured: boolean;
  updatedAt: string;
  viewCount?: number;
  enquiryCount?: number;
  photoCount: number;
  /** People who saved it (the heart button). Undefined when it can't be loaded. */
  likeCount?: number;
};

type ManagedRow = Pick<
  Tables<"properties">,
  "id" | "slug" | "title" | "status" | "listing_type" | "price" | "rent_period" | "is_featured" | "updated_at"
> & {
  district: { name: string } | null;
  property_images: { url: string; position: number }[];
};

/** All of an organization's listings (drafts, published, archived), recently edited first. */
export async function getManagedListings(organizationId: string, status?: ListingStatus): Promise<ManagedListing[]> {
  const supabase = await createClient();
  let query = supabase
    .from("properties")
    .select(
      "id, slug, title, status, listing_type, price, rent_period, is_featured, updated_at, district:districts(name), property_images(url, position)"
    )
    .eq("organization_id", organizationId);
  if (status) query = query.eq("status", status);
  // Agents limited to their own listings (migration 26). Published listings are
  // public, so RLS alone would still return the organization's other ones.
  const mine = await getMyListingIds(organizationId);
  if (mine) query = query.in("id", mine);

  const { data, error } = await query
    .order("updated_at", { ascending: false })
    .order("position", { referencedTable: "property_images" })
    .limit(200);
  if (error) throw new DataLoadError("your listings", error);

  const [{ data: analytics, error: analyticsError }, likes] = await Promise.all([
    supabase.rpc("get_listing_analytics", { org_uuid: organizationId }),
    getListingLikes(organizationId),
  ]);
  if (analyticsError) console.error("Listing analytics are temporarily unavailable", analyticsError);
  const statsById = new Map((analytics ?? []).map((item) => [item.property_id, item] as const));

  return (data as unknown as ManagedRow[]).map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: row.status,
    listingType: row.listing_type,
    price: row.price,
    rentPeriod: row.rent_period ?? undefined,
    district: row.district?.name ?? "",
    imageUrl: row.property_images[0] ? cardUrlFor(row.property_images[0].url) : undefined,
    isFeatured: row.is_featured,
    updatedAt: row.updated_at,
    viewCount: statsById.get(row.id)?.view_count,
    enquiryCount: statsById.get(row.id)?.enquiry_count,
    photoCount: row.property_images.length,
    likeCount: likes?.get(row.id),
  }));
}

/**
 * How many people saved each listing this person works on: a number, never who
 * (migration 38). Null when it can't be loaded; it never breaks the page.
 */
export async function getListingLikes(organizationId: string): Promise<Map<string, number> | null> {
  const { data, error } = await untyped(await createClient()).rpc("listing_likes", { p_org: organizationId });
  if (error) {
    console.error("Listing likes are temporarily unavailable", error);
    return null;
  }
  return new Map((data as { property_id: string; likes: number }[]).map((r) => [r.property_id, Number(r.likes)]));
}

export type ListingPhoto = { id: string; url: string; storagePath: string | null; position: number };

export type EditableListing = {
  id: string;
  organizationId: string;
  slug: string;
  status: ListingStatus;
  title: string;
  description: string;
  listingType: ListingType;
  propertyType: PropertyType;
  districtId: number;
  price: number;
  rentPeriod?: RentPeriod;
  address: string;
  bedrooms?: number;
  bathrooms?: number;
  areaSqm?: number;
  isFurnished: boolean;
  features: string[];
  landSizeSqm?: number;
  titleDocument?: string;
  completionPercent?: number;
  developmentNote?: string;
  /** Migration 29: the exact pin the team placed, [latitude, longitude]. Never shown publicly. */
  pin?: [number, number];
  photos: ListingPhoto[];
};

type EditableRow = Tables<"properties"> & {
  property_images: Pick<Tables<"property_images">, "id" | "url" | "storage_path" | "position">[];
};

/** A listing the user may edit, with its photos, or null (missing or another organization's). */
export async function getEditableListing(id: string): Promise<EditableListing | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select("*, property_images(id, url, storage_path, position)")
    .eq("id", id)
    .order("position", { referencedTable: "property_images" })
    .maybeSingle();
  if (error) throw new DataLoadError("this listing", error);
  if (!data) return null;

  const row = data as unknown as EditableRow;
  // Readable only by people who may manage the listing (RLS). Missing before migration 29: no pin.
  const location = await untyped(supabase).from("property_locations").select("lat, lng").eq("property_id", id).maybeSingle();
  if (location.error) console.error(new DataLoadError("this listing's pin", location.error));
  const point = location.data as { lat: number; lng: number } | null;
  return {
    id: row.id,
    organizationId: row.organization_id,
    slug: row.slug,
    status: row.status,
    title: row.title,
    description: row.description ?? "",
    listingType: row.listing_type,
    propertyType: row.property_type,
    districtId: row.district_id,
    price: row.price,
    rentPeriod: row.rent_period ?? undefined,
    address: row.address ?? "",
    bedrooms: row.bedrooms ?? undefined,
    bathrooms: row.bathrooms ?? undefined,
    areaSqm: row.area_sqm ?? undefined,
    isFurnished: row.is_furnished,
    features: row.features,
    landSizeSqm: row.land_size_sqm ?? undefined,
    titleDocument: row.title_document ?? undefined,
    completionPercent: row.completion_percent ?? undefined,
    developmentNote: row.development_note ?? undefined,
    pin: point ? [point.lat, point.lng] : undefined,
    photos: row.property_images.map((p) => ({
      id: p.id,
      url: p.url,
      storagePath: p.storage_path,
      position: p.position,
    })),
  };
}

/** `centre` ([latitude, longitude]) lets the listing form's map open on the chosen district. */
export type DistrictOption = { id: number; name: string; centre: [number, number] | null };

export async function getDistrictOptions(): Promise<DistrictOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("districts").select("id, name, lat, lng").order("name");
  if (error) throw new DataLoadError("districts", error);
  return data.map((d) => ({ id: d.id, name: d.name, centre: d.lat !== null && d.lng !== null ? [d.lat, d.lng] : null }));
}

/**
 * The listings the signed-in member works on, or null when they work on all of
 * the organization's listings (owners, admins, and agents when the
 * organization doesn't limit them). Migration 26.
 */
export async function getMyListingIds(organizationId: string): Promise<string[] | null> {
  const { data, error } = await untyped(await createClient()).rpc("my_listing_ids", { p_org: organizationId });
  // Before migration 26 reaches a database nobody is limited (PGRST202: no such function).
  if (error?.code === "PGRST202") return null;
  if (error) throw new DataLoadError("your listings", error);
  return (data as string[] | null) ?? null;
}

/** Whether the signed-in member may edit this listing and read its enquiries. */
export async function canWorkOnListing(organizationId: string, propertyId: string): Promise<boolean> {
  const { data, error } = await untyped(await createClient()).rpc("can_work_on_listing", { p_org: organizationId, p_property: propertyId });
  if (error) {
    console.error("can_work_on_listing failed", error);
    return false;
  }
  return data === true;
}

export type ListingAgent = { userId: string; name: string; assigned: boolean };

/** The organization's agents, and which of them are assigned to this listing. */
export async function getListingAgents(organizationId: string, propertyId: string): Promise<ListingAgent[]> {
  const [team, assigned] = await Promise.all([
    getTeam(organizationId),
    untyped(await createClient())
      .from("property_agents")
      .select("user_id")
      .eq("property_id", propertyId)
      .then(({ data, error }) => {
        if (error) throw new DataLoadError("listing agents", error);
        return new Set((data as { user_id: string }[]).map((r) => r.user_id));
      }),
  ]);
  return team
    .filter((m) => m.role === "agent")
    .map((m) => ({ userId: m.userId, name: m.name, assigned: assigned.has(m.userId) }));
}
