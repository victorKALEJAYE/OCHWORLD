import { cache } from "react";
import { cookies } from "next/headers";
import { diversify, fillSections } from "@/algorithms/discovery";
import { areaRelevance, type TimeOfDay } from "@/algorithms/location";
import { decodeProfile, emptyProfile, mergeTastes, tasteMatch, type Profile } from "@/algorithms/preferences";
import { rankCandidates, type Candidate, type RankingContext } from "@/algorithms/ranking";
import { getPropertyCardsByIds } from "@/backend/properties/queries";
import type { PropertyCardData } from "@/shared/properties/types";
import { AREA_COOKIE, PROFILE_COOKIE, SEEN_COOKIE, areaChoiceSchema } from "@/shared/validation/discovery";
import { getAccountTaste, getAreas, getCandidates, getDiscoverySettings, getTravelTimes, type AreaInfo } from "./queries";
import { sponsoredCards, withSponsored } from "@/backend/ads/service";

/** The visitor's chosen area, if the cookie names a real one. */
export const getChosenArea = cache(async (): Promise<AreaInfo | null> => {
  const value = (await cookies()).get(AREA_COOKIE)?.value ?? "";
  if (!value || !areaChoiceSchema.safeParse(value).success) return null;
  const areas = await getAreas().catch(() => []);
  return areas.find((a) => a.slug === value) ?? null;
});

/** Abuja rush hours (WAT): 7–10 and 16–19 on weekdays. */
export function timeOfDay(now: Date): TimeOfDay {
  const lagos = new Date(now.getTime() + 60 * 60 * 1000);
  const day = lagos.getUTCDay();
  const hour = lagos.getUTCHours();
  const weekday = day >= 1 && day <= 5;
  return weekday && ((hour >= 7 && hour < 10) || (hour >= 16 && hour < 19)) ? "peak" : "off_peak";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * What this visitor's browser has learned (cookie hint, read and discarded),
 * merged with the signed-in account's aggregates, plus homepage ids already
 * shown this session.
 */
export const getVisitorSignals = cache(async (): Promise<{ profile: Profile; seen: Set<string> }> => {
  const store = await cookies();
  const raw = store.get(PROFILE_COOKIE)?.value;
  const browser = decodeProfile(raw ? safeDecode(raw) : null) ?? emptyProfile();
  const account = await getAccountTaste().catch(() => null);
  const seen = new Set((store.get(SEEN_COOKIE)?.value ?? "").split(".").filter((id) => UUID.test(id)).slice(0, 24));
  return { profile: account ? { ...browser, affinity: mergeTastes(browser.affinity, account) } : browser, seen };
});

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/** Preference and affinity scores for each candidate, when the profile has enough to go on. */
export function personalScores(candidates: Candidate[], profile: Profile): Pick<RankingContext, "preference" | "affinity"> {
  const facts = (c: Candidate) => ({ district: c.district, propertyType: c.propertyType, listingType: c.listingType, price: c.price });
  const scores = (taste: Profile["intent"]) => {
    const out = new Map<string, number>();
    for (const c of candidates) {
      const m = tasteMatch(facts(c), taste);
      if (m !== null) out.set(c.id, m);
    }
    return out.size ? out : undefined;
  };
  return { preference: scores(profile.intent), affinity: scores(profile.affinity) };
}

export type HomeDiscovery = {
  featured: PropertyCardData[];
  forRent: PropertyCardData[];
  area: AreaInfo | null;
};

const isRentHome = (c: Candidate) => c.listingType === "rent" && c.category === "residential";

/**
 * Homepage listing rows, ranked (proposal §5): one candidate query, one
 * ranking, one diversity pass, then the rows fill in order without repeats.
 * Featured listings lead the first row, as before. Returns null when the
 * database doesn't have discovery yet (migration 18), so callers keep the old
 * newest-first rows.
 */
export const getHomeDiscovery = cache(async (): Promise<HomeDiscovery | null> => {
  const [candidates, settings, area, visitor] = await Promise.all([
    getCandidates(),
    getDiscoverySettings(),
    getChosenArea(),
    getVisitorSignals(),
  ]);
  if (!candidates) return null;

  const now = new Date();
  let relevance: Map<string, number> | undefined;
  if (area) {
    const [areas, travel] = await Promise.all([getAreas(), getTravelTimes()]);
    relevance = new Map(areaRelevance(area.slug, areas, travel, { at: timeOfDay(now) }).map((r) => [r.slug, r.relevance]));
  }

  const ranked = rankCandidates(
    candidates,
    { now, areaRelevance: relevance, originName: area?.name, seen: visitor.seen, ...personalScores(candidates, visitor.profile) },
    settings.ranking
  );
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const ordered = diversify(
    ranked.map((r) => byId.get(r.id)!),
    settings.diversity
  );
  const sections = fillSections([
    { key: "featured", items: [...ordered.filter((c) => c.isFeatured), ...ordered.filter((c) => !c.isFeatured)], size: 4 },
    { key: "forRent", items: ordered.filter(isRentHome), size: 4 },
  ]);

  const [cards, sponsored] = await Promise.all([
    getPropertyCardsByIds([...sections.featured, ...sections.forRent].map((c) => c.id)),
    // One "Sponsored" card in the featured row (ADR-0003), chosen after organic ranking.
    sponsoredCards({
      placement: "home_featured",
      pageIds: sections.featured.map((c) => c.id),
      scores: new Map(ranked.map((r) => [r.id, r.score])),
      now,
    }).catch((error) => {
      console.error("sponsored homepage slot failed", error);
      return [];
    }),
  ]);
  const pick = (list: Candidate[]) => list.map((c) => cards.get(c.id)).filter((c): c is PropertyCardData => !!c);
  // The row keeps its four cards: a sponsored card takes the 3rd place and the rest move along.
  return { featured: withSponsored(pick(sections.featured), sponsored).slice(0, 4), forRent: pick(sections.forRent), area };
});
