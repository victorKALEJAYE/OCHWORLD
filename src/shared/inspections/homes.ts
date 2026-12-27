import type { ExtraHomesPricing, InspectionSettings } from "./types";

/**
 * Several homes in one trip (migration 40). The super admin decides whether it
 * is offered and what each extra home costs; the database applies the same
 * rule when the time is held. These sums only show it.
 */

/** What the homes after the first add to the inspection fee. */
export function extraHomesFee(rule: Pick<InspectionSettings, "extraHomesPricing" | "extraHomePrice">, inspectionPrice: number, extra: number): number {
  if (rule.extraHomesPricing === "full_fee") return inspectionPrice * extra;
  if (rule.extraHomesPricing === "extra_fee") return rule.extraHomePrice * extra;
  return 0;
}

/** Minutes for the whole trip: each home, and the drive between them. */
export function tripMinutes(perHome: number, between: number, extra: number): number {
  return perHome * (extra + 1) + between * extra;
}

export const EXTRA_HOMES_PRICING_LABELS: Record<ExtraHomesPricing, string> = {
  off: "Off: one home per booking",
  extra_fee: "Set amount for each extra home",
  full_fee: "Full inspection fee for each home",
  one_fee: "One fee for the whole trip",
};

/** "Home A", or "Home A and 2 more homes". */
export function tripTitle(first: string, extra: number): string {
  return extra === 0 ? first : `${first} and ${extra} more ${extra === 1 ? "home" : "homes"}`;
}

/** Start opens an hour before the booked time (the database checks it too). */
export function canStartInspection(startsAt: string, endsAt: string, now = Date.now()): boolean {
  return now >= new Date(startsAt).getTime() - 3_600_000 && now <= new Date(endsAt).getTime() + 12 * 3_600_000;
}
