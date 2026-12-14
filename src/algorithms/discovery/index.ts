/**
 * Discovery (proposal §5.3): turns one ranked list into what a page shows.
 * Spreads results so one agency or one area can't fill a row, and keeps a
 * listing in only one homepage section. Pure and deterministic.
 */
import { DISCOVERY_DEFAULTS, type DiversityRules } from "./config";

export { DISCOVERY_DEFAULTS, type DiversityRules } from "./config";

/** What diversity needs to know about each ranked listing. */
export type Item = { id: string; organizationId: string; district: string };

/**
 * Re-orders a ranked list, best first, so that no window of results breaks
 * the organization and area caps. A listing that would break a cap waits
 * for a later position; if nothing else is left it is placed anyway, so
 * nothing is ever dropped.
 */
export function diversify<T extends Item>(
  ranked: T[],
  options: Partial<DiversityRules> & { districtChosen?: boolean } = {}
): T[] {
  const rules = { ...DISCOVERY_DEFAULTS, ...options };
  const pending = [...ranked];
  const out: T[] = [];

  const fits = (item: T) => {
    const recent = out.slice(-(rules.window - 1));
    if (recent.filter((x) => x.organizationId === item.organizationId).length >= rules.maxPerOrganization) return false;
    if (!options.districtChosen && out.length < rules.window) {
      if (out.filter((x) => x.district === item.district).length >= rules.maxPerDistrict) return false;
    }
    return true;
  };

  while (pending.length) {
    const index = pending.findIndex(fits);
    out.push(pending.splice(index === -1 ? 0 : index, 1)[0]);
  }
  return out;
}

/**
 * Fills page sections in order from their own ranked lists, skipping any
 * listing an earlier section already shows.
 */
export function fillSections<K extends string, T extends { id: string }>(
  sections: { key: K; items: T[]; size: number }[]
): Record<K, T[]> {
  const used = new Set<string>();
  const result = {} as Record<K, T[]>;
  for (const section of sections) {
    const picked: T[] = [];
    for (const item of section.items) {
      if (picked.length >= section.size) break;
      if (used.has(item.id)) continue;
      used.add(item.id);
      picked.push(item);
    }
    result[section.key] = picked;
  }
  return result;
}
