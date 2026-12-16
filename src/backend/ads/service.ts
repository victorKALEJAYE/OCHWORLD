import { cookies } from "next/headers";
import { fillSponsoredSlots, mergeSponsored, SPONSORED_DEFAULTS, type SlotRule } from "@/algorithms/sponsored";
import { getPropertyCardsByIds } from "@/backend/properties/queries";
import { AD_VISITOR_COOKIE, AD_VISITOR_RE, type AdPlacementKey } from "@/shared/ads";
import type { PropertyCardData } from "@/shared/properties/types";
import { getSponsoredCandidates } from "./queries";

const RULES: Record<AdPlacementKey, SlotRule> = {
  search_results: SPONSORED_DEFAULTS.search,
  home_featured: SPONSORED_DEFAULTS.home,
};

/** Lagos calendar day, e.g. "2026-12-14". */
function lagosDay(now: Date) {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Sponsored cards for an organic page that is already ranked (ADR-0003).
 * `scores` holds the organic score of every listing that passes the request's
 * hard filters; ad data never changes them. Returns cards with their merged
 * positions; empty when there are no live campaigns (or no ads in this database).
 */
export async function sponsoredCards(input: {
  placement: AdPlacementKey;
  pageIds: string[];
  scores: ReadonlyMap<string, number>;
  page?: number;
  now?: Date;
}): Promise<{ position: number; card: PropertyCardData }[]> {
  const campaigns = await getSponsoredCandidates(input.placement);
  if (campaigns.length === 0) return [];
  const now = input.now ?? new Date();
  const visitor = (await cookies()).get(AD_VISITOR_COOKIE)?.value;
  const picks = fillSponsoredSlots({
    campaigns,
    pageIds: input.pageIds,
    scores: input.scores,
    rule: RULES[input.placement],
    now,
    seed: [visitor && AD_VISITOR_RE.test(visitor) ? visitor : "guest", lagosDay(now), input.placement, input.page ?? 1].join("|"),
  });
  if (picks.length === 0) return [];
  const cards = await getPropertyCardsByIds(picks.map((p) => p.propertyId));
  return picks.flatMap((p) => {
    const card = cards.get(p.propertyId);
    return card ? [{ position: p.position, card: { ...card, sponsoredCampaignId: p.campaignId, isFeatured: false, dealLabel: undefined } }] : [];
  });
}

/** Organic cards with sponsored ones placed in their slots. */
export function withSponsored(organic: PropertyCardData[], sponsored: { position: number; card: PropertyCardData }[]): PropertyCardData[] {
  return mergeSponsored(organic, sponsored.map((s) => ({ position: s.position, item: s.card }))).map((e) => e.item);
}
