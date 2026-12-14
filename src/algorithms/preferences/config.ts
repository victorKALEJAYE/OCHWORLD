/** Defaults for preference learning (proposal §5.2, §5.5). Starting points, to be tuned. */
export const PREFERENCE_DEFAULTS = {
  /** How much each action teaches. Deliberate actions count more than browsing. */
  actionWeight: { view: 0.2, save: 1, enquiry: 1.5, search: 0.5 },
  /** Older signals fade: existing weights are multiplied by this on each new one. */
  decay: 0.92,
  /** Below this total weight a taste is too thin to use. */
  minWeight: 0.5,
  /** Keep only the strongest few areas and types (keeps the cookie small). */
  maxDistricts: 8,
  maxTypes: 6,
  /** Price match: a home at 2× or ½ the usual price scores about 0.6. */
  priceSigma: Math.LN2,
  /** How a match is made up. */
  mix: { price: 0.35, type: 0.25, district: 0.25, listing: 0.15 },
} as const;

export type PreferenceConfig = typeof PREFERENCE_DEFAULTS;
