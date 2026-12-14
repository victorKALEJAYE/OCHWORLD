/** Default rules for sponsored slots (proposal §7, ADR-0003). */
export const SPONSORED_DEFAULTS = {
  /** Search results: a slot before the 3rd organic card, then every 6 (3, 9, 15…). Never the first. */
  search: { first: 3, every: 6 },
  /** Homepage featured row: the 3rd card. */
  home: { positions: [3] as readonly number[] },
  /** A sponsored listing's organic score must be at least this share of the page's median score. */
  relevanceFloor: 0.6,
  /** Pacing weight bounds: behind schedule up to ×2, ahead down to ×0.5. */
  pacing: { min: 0.5, max: 2, smoothing: 0.05 },
} as const;

export type SlotRule = { first: number; every: number } | { positions: readonly number[] };
