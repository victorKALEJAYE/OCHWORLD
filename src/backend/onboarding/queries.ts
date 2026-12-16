import { DataLoadError } from "@/backend/db/errors";
import { untyped } from "@/backend/db/untyped";
import { createClient } from "@/backend/db/server";
import type {
  OnboardingSettings,
  OrgOnboarding,
  ReviewItem,
  VerificationDocument,
  VerificationStatus,
} from "@/shared/onboarding/types";

/**
 * Server-only reads for onboarding and verification (migration 15). RLS and
 * the SECURITY DEFINER functions decide who sees what: owners and admins
 * their own organization, the OCHWORLD team everything.
 */

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

function toOnboarding(r: Row): OrgOnboarding {
  const verifiedUntil = str(r.verified_until);
  return {
    organizationId: r.organization_id as string,
    name: r.name as string,
    type: r.type as OrgOnboarding["type"],
    role: r.role as OrgOnboarding["role"],
    phone: str(r.phone),
    email: str(r.email),
    address: str(r.address),
    about: str(r.about),
    cacNumber: str(r.cac_number),
    landlordRelationship: str(r.landlord_relationship) as OrgOnboarding["landlordRelationship"],
    profileCompletedAt: str(r.profile_completed_at),
    verificationStatus: r.verification_status as VerificationStatus,
    verifiedUntil,
    expired: Boolean(verifiedUntil && new Date(verifiedUntil).getTime() < Date.now()),
    rejectionReason: str(r.rejection_reason),
    publishLimitExempt: Boolean(r.publish_limit_exempt),
    publishedCount: Number(r.published_count ?? 0),
  };
}

/** Onboarding state of every organization the signed-in user belongs to. */
export async function getMyOnboarding(): Promise<OrgOnboarding[]> {
  const db = untyped(await createClient());
  const { data, error } = await db.rpc("my_onboarding");
  if (error) throw new DataLoadError("onboarding", error);
  return ((data ?? []) as Row[]).map(toOnboarding);
}

export async function getOnboardingSettings(): Promise<OnboardingSettings> {
  const db = untyped(await createClient());
  const { data, error } = await db
    .from("onboarding_settings")
    .select("unverified_listing_limit, verification_valid_months")
    .maybeSingle();
  if (error) throw new DataLoadError("onboarding settings", error);
  return {
    unverifiedListingLimit: Number(data?.unverified_listing_limit ?? 3),
    verificationValidMonths: Number(data?.verification_valid_months ?? 24),
  };
}

function toDocument(r: Row): VerificationDocument {
  return {
    id: r.id as string,
    kind: r.kind as VerificationDocument["kind"],
    fileName: r.file_name as string,
    mimeType: r.mime_type as string,
    sizeBytes: Number(r.size_bytes),
    storagePath: r.storage_path as string,
    sent: Boolean(r.request_id),
    createdAt: r.created_at as string,
  };
}

/** Documents not yet sent for review (the ones the account is preparing). */
export async function getDraftDocuments(organizationId: string): Promise<VerificationDocument[]> {
  const db = untyped(await createClient());
  const { data, error } = await db
    .from("verification_documents")
    .select("*")
    .eq("organization_id", organizationId)
    .is("request_id", null)
    .order("created_at");
  if (error) throw new DataLoadError("verification documents", error);
  return ((data ?? []) as Row[]).map(toDocument);
}

/** Documents sent with one request (reviewers). */
export async function getRequestDocuments(requestId: string): Promise<VerificationDocument[]> {
  const db = untyped(await createClient());
  const { data, error } = await db.from("verification_documents").select("*").eq("request_id", requestId).order("kind");
  if (error) throw new DataLoadError("verification documents", error);
  return ((data ?? []) as Row[]).map(toDocument);
}

/** Short-lived links to private files (5 minutes). Readers must pass RLS on the bucket. */
export async function signedDocumentUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from("verification-documents").createSignedUrls(paths, 300);
  if (error) {
    console.error("signedDocumentUrls failed", error);
    return {};
  }
  const urls: Record<string, string> = {};
  for (const d of data ?? []) if (d.path && d.signedUrl) urls[d.path] = d.signedUrl;
  return urls;
}

/** The OCHWORLD review queue (platform admins only; the function refuses everyone else). */
export async function getReviewQueue(status: VerificationStatus = "submitted"): Promise<ReviewItem[]> {
  const db = untyped(await createClient());
  const { data, error } = await db.rpc("verification_queue", { p_status: status });
  if (error) throw new DataLoadError("verification queue", error);
  return ((data ?? []) as Row[]).map((r) => ({
    requestId: r.request_id as string,
    organizationId: r.organization_id as string,
    name: r.name as string,
    slug: r.slug as string,
    type: r.type as ReviewItem["type"],
    phone: str(r.phone),
    email: str(r.email),
    address: str(r.address),
    about: str(r.about),
    cacNumber: str(r.cac_number),
    landlordRelationship: str(r.landlord_relationship) as ReviewItem["landlordRelationship"],
    status: r.status as VerificationStatus,
    submittedAt: r.submitted_at as string,
    submittedByName: str(r.submitted_by_name),
    submittedByEmail: str(r.submitted_by_email),
    reviewedAt: str(r.reviewed_at),
    rejectionReason: str(r.rejection_reason),
    publishLimitExempt: Boolean(r.publish_limit_exempt),
    publishedCount: Number(r.published_count ?? 0),
  }));
}
