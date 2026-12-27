import { enabledProviders, type SocialProvider } from "@/shared/auth/providers";

/**
 * Which of Google and Apple are switched on in Supabase (Authentication →
 * Providers), so the pages never show a button that can't work. A change there
 * shows within about a minute, with no new release. If Supabase can't be asked,
 * only email sign-in is offered.
 */
export async function getSocialProviders(): Promise<SocialProvider[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, next: { revalidate: 60 }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`auth settings: ${res.status}`);
    return enabledProviders(await res.json());
  } catch (error) {
    console.error("getSocialProviders failed", error);
    return [];
  }
}
