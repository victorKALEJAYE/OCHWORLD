/**
 * Landlord and agency onboarding (Phase 6, migration 15).
 * Stages: Account → Profile → Verification → Team (agencies and developers).
 */

export type OrganizationType = "agency" | "landlord" | "developer";
export type VerificationStatus = "not_started" | "submitted" | "approved" | "rejected";
export type DocumentKind = "id_document" | "ownership_proof" | "cac_certificate";
export type LandlordRelationship = "owner" | "family" | "manager";

/** One organization the signed-in user belongs to, with its onboarding state. */
export type OrgOnboarding = {
  organizationId: string;
  name: string;
  type: OrganizationType;
  role: "owner" | "admin" | "agent";
  phone?: string;
  email?: string;
  address?: string;
  about?: string;
  cacNumber?: string;
  landlordRelationship?: LandlordRelationship;
  profileCompletedAt?: string;
  verificationStatus: VerificationStatus;
  verifiedUntil?: string;
  /** Approved, but the approval has run out. */
  expired: boolean;
  rejectionReason?: string;
  publishLimitExempt: boolean;
  publishedCount: number;
};

export type VerificationDocument = {
  id: string;
  kind: DocumentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  /** Part of a request already sent for review (can't be removed). */
  sent: boolean;
  createdAt: string;
};

export type OnboardingSettings = {
  unverifiedListingLimit: number;
  verificationValidMonths: number;
};

/** A request in the OCHWORLD review queue. */
export type ReviewItem = {
  requestId: string;
  organizationId: string;
  name: string;
  slug: string;
  type: OrganizationType;
  phone?: string;
  email?: string;
  address?: string;
  about?: string;
  cacNumber?: string;
  landlordRelationship?: LandlordRelationship;
  status: VerificationStatus;
  submittedAt: string;
  submittedByName?: string;
  submittedByEmail?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  publishLimitExempt: boolean;
  publishedCount: number;
};

export const DOCUMENT_LABELS: Record<DocumentKind, { label: string; help: string }> = {
  id_document: {
    label: "Your ID",
    help: "NIN slip, international passport or driver's licence. A clear photo or PDF showing your name and photo.",
  },
  ownership_proof: {
    label: "Proof of ownership or authority",
    help: "Certificate of Occupancy, Right of Occupancy, allocation letter, or a letter authorising you to manage the property.",
  },
  cac_certificate: {
    label: "CAC certificate",
    help: "Your Corporate Affairs Commission registration certificate.",
  },
};

/** Documents each type of account sends (mirrors required_verification_documents in SQL). */
export function requiredDocuments(type: OrganizationType): DocumentKind[] {
  return type === "landlord" ? ["id_document", "ownership_proof"] : ["cac_certificate"];
}

export const RELATIONSHIP_LABELS: Record<LandlordRelationship, string> = {
  owner: "I own the property",
  family: "It belongs to my family",
  manager: "I manage it for the owner",
};

export const TYPE_LABELS: Record<OrganizationType, string> = {
  agency: "Property Manager",
  landlord: "Landlord",
  developer: "Developer",
};

/** Files accepted for verification (mirrors the bucket and table rules). */
export const DOCUMENT_RULES = {
  maxBytes: 10 * 1024 * 1024,
  types: ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const,
  accept: ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp",
};

/** What the account can see about its verification, in plain words. */
export function verificationState(o: Pick<OrgOnboarding, "verificationStatus" | "expired">):
  | "not_started"
  | "submitted"
  | "approved"
  | "rejected"
  | "expired" {
  if (o.verificationStatus === "approved" && o.expired) return "expired";
  return o.verificationStatus;
}

/** True once the account is verified and the approval is current. */
export const isVerified = (o: Pick<OrgOnboarding, "verificationStatus" | "expired">) => verificationState(o) === "approved";
