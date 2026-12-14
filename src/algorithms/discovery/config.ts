/** Default diversity rules (proposal §5.3). Live values come from ranking_settings. */
export const DISCOVERY_DEFAULTS = {
  /** At most this many listings from one organization in any window of `window` results. */
  maxPerOrganization: 2,
  /** At most this many from one area in the first `window` results (unless the visitor chose that area). */
  maxPerDistrict: 4,
  window: 10,
} as const;

export type DiversityRules = { maxPerOrganization: number; maxPerDistrict: number; window: number };
