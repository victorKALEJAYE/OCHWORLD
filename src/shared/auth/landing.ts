import { safeNextPath } from "@/shared/validation/auth";

/** Decides where a signed-in person goes; it never redirects to itself or back to a sign-in page. */
export const CONTINUE_PATH = "/auth/continue";

const AUTH_PAGES = ["/sign-in", "/sign-up", "/forgot-password"];

/** The page someone asked for before signing in, or undefined when there is none worth returning to. */
export function requestedPath(next: string | null | undefined): string | undefined {
  const path = safeNextPath(next, "");
  if (!path) return undefined;
  const { pathname } = new URL(path, "http://site.invalid");
  // Going back to a sign-in page (or a sign-in step) would start a loop.
  if (AUTH_PAGES.includes(pathname.replace(/\/+$/, "")) || pathname.startsWith("/auth/")) return undefined;
  return path;
}

/** `path`, with the page to return to when there is one. */
export function withNext(path: string, next: string | null | undefined): string {
  const wanted = requestedPath(next);
  if (!wanted) return path;
  return `${path}${path.includes("?") ? "&" : "?"}next=${encodeURIComponent(wanted)}`;
}

export type LandingAccount = {
  onboarded: boolean;
  /** OCHWORLD team (super admin). */
  isPlatformAdmin: boolean;
  /** Works in an organization: landlord, property manager, developer or their agent. */
  isMember: boolean;
  /** An OCHWORLD property assistant. */
  isAssistant: boolean;
};

/**
 * Where each kind of account lands after signing in (owner, 28 Dec 2026):
 * the page they were on their way to first, then by account type.
 */
export function landingPath(account: LandingAccount, next?: string | null): string {
  const wanted = requestedPath(next);
  if (wanted) return wanted;
  if (account.isPlatformAdmin) return "/dashboard";
  if (account.isMember) return "/dashboard";
  if (account.isAssistant) return "/dashboard/assignments";
  // Brand-new accounts choose how they'll use OCHWORLD once, then come back here.
  if (!account.onboarded) return "/onboarding";
  return "/";
}
