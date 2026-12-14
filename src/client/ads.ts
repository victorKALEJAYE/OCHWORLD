/**
 * Counting sponsored views and clicks in the browser (proposal §7.4).
 *
 * - The visitor id is random and new each day (localStorage, mirrored to a
 *   session cookie so the server can keep the day's picks stable). It isn't
 *   linked to an account or to other days.
 * - Sponsored clicks are remembered here for 7 days, so an enquiry about that
 *   listing can be credited to the ad. Nothing else is kept.
 * Every function fails quietly: private browsing must not break the site.
 */
import { AD_VISITOR_COOKIE, type AdEvent } from "@/shared/ads";

const VISITOR_KEY = "ow_adv";
const CLICKS_KEY = "ow_ad_clicks";
const WEEK = 7 * 24 * 60 * 60 * 1000;

function today() {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10); // Lagos day
}

function randomId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Today's random visitor id. */
export function adVisitorId(): string | null {
  try {
    const stored = JSON.parse(localStorage.getItem(VISITOR_KEY) ?? "null") as { day: string; id: string } | null;
    const id = stored?.day === today() ? stored.id : randomId();
    if (stored?.id !== id) localStorage.setItem(VISITOR_KEY, JSON.stringify({ day: today(), id }));
    document.cookie = `${AD_VISITOR_COOKIE}=${id}; path=/; SameSite=Lax`;
    return id;
  } catch {
    return null;
  }
}

type Clicks = Record<string, { c: string; t: number }>;

function readClicks(): Clicks {
  try {
    const all = JSON.parse(localStorage.getItem(CLICKS_KEY) ?? "{}") as Clicks;
    const fresh: Clicks = {};
    for (const [propertyId, v] of Object.entries(all)) if (Date.now() - v.t < WEEK) fresh[propertyId] = v;
    return fresh;
  } catch {
    return {};
  }
}

export function noteSponsoredClick(campaignId: string, propertyId: string) {
  try {
    localStorage.setItem(CLICKS_KEY, JSON.stringify({ ...readClicks(), [propertyId]: { c: campaignId, t: Date.now() } }));
  } catch {
    /* ignore */
  }
}

/** The campaign whose sponsored card led here within 7 days, if any. */
export function sponsoredCampaignFor(propertyId: string): string | null {
  return readClicks()[propertyId]?.c ?? null;
}

export type SendAdEvents = (input: { visitor: string; events: AdEvent[] }) => Promise<unknown>;

/** Sends an enquiry event when this listing was reached through a sponsored card. */
export function reportSponsoredEnquiry(propertyId: string, send: SendAdEvents) {
  const campaign = sponsoredCampaignFor(propertyId);
  const visitor = adVisitorId();
  if (campaign && visitor) void send({ visitor, events: [{ c: campaign, k: "enquiry" }] }).catch(() => undefined);
}
