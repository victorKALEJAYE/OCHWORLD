/** Sign-in services besides email, in the order their buttons appear. */
export const SOCIAL_PROVIDERS = ["google", "apple"] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

/** The services switched on, from Supabase's public auth settings. Anything unexpected counts as off. */
export function enabledProviders(settings: unknown): SocialProvider[] {
  const external = (settings as { external?: Record<string, unknown> } | null)?.external;
  return SOCIAL_PROVIDERS.filter((p) => external?.[p] === true);
}
