/**
 * Default ranking settings (proposal §5.2). The live values come from the
 * ranking_settings table; these are the fallback and the test baseline.
 * They are starting points chosen by reasoning, to be tuned with real data.
 */
export const RANKING_DEFAULTS = {
  version: 0,
  weights: {
    location: 0.25,
    preference: 0.2,
    quality: 0.2,
    freshness: 0.1,
    engagement: 0.1,
    affinity: 0.15,
  },
  /** Applied after the weighted sum, so trust can't be bought back with other points. */
  trust: { verified: 1, legacy: 0.9, unverified: 0.8 },
  freshnessDays: 30,
  /** Homepage seen-penalty: listings already shown this session are multiplied by this. */
  seenMultiplier: 0.7,
  /** Engagement: Bayesian prior of 3 enquiries per 100 views; a 15 % rate scores 1. */
  engagement: { priorEnquiries: 3, priorViews: 100, fullRate: 0.15, saveWeight: 0.5, minQuality: 0.5, belowQualityScore: 0.2 },
  /** Listing quality: what a complete listing looks like. */
  quality: { fullPhotos: 5, fullDescription: 400, fullFeatures: 4 },
} as const;

export type Weights = { [K in keyof typeof RANKING_DEFAULTS.weights]: number };
export type Trust = keyof typeof RANKING_DEFAULTS.trust;

export type RankingSettings = {
  version: number;
  weights: Weights;
  trust: Record<Trust, number>;
  freshnessDays: number;
  seenMultiplier: number;
};
