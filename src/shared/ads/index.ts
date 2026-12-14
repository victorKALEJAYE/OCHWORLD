/**
 * Sponsored listings: shared types, labels and validation (migration 21,
 * proposal §7, ADR-0003). The database decides; these give friendly feedback.
 */
import { z } from "zod";

export type AdPlacementKey = "search_results" | "home_featured";
export type AdCampaignStatus = "pending_review" | "approved" | "rejected" | "active" | "paused" | "ended" | "cancelled";
export type OrganizationType = "agency" | "landlord" | "developer";

export type AdPlacement = { key: AdPlacementKey; name: string; description: string; slotRule: string; isActive: boolean };

export type AdPackage = {
  id: string;
  placement: AdPlacementKey;
  name: string;
  description: string | null;
  days: number;
  priceNaira: number;
  impressionsCap: number | null;
  organizationTypes: OrganizationType[];
  isActive: boolean;
};

export type AdCampaign = {
  id: string;
  reference: string;
  organizationId: string;
  organizationName?: string;
  property: { id: string; title: string; slug: string } | null;
  packageName: string;
  placement: AdPlacementKey;
  days: number;
  priceNaira: number;
  impressionsCap: number | null;
  /** Stored status, with "ended" filled in once an active or paused campaign is past its end. */
  status: AdCampaignStatus;
  rejectionReason: string | null;
  startsAt: string | null;
  endsAt: string | null;
  impressions: number;
  clicks: number;
  enquiries: number;
  amountPaid: number | null;
  needsAttention: string | null;
  createdAt: string;
};

export const CAMPAIGN_STATUS_LABELS: Record<AdCampaignStatus, string> = {
  pending_review: "Waiting for review",
  approved: "Approved: ready to pay",
  rejected: "Not approved",
  active: "Live",
  paused: "Paused by OCHWORLD",
  ended: "Ended",
  cancelled: "Cancelled",
};

/** The status to show: a live or paused campaign past its end date has ended. */
export function effectiveStatus(status: AdCampaignStatus, endsAt: string | null, now: Date = new Date()): AdCampaignStatus {
  if ((status === "active" || status === "paused") && endsAt && new Date(endsAt) <= now) return "ended";
  return status;
}

/** Click-through rate as a percentage with one decimal, or null before any views. */
export function clickRate(impressions: number, clicks: number): number | null {
  return impressions > 0 ? Math.round((clicks / impressions) * 1000) / 10 : null;
}

const uuid = z.string().uuid();

export const adPackageSchema = z.object({
  id: uuid.optional(),
  placement: z.enum(["search_results", "home_featured"]),
  name: z.string().trim().min(3, "At least 3 characters.").max(80),
  description: z.string().trim().max(300).optional().transform((v) => v || null),
  days: z.coerce.number().int().min(1, "At least 1 day.").max(365, "At most 365 days."),
  priceNaira: z.coerce.number().int().min(1000, "At least ₦1,000.").max(100_000_000),
  impressionsCap: z
    .union([z.literal(""), z.coerce.number().int().min(100, "At least 100 views, or leave empty.")])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
  organizationTypes: z.array(z.enum(["agency", "landlord", "developer"])).min(1, "Choose at least one account type."),
  isActive: z.boolean(),
});
export type AdPackageInput = z.infer<typeof adPackageSchema>;

export const campaignRequestSchema = z.object({ propertyId: uuid, packageId: uuid });

/** A random id the browser makes each day for counting views and clicks; not linked to a person. */
export const AD_VISITOR_RE = /^[A-Za-z0-9_-]{16,64}$/;
export const AD_VISITOR_COOKIE = "ow_adv";

export const adEventsSchema = z.object({
  visitor: z.string().regex(AD_VISITOR_RE),
  events: z
    .array(z.object({ c: uuid, k: z.enum(["impression", "click", "enquiry"]) }))
    .min(1)
    .max(20),
});
export type AdEvent = z.infer<typeof adEventsSchema>["events"][number];
