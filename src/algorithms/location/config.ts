/** Default settings for the location module. Callers may override any of them. */
export const LOCATION_DEFAULTS = {
  /** Minutes at which relevance falls to about 0.37 (e^-1). */
  tauMinutes: 25,
  /** Far areas never drop below this, so they still appear ("influence, not dictate"). */
  floor: 0.15,
  /** Used when two areas have no stored travel time: straight-line km × roadFactor ÷ speed. */
  roadFactor: 1.4,
  averageSpeedKmh: 30,
  /** A point further than this from every area centre is treated as outside Abuja. */
  maxSnapKm: 20,
} as const;

export type LocationConfig = { -readonly [K in keyof typeof LOCATION_DEFAULTS]: number };
