/**
 * Assistant suggestions for one inspection (proposal §8.4). Explains and
 * orders; the database decides whether an assistant is really free and makes
 * the assignment (ADR-0004). Pure: data in, ranking out.
 */
import { ASSIGNMENT_DEFAULTS, type AssignmentRules } from "./config";

export { ASSIGNMENT_DEFAULTS, type AssignmentRules } from "./config";

export type AssistantOption = {
  assistantId: string;
  name: string;
  isCurrent: boolean;
  isFree: boolean;
  /** 2 covers the area, 1 no fixed areas, 0 covers other areas. */
  areaFit: 0 | 1 | 2;
  /** Where they would drive from: their previous job that day, else their base. */
  fromDistrict?: string;
  travelMinutes: number;
  /** Waiting between the previous job and this one, after driving; none if no earlier job. */
  idleMinutes?: number;
  jobsThatDay: number;
};

export type RankedAssistant = AssistantOption & { cost: number; recommended: boolean; reasons: string[] };

/**
 * Free assistants first, cheapest first; the cheapest free one is
 * recommended. Busy ones come last with the reason, so the team can see why.
 */
export function rankAssistants(options: AssistantOption[], rules: AssignmentRules = ASSIGNMENT_DEFAULTS): RankedAssistant[] {
  const free = options.filter((o) => o.isFree);
  const average = free.length ? free.reduce((n, o) => n + o.jobsThatDay, 0) / free.length : 0;

  const ranked = options.map((o) => {
    const reasons: string[] = [];
    if (o.areaFit === 2) reasons.push("Covers this area");
    else if (o.areaFit === 1) reasons.push("No fixed areas");
    else reasons.push("Covers other areas");
    reasons.push(`${o.travelMinutes} min drive${o.fromDistrict ? ` from ${o.fromDistrict}` : ""}`);
    if (o.idleMinutes !== undefined && o.idleMinutes > 0) reasons.push(`${o.idleMinutes} min wait before`);
    reasons.push(o.jobsThatDay === 0 ? "No other jobs that day" : `${o.jobsThatDay} other job${o.jobsThatDay === 1 ? "" : "s"} that day`);
    if (o.isCurrent) reasons.unshift("Assigned now");
    if (!o.isFree) reasons.unshift("Busy or off at this time");

    const cost =
      o.travelMinutes * rules.travelWeight +
      (o.idleMinutes ?? 0) * rules.idleWeight +
      (o.jobsThatDay - average) * rules.fairnessWeight +
      (o.areaFit === 2 ? 0 : o.areaFit === 1 ? rules.noAreaCost : rules.otherAreaCost);
    return { ...o, cost: Math.round(cost * 10) / 10, recommended: false, reasons };
  });

  ranked.sort((a, b) => Number(b.isFree) - Number(a.isFree) || a.cost - b.cost || a.name.localeCompare(b.name));
  if (ranked[0]?.isFree) ranked[0].recommended = true;
  return ranked;
}
