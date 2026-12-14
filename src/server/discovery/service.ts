import { cache } from "react";
import { cookies } from "next/headers";
import { diversify, fillSections } from "@/algorithms/discovery";
import { areaRelevance, type TimeOfDay } from "@/algorithms/location";
import { rankCandidates, type Candidate } from "@/algorithms/ranking";
import { getPropertyCardsByIds } from "@/server/properties/queries";
import type { PropertyCardData } from "@/shared/properties/types";
import { AREA_COOKIE, areaChoiceSchema } from "@/shared/validation/discovery";
import { getAreas, getCandidates, getDiscoverySettings, getTravelTimes, type AreaInfo } from "./queries";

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
  const [candidates, settings, area] = await Promise.all([getCandidates(), getDiscoverySettings(), getChosenArea()]);
  if (!candidates) return null;

  const now = new Date();
  let relevance: Map<string, number> | undefined;
  if (area) {
    const [areas, travel] = await Promise.all([getAreas(), getTravelTimes()]);
    relevance = new Map(areaRelevance(area.slug, areas, travel, { at: timeOfDay(now) }).map((r) => [r.slug, r.relevance]));
  }

  const ranked = rankCandidates(candidates, { now, areaRelevance: relevance, originName: area?.name }, settings.ranking);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const ordered = diversify(
    ranked.map((r) => byId.get(r.id)!),
    settings.diversity
  );
  const sections = fillSections([
    { key: "featured", items: [...ordered.filter((c) => c.isFeatured), ...ordered.filter((c) => !c.isFeatured)], size: 4 },
    { key: "forRent", items: ordered.filter(isRentHome), size: 4 },
  ]);

  const cards = await getPropertyCardsByIds([...sections.featured, ...sections.forRent].map((c) => c.id));
  const pick = (list: Candidate[]) => list.map((c) => cards.get(c.id)).filter((c): c is PropertyCardData => !!c);
  return { featured: pick(sections.featured), forRent: pick(sections.forRent), area };
});
