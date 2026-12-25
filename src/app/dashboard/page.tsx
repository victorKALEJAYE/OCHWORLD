import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

import {
  LegalRequestsPanel,
  OrganizationPanel,
  SavedHomesPanel,
  SentEnquiriesPanel,
} from "@/frontend/components/dashboard/dashboard-sections";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { Badge } from "@/frontend/components/ui/badge";
import { Button } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { OrganizationInspections } from "@/frontend/components/inspections/organization-inspections";
import { getOrganizationStats, getSavedProperties } from "@/backend/dashboard/queries";
import { getOrganizationInspections } from "@/backend/inspections/queries";
import { getOrganizationEnquiries, getSentEnquiries } from "@/backend/enquiries/queries";
import { getMyLegalRequests } from "@/backend/legal/queries";
import { getMyOnboarding } from "@/backend/onboarding/queries";
import { verificationState, type OrgOnboarding } from "@/shared/onboarding/types";

export const metadata: Metadata = { title: "Dashboard" };

/**
 * One dashboard for every signed-in user, with panels chosen by role:
 *   - organization members: their organization's stats and enquiry inbox
 *   - everyone: favourites and enquiries they've sent
 * Listings, enquiries and team have their own tabs (see dashboard/layout.tsx).
 */
export default async function DashboardPage() {
  const account = await requireOnboardedAccount("/dashboard");
  const firstName = account.name?.split(" ")[0] || "there";

  const data = await Promise.all([
    Promise.all(
      account.memberships.map(async (m) => ({
        membership: m,
        stats: await getOrganizationStats(m.id),
        enquiries: await getOrganizationEnquiries(m.id),
        // Never breaks the dashboard; null before migration 25.
        inspections: await getOrganizationInspections(m.id).catch((error) => {
          console.error(error);
          return null;
        }),
      }))
    ),
    getSavedProperties(),
    getSentEnquiries(account.userId),
    // A missing legal_requests table (migration 7 not yet applied) mustn't break the dashboard.
    getMyLegalRequests(account.userId).catch((error) => {
      console.error(error);
      return [];
    }),
  ]).catch((error) => {
    console.error(error);
    return null;
  });

  // Organizations whose setup isn't finished (owners and admins act on it).
  // Before migration 15 reaches a database this list is just empty.
  const unfinished = account.memberships.length
    ? (await getMyOnboarding().catch((error): OrgOnboarding[] => {
        console.error(error);
        return [];
      })).filter((o) => (o.role === "owner" || o.role === "admin") && verificationState(o) !== "approved")
    : [];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Dashboard</p>
          <h1 className="mt-2 text-3xl font-bold">Hello, {firstName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Signed in as {account.email}</p>
        </div>
        {account.isPlatformAdmin && (
          <Badge variant="solid" className="px-3 py-1 text-sm">
            <ShieldCheck /> Platform admin
          </Badge>
        )}
      </div>

      {unfinished.map((o) => (
        <SetupReminder key={o.organizationId} org={o} />
      ))}

      {!data ? (
        <ErrorState
          className="bg-background"
          action={
            <Button asChild variant="secondary">
              <Link href="/dashboard">Try again</Link>
            </Button>
          }
        />
      ) : (
        <>
          {data[0].map(({ membership, stats, enquiries, inspections }) => (
            <div key={membership.id} className="space-y-6">
              <OrganizationPanel
                membership={membership}
                stats={stats}
                enquiries={enquiries}
                upcomingInspections={inspections && inspections.filter((i) => i.status === "confirmed" && new Date(i.endsAt).getTime() > Date.now()).length}
              />
              {inspections && <OrganizationInspections organizationId={membership.id} organizationName={membership.name} inspections={inspections} />}
            </div>
          ))}
          <SavedHomesPanel properties={data[1]} />
          <SentEnquiriesPanel enquiries={data[2]} />
          <LegalRequestsPanel requests={data[3]} />
        </>
      )}
    </>
  );
}

const REMINDER: Record<ReturnType<typeof verificationState>, string> = {
  not_started: "Finish your profile and send your documents to get the Verified mark and publish without limits.",
  submitted: "Your documents are with the OCHWORLD team for review.",
  approved: "",
  rejected: "We couldn't verify your account yet. See what to change and send your documents again.",
  expired: "Your verification has expired. Send current documents to keep the Verified mark.",
};

function SetupReminder({ org }: { org: OrgOnboarding }) {
  const state = verificationState(org);
  const text = !org.profileCompletedAt ? "Finish setting up your account: add your contact details, then verify." : REMINDER[state];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/60 bg-background p-4 shadow-card sm:p-5">
      <p className="flex items-start gap-3 text-sm">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary-ink" aria-hidden="true" />
        <span>
          <strong className="font-semibold">{org.name}:</strong> {text}
        </span>
      </p>
      <Button asChild size="sm" variant={state === "submitted" ? "outline" : "secondary"}>
        <Link href={`/dashboard/setup?org=${org.organizationId}`}>{state === "submitted" ? "View status" : "Continue setup"}</Link>
      </Button>
    </div>
  );
}
