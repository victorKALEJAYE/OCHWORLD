import { cache } from "react";
import type { Campaign } from "@/algorithms/sponsored";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import { DataLoadError } from "@/backend/db/errors";
import { getMyListingIds } from "@/backend/listings/queries";
import {
  effectiveStatus,
  type AdCampaign,
  type AdCampaignStatus,
  type AdPackage,
  type AdPlacement,
  type AdPlacementKey,
  type OrganizationType,
} from "@/shared/ads";

/** Error codes meaning "migration 21 isn't applied to this database yet". */
export const ADS_NOT_YET = new Set(["42P01", "42703", "42704", "PGRST202", "PGRST205"]);

/** Live campaigns for a placement (public; no prices). Empty on databases without ads. */
export const getSponsoredCandidates = cache(async (placement: AdPlacementKey): Promise<Campaign[]> => {
  const { data, error } = await untyped(await createClient()).rpc("sponsored_candidates", { p_placement: placement });
  if (error) {
    if (!ADS_NOT_YET.has(error.code)) console.error("sponsored candidates failed", error);
    return [];
  }
  return (data as { campaign_id: string; property_id: string; starts_at: string; ends_at: string; impressions: number; impressions_cap: number | null }[]).map(
    (r) => ({
      campaignId: r.campaign_id,
      propertyId: r.property_id,
      startsAt: new Date(r.starts_at),
      endsAt: new Date(r.ends_at),
      impressions: r.impressions,
      impressionsCap: r.impressions_cap,
    })
  );
});

type PlacementRow = { key: AdPlacementKey; name: string; description: string; slot_rule: string; is_active: boolean };
type PackageRow = {
  id: string;
  placement: AdPlacementKey;
  name: string;
  description: string | null;
  days: number;
  price_naira: number;
  impressions_cap: number | null;
  organization_types: OrganizationType[];
  is_active: boolean;
};
type CampaignRow = {
  id: string;
  reference: string;
  organization_id: string;
  placement: AdPlacementKey;
  days: number;
  price_naira: number;
  impressions_cap: number | null;
  status: AdCampaignStatus;
  rejection_reason: string | null;
  starts_at: string | null;
  ends_at: string | null;
  impressions: number;
  clicks: number;
  enquiries: number;
  amount_paid: number | null;
  needs_attention: string | null;
  created_at: string;
  property: { id: string; title: string; slug: string } | null;
  package: { name: string } | null;
  organization?: { name: string } | null;
};

const CAMPAIGN_COLUMNS =
  "id, reference, organization_id, placement, days, price_naira, impressions_cap, status, rejection_reason, starts_at, ends_at, impressions, clicks, enquiries, amount_paid, needs_attention, created_at, property:properties(id, title, slug), package:ad_packages(name)";

function toCampaign(r: CampaignRow): AdCampaign {
  return {
    id: r.id,
    reference: r.reference,
    organizationId: r.organization_id,
    organizationName: r.organization?.name,
    property: r.property,
    packageName: r.package?.name ?? "Package",
    placement: r.placement,
    days: r.days,
    priceNaira: r.price_naira,
    impressionsCap: r.impressions_cap,
    status: effectiveStatus(r.status, r.ends_at),
    rejectionReason: r.rejection_reason,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    impressions: r.impressions,
    clicks: r.clicks,
    enquiries: r.enquiries,
    amountPaid: r.amount_paid,
    needsAttention: r.needs_attention,
    createdAt: r.created_at,
  };
}

/** Null when the database doesn't have ads yet. */
export async function getAdPlacements(): Promise<AdPlacement[] | null> {
  const { data, error } = await untyped(await createClient()).from("ad_placements").select("key, name, description, slot_rule, is_active").order("key");
  if (error) {
    if (ADS_NOT_YET.has(error.code)) return null;
    throw new DataLoadError("ad placements", error);
  }
  return (data as PlacementRow[]).map((r) => ({ key: r.key, name: r.name, description: r.description, slotRule: r.slot_rule, isActive: r.is_active }));
}

/** Packages the caller may see: active ones, or every one for the OCHWORLD team. */
export async function getAdPackages(): Promise<AdPackage[]> {
  const { data, error } = await untyped(await createClient())
    .from("ad_packages")
    .select("id, placement, name, description, days, price_naira, impressions_cap, organization_types, is_active")
    .order("placement")
    .order("price_naira");
  if (error) throw new DataLoadError("ad packages", error);
  return (data as PackageRow[]).map((r) => ({
    id: r.id,
    placement: r.placement,
    name: r.name,
    description: r.description,
    days: r.days,
    priceNaira: r.price_naira,
    impressionsCap: r.impressions_cap,
    organizationTypes: r.organization_types,
    isActive: r.is_active,
  }));
}

export async function getOrganizationCampaigns(organizationId: string): Promise<AdCampaign[]> {
  const { data, error } = await untyped(await createClient())
    .from("ad_campaigns")
    .select(CAMPAIGN_COLUMNS)
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new DataLoadError("ad campaigns", error);
  return (data as unknown as CampaignRow[]).map(toCampaign);
}

/** For the OCHWORLD team: everything waiting, live, paused or needing attention, plus recent history. */
export async function getCampaignsForReview(): Promise<AdCampaign[]> {
  const { data, error } = await untyped(await createClient())
    .from("ad_campaigns")
    .select(`${CAMPAIGN_COLUMNS}, organization:organizations(name)`)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new DataLoadError("ad campaigns", error);
  return (data as unknown as CampaignRow[]).map(toCampaign);
}

/** Published listings an organization could promote. */
export async function getPromotableListings(organizationId: string): Promise<{ id: string; title: string }[]> {
  const supabase = await createClient();
  const mine = await getMyListingIds(organizationId);
  let query = supabase.from("properties").select("id, title").eq("organization_id", organizationId).eq("status", "published");
  if (mine) query = query.in("id", mine);
  const { data, error } = await query.order("title").limit(200);
  if (error) throw new DataLoadError("promotable listings", error);
  return data ?? [];
}

export async function isOrganizationVerified(organizationId: string): Promise<boolean> {
  const { data, error } = await untyped(await createClient()).rpc("organization_is_verified", { org: organizationId });
  if (error) {
    console.error("organization_is_verified failed", error);
    return false;
  }
  return data === true;
}
