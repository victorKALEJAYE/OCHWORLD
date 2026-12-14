/** Default limits for the transport work list (proposal §8.2, Phase 7). */
export const TRANSPORT_DEFAULTS = {
  /** A trip still not arranged this close to pickup is urgent. */
  urgentWithinHours: 24,
  /** Pickup is this long before the inspection starts (matches inspection_settings.transport_lead_minutes). */
  leadMinutes: 45,
} as const;
