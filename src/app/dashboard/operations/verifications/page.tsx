import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, FileText } from "lucide-react";
import { DashboardSection } from "@/frontend/components/dashboard/dashboard-sections";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { OnboardingSettingsForm, ReviewDecision } from "@/frontend/components/onboarding/review-forms";
import { Badge } from "@/frontend/components/ui/badge";
import { Button } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { formatDate } from "@/shared/format";
import { setPublishLimitExempt } from "@/backend/onboarding/actions";
import { getOnboardingSettings, getRequestDocuments, getReviewQueue, signedDocumentUrls } from "@/backend/onboarding/queries";
import {
  DOCUMENT_LABELS,
  RELATIONSHIP_LABELS,
  TYPE_LABELS,
  type OnboardingSettings,
  type ReviewItem,
  type VerificationDocument,
} from "@/shared/onboarding/types";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Verifications" };

type Props = { searchParams: Promise<{ status?: string }> };

const TABS = [
  { value: "submitted", label: "Waiting for review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
] as const;
type Tab = (typeof TABS)[number]["value"];

/**
 * OCHWORLD review queue (platform admins). Documents open through 5-minute
 * signed links; every decision goes to the audit log in the database.
 */
export default async function VerificationsPage({ searchParams }: Props) {
  const params = await searchParams;
  const account = await requireOnboardedAccount("/dashboard/operations/verifications");
  if (!account.isPlatformAdmin) notFound();
  const status: Tab = TABS.some((t) => t.value === params.status) ? (params.status as Tab) : "submitted";

  let items: (ReviewItem & { documents: VerificationDocument[] })[] | null = null;
  let urls: Record<string, string> = {};
  let settings: OnboardingSettings | null = null;
  try {
    const [queue, s] = await Promise.all([getReviewQueue(status), getOnboardingSettings()]);
    settings = s;
    items = await Promise.all(queue.map(async (q) => ({ ...q, documents: await getRequestDocuments(q.requestId) })));
    if (status === "submitted") urls = await signedDocumentUrls(items.flatMap((i) => i.documents.map((d) => d.storagePath)));
  } catch (error) {
    console.error(error);
  }

  return (
    <>
      <div>
        <p className="eyebrow">Operations</p>
        <h1 className="mt-2 text-3xl font-bold">Verifications</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Check each landlord&apos;s ID and proof of ownership, or each property manager&apos;s CAC certificate, against the details they gave.
          Rejections need a reason: the account sees it and can send new documents.
        </p>
      </div>

      <nav aria-label="Filter" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={`/dashboard/operations/verifications?status=${t.value}`}
            aria-current={t.value === status ? "page" : undefined}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors",
              t.value === status ? "border-black bg-black text-white" : "bg-background hover:border-primary"
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {!items ? (
        <ErrorState className="bg-background" description="The review queue couldn't be loaded. If migration 15 hasn't reached this database yet, apply it first." />
      ) : items.length === 0 ? (
        <p className="rounded-xl border bg-background p-6 text-sm text-muted-foreground shadow-card">
          {status === "submitted" ? "Nothing waiting for review." : "None yet."}
        </p>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <li key={item.requestId} className="space-y-4 rounded-xl border bg-background p-5 shadow-card sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-bold">{item.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {TYPE_LABELS[item.type]} · sent {formatDate(item.submittedAt)}
                    {item.submittedByName || item.submittedByEmail ? ` by ${item.submittedByName ?? item.submittedByEmail}` : ""}
                  </p>
                </div>
                <Badge variant="outline">
                  {item.publishedCount} published{item.publishLimitExempt ? " · no limit" : ""}
                </Badge>
              </div>

              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <Detail label="Phone" value={item.phone} />
                <Detail label="Email" value={item.email ?? item.submittedByEmail} />
                <Detail label="Address" value={item.address} />
                {item.type === "landlord" ? (
                  <Detail label="Holds the property as" value={item.landlordRelationship && RELATIONSHIP_LABELS[item.landlordRelationship]} />
                ) : (
                  <Detail label="CAC number" value={item.cacNumber} />
                )}
              </dl>

              {item.documents.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {item.documents.map((d) => {
                    const url = urls[d.storagePath];
                    return (
                      <li key={d.id}>
                        {url ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold hover:border-primary"
                          >
                            <FileText className="size-4 text-primary-ink" aria-hidden="true" />
                            {DOCUMENT_LABELS[d.kind].label}
                            <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm text-muted-foreground">
                            <FileText className="size-4" aria-hidden="true" /> {DOCUMENT_LABELS[d.kind].label}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {status === "submitted" ? (
                <ReviewDecision requestId={item.requestId} name={item.name} />
              ) : (
                <p className="text-sm">
                  {status === "approved" ? "Approved" : "Rejected"}
                  {item.reviewedAt ? ` on ${formatDate(item.reviewedAt)}` : ""}
                  {item.rejectionReason ? `: ${item.rejectionReason}` : "."}
                </p>
              )}

              <form action={setPublishLimitExempt} className="border-t pt-3">
                <input type="hidden" name="organizationId" value={item.organizationId} />
                <input type="hidden" name="exempt" value={item.publishLimitExempt ? "false" : "true"} />
                <Button type="submit" variant="link" size="sm" className="text-xs">
                  {item.publishLimitExempt ? "Apply the unverified publish limit again" : "Let this account publish without the limit"}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      )}

      {settings && (
        <DashboardSection title="Settings">
          <div className="rounded-xl border bg-background p-5 shadow-card sm:p-6">
            <OnboardingSettingsForm settings={settings} />
          </div>
        </DashboardSection>
      )}
    </>
  );
}

function Detail({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd>{value || <span className="text-muted-foreground">Not given</span>}</dd>
    </div>
  );
}
