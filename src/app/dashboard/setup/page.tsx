import type { Metadata } from "next";
import Link from "next/link";
import { FileText, ShieldCheck, Trash2, Users } from "lucide-react";
import { FormAlert } from "@/frontend/components/auth/form-alert";
import { DashboardSection } from "@/frontend/components/dashboard/dashboard-sections";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { DocumentUpload } from "@/frontend/components/onboarding/document-upload";
import { ProfileForm } from "@/frontend/components/onboarding/profile-form";
import { SetupProgress, setupSteps, VerificationBadge } from "@/frontend/components/onboarding/setup-progress";
import { SubmitVerification } from "@/frontend/components/onboarding/submit-verification";
import { Button, buttonVariants } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { activeMembership } from "@/backend/auth/permissions";
import { formatDate } from "@/shared/format";
import { removeVerificationDocument } from "@/backend/onboarding/actions";
import { getDraftDocuments, getMyOnboarding, getOnboardingSettings } from "@/backend/onboarding/queries";
import {
  DOCUMENT_LABELS,
  requiredDocuments,
  TYPE_LABELS,
  verificationState,
  type OnboardingSettings,
  type OrgOnboarding,
  type VerificationDocument,
} from "@/shared/onboarding/types";

export const metadata: Metadata = { title: "Account setup" };

type Props = { searchParams: Promise<{ org?: string; limit?: string }> };

/**
 * Stages 2–4 of onboarding for landlords, agencies and developers (Phase 6):
 * profile, verification documents and (agencies) team. Each step saves on
 * its own, so people can stop and come back.
 */
export default async function SetupPage({ searchParams }: Props) {
  const params = await searchParams;
  const account = await requireOnboardedAccount("/dashboard/setup");
  const membership = activeMembership(account, params.org);

  let org: OrgOnboarding | undefined;
  let documents: VerificationDocument[] = [];
  let settings: OnboardingSettings = { unverifiedListingLimit: 3, verificationValidMonths: 24 };
  let failed = false;
  try {
    const all = await getMyOnboarding();
    org = all.find((o) => o.organizationId === membership.id);
    const manager = org && (org.role === "owner" || org.role === "admin");
    [documents, settings] = await Promise.all([
      manager ? getDraftDocuments(membership.id) : Promise.resolve([]),
      getOnboardingSettings(),
    ]);
  } catch (error) {
    console.error(error);
    failed = true;
  }

  const header = (
    <DashboardPageHeader
      eyebrow={membership.name}
      title="Account setup"
      description="Complete your profile and verify your account to publish without limits and show the Verified mark."
      memberships={account.memberships}
      activeId={membership.id}
      basePath="/dashboard/setup"
    />
  );

  if (failed || !org) {
    return (
      <>
        {header}
        <ErrorState description="Account setup isn't available right now. Please try again later." />
      </>
    );
  }

  const manager = org.role === "owner" || org.role === "admin";
  const state = verificationState(org);
  const required = requiredDocuments(org.type);
  const locked = state === "submitted";
  const ready = Boolean(org.profileCompletedAt) && required.every((k) => documents.some((d) => d.kind === k));

  return (
    <>
      {header}

      {params.limit === "reached" && (
        <FormAlert
          state={{
            type: "error",
            message: `That listing wasn't published: unverified accounts can have ${settings.unverifiedListingLimit} published listings. Verify your account below to publish more.`,
          }}
        />
      )}

      <div className="space-y-4 rounded-xl border bg-background p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {TYPE_LABELS[org.type]} · {org.publishedCount} published listing{org.publishedCount === 1 ? "" : "s"}
          </p>
          <VerificationBadge org={org} />
        </div>
        <SetupProgress steps={setupSteps(org)} />
        <LimitNote org={org} limit={settings.unverifiedListingLimit} />
      </div>

      <DashboardSection id="profile" title="1. Your profile">
        <div className="rounded-xl border bg-background p-5 shadow-card sm:p-6">
          {!manager && (
            <p className="mb-4 text-sm text-muted-foreground">Only owners and admins can change these details.</p>
          )}
          <ProfileForm org={org} readOnly={!manager} />
        </div>
      </DashboardSection>

      <DashboardSection id="verification" title="2. Verification">
        <div className="space-y-5 rounded-xl border bg-background p-5 shadow-card sm:p-6">
          <VerificationMessage org={org} validMonths={settings.verificationValidMonths} />

          {manager && state !== "approved" && !locked && (
            <>
              <p className="text-sm text-muted-foreground">
                Files go to a private store that only you and the OCHWORLD review team can open. PDF, JPG, PNG or WebP, up to 10 MB each.
              </p>
              <ul className="space-y-4">
                {required.map((kind) => {
                  const added = documents.filter((d) => d.kind === kind);
                  return (
                    <li key={kind} className="rounded-lg border p-4">
                      <p className="font-semibold">{DOCUMENT_LABELS[kind].label}</p>
                      <p className="mt-0.5 text-sm text-muted-foreground">{DOCUMENT_LABELS[kind].help}</p>
                      {added.length > 0 && (
                        <ul className="mt-3 space-y-2">
                          {added.map((d) => (
                            <li key={d.id} className="flex items-center justify-between gap-3 rounded-md bg-muted px-3 py-2 text-sm">
                              <span className="flex min-w-0 items-center gap-2">
                                <FileText className="size-4 shrink-0 text-primary-ink" aria-hidden="true" />
                                <span className="truncate">{d.fileName}</span>
                                <span className="shrink-0 text-xs text-muted-foreground">{Math.ceil(d.sizeBytes / 1024)} KB</span>
                              </span>
                              <form action={removeVerificationDocument}>
                                <input type="hidden" name="documentId" value={d.id} />
                                <Button type="submit" variant="ghost" size="sm" aria-label={`Remove ${d.fileName}`}>
                                  <Trash2 className="size-4" />
                                </Button>
                              </form>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-3">
                        <DocumentUpload organizationId={org.organizationId} kind={kind} label={DOCUMENT_LABELS[kind].label} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              <SubmitVerification organizationId={org.organizationId} ready={ready} />
            </>
          )}
          {!manager && state !== "approved" && (
            <p className="text-sm text-muted-foreground">An owner or admin of {org.name} sends the documents.</p>
          )}
        </div>
      </DashboardSection>

      {org.type !== "landlord" && (
        <DashboardSection id="team" title="3. Your team">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-background p-5 shadow-card sm:p-6">
            <p className="flex items-center gap-3 text-sm">
              <Users className="size-5 text-primary-ink" aria-hidden="true" />
              Invite agents and admins to manage listings and enquiries with you.
            </p>
            <Link href={`/dashboard/team?org=${org.organizationId}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Manage team
            </Link>
          </div>
        </DashboardSection>
      )}
    </>
  );
}

function LimitNote({ org, limit }: { org: OrgOnboarding; limit: number }) {
  if (verificationState(org) === "approved" || org.publishLimitExempt) return null;
  const left = Math.max(limit - org.publishedCount, 0);
  return (
    <p className="text-sm">
      Until you&apos;re verified you can have up to <strong>{limit}</strong> published listing{limit === 1 ? "" : "s"}
      {left === 0 ? ". You've reached the limit: verify to publish more." : ` (${left} left).`}
    </p>
  );
}

function VerificationMessage({ org, validMonths }: { org: OrgOnboarding; validMonths: number }) {
  const state = verificationState(org);
  if (state === "approved") {
    return (
      <p className="flex items-start gap-3 text-sm">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
        <span>
          {org.name} is verified{org.verifiedUntil ? ` until ${formatDate(org.verifiedUntil)}` : ""}. Your listings show the Verified mark
          and you can publish without limits.
        </span>
      </p>
    );
  }
  if (state === "submitted") {
    return (
      <FormAlert state={{ type: "success", message: "Thanks: your documents are with the OCHWORLD team. We'll update this page when we've reviewed them." }} />
    );
  }
  if (state === "rejected") {
    return (
      <FormAlert
        state={{
          type: "error",
          message: `We couldn't verify your account yet${org.rejectionReason ? `: ${org.rejectionReason}` : "."} Please upload new documents and send them again.`,
        }}
      />
    );
  }
  return (
    <p className="text-sm text-muted-foreground">
      {state === "expired"
        ? "Your verification has expired. Please send current documents again."
        : `Send the documents below. Once approved, your account is verified for ${validMonths} months.`}
    </p>
  );
}
