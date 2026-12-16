/**
 * The visitor's learned taste, kept in this browser (proposal §5.5).
 *
 * - The profile lives in localStorage and is mirrored to a small cookie so the
 *   server can use it when ranking the next page. The server reads it on each
 *   request and never stores it.
 * - Listings already shown on the homepage this session go in a session cookie
 *   (seen-penalty), capped at 24 ids.
 * - The last search's result ids stay in sessionStorage, so a later click,
 *   save or enquiry can be reported as a search outcome (filters only).
 * Every function fails quietly: private browsing must not break the site.
 */
import {
  decodeProfile,
  emptyProfile,
  encodeProfile,
  learnFromListing,
  learnFromSearch,
  type Action,
  type ListingFacts,
  type Profile,
  type SearchFacts,
} from "@/algorithms/preferences";
import { PROFILE_COOKIE, SEEN_COOKIE, type SearchOutcome } from "@/shared/validation/discovery";

const PROFILE_KEY = "ow_profile";
const SEEN_KEY = "ow_seen";
const SEARCH_KEY = "ow_last_search";
const REPORTED_KEY = "ow_reported";
const MAX_SEEN = 24;
const HALF_YEAR = 60 * 60 * 24 * 180;

/** Facts about listings opened in this tab, so a save or enquiry can teach too. */
const listingFacts = new Map<string, ListingFacts>();

function setCookie(name: string, value: string, maxAge?: number) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  const age = maxAge === undefined ? "" : `; Max-Age=${maxAge}`;
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax${age}${secure}`;
}

function quietly<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function readProfile(): Profile {
  return quietly(() => decodeProfile(localStorage.getItem(PROFILE_KEY)) ?? emptyProfile(), emptyProfile());
}

function saveProfile(profile: Profile) {
  quietly(() => {
    const text = encodeProfile(profile);
    localStorage.setItem(PROFILE_KEY, text);
    setCookie(PROFILE_COOKIE, text, HALF_YEAR);
  }, undefined);
}

/** A listing page was opened. */
export function noteView(id: string, facts: ListingFacts) {
  listingFacts.set(id, facts);
  saveProfile(learnFromListing(readProfile(), facts, "view"));
}

/** A save or enquiry on a listing whose facts this tab knows. */
export function noteAction(id: string, action: Exclude<Action, "view">) {
  const facts = listingFacts.get(id);
  if (facts) saveProfile(learnFromListing(readProfile(), facts, action));
}

/** The last results page: its ids in order and the position of the first one. */
type LastSearch = { filters: SearchOutcome["filters"]; sort: SearchOutcome["sort"]; ids: string[]; offset: number; rankingVersion: number | null };

/** A search results page was shown: learn from its filters and remember its results. */
export function noteSearch(search: SearchFacts, last: LastSearch) {
  saveProfile(learnFromSearch(readProfile(), search));
  quietly(() => sessionStorage.setItem(SEARCH_KEY, JSON.stringify({ ...last, ids: last.ids.slice(0, 100) })), undefined);
}

/**
 * If this listing came from the last search, the outcome to report: once per
 * listing and action in this session. Null otherwise.
 */
export function searchOutcomeFor(id: string, action: SearchOutcome["action"]): SearchOutcome | null {
  return quietly(() => {
    const last = JSON.parse(sessionStorage.getItem(SEARCH_KEY) ?? "null") as LastSearch | null;
    const index = last?.ids.indexOf(id) ?? -1;
    if (!last || index < 0) return null;
    const reported = new Set<string>(JSON.parse(sessionStorage.getItem(REPORTED_KEY) ?? "[]"));
    const key = `${action}:${id}`;
    if (reported.has(key)) return null;
    reported.add(key);
    sessionStorage.setItem(REPORTED_KEY, JSON.stringify([...reported].slice(-200)));
    return { action, position: Math.min(500, last.offset + index + 1), sort: last.sort, filters: last.filters, propertyId: id, rankingVersion: last.rankingVersion };
  }, null);
}

/** Homepage listings shown this session (for the seen-penalty). */
export function noteShown(ids: string[]) {
  quietly(() => {
    const seen: string[] = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? "[]");
    const next = [...ids, ...seen.filter((id) => !ids.includes(id))].slice(0, MAX_SEEN);
    sessionStorage.setItem(SEEN_KEY, JSON.stringify(next));
    setCookie(SEEN_COOKIE, next.join("."));
  }, undefined);
}

/** "Reset my recommendations": forget everything this browser learned. */
export function resetBrowserProfile() {
  quietly(() => {
    for (const key of [PROFILE_KEY]) localStorage.removeItem(key);
    for (const key of [SEEN_KEY, SEARCH_KEY, REPORTED_KEY]) sessionStorage.removeItem(key);
    setCookie(PROFILE_COOKIE, "", 0);
    setCookie(SEEN_COOKIE, "", 0);
    listingFacts.clear();
  }, undefined);
}

/** Whether this browser has learned anything yet (to show the reset button). */
export function hasBrowserProfile(): boolean {
  return quietly(() => !!localStorage.getItem(PROFILE_KEY), false);
}
