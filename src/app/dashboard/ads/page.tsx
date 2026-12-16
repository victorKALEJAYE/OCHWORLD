import type { Metadata } from "next";
import Link from "next/link";
import { Megaphone } from "lucide-react";
import { CampaignRequestForm } from "@/frontend/components/ads/ad-forms";
import { CampaignList } from "@/frontend/components/ads/campaign-list";
import { FormAlert } from "@/frontend/components/auth/form-alert";
import { DashboardSection } from "@/frontend/components/dashboard/dashboard-sections";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { Button } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { activeMembership, canManageTeam } from "@/backend/auth/permissions";
import { cancelCampaign, payForCampaign } from "@/backend/ads/actions";
import {
  getAdPackages,
  getAdPlacements,
  getOrganizationCampaigns,
  getPromotableListings,
  isOrganizationVerified,
} from "@/backend/ads/queries";
import type { AdCampaign, AdPackage, AdPlacement } from "@/shared/ads";

export const metadata: Metadata = { title: "Ads" };

type Props = { searchParams: Promise<{ org?: string; payment?: string }> };

const PAYMENT_MESSAGES: Record<string, { type: "success" | "error"; message: string }> = {
  activated: { type: "success", message: "Payment received. Your ad is live." },
  duplicate: { type: "success", message: "This payment was already recorded. Your ad is live." },
  underpaid: { type: "error", message: "The amount paid was less than the price. OCHWORLD will contact you." },
  needs_attention: { type: "error", message: "We received your payment but need to check it. OCHWORLD will contact you." },
  not_verified: { type: "error", message: "We couldn't confirm that payment with Paystack. If you were charged, contact OCHWORLD." },
  not_payable: { type: "error", message: "This ad can't be paid for now. It may still be waiting for review." },
  unavailable: { type: "error", message: "Online payment isn't switched on yet. Please try again later." },
  error: { type: "error", message: "Something went wrong with the payment. If you were charged, contact OCHWORLD." },
};

/**
 * Members promote published listings in labelled "Sponsored" slots. Agents
 * request ads for listings they work on and see their own requests; owners
 * and admins see every ad and pay online (migration 26).
 */
export default async function AdsPage({ searchParams }: Props) {
  const params = await searchParams;
  const account = await requireOnboardedAccount("/dashboard/ads");
  const membership = activeMembership(account, params.org);
  const manager = canManageTeam(membership);

  let data: { placements: AdPlacement[] | null; packages: AdPackage[]; campaigns: AdCampaign[]; listings: { id: string; title: string }[]; verified: boolean } | null =
    null;
  try {
    const placements = await getAdPlacements();
    data = placements
      ? await Promise.all([getAdPackages(), getOrganizationCampaigns(membership.id), getPromotableListings(membership.id), isOrganizationVerified(membership.id)]).then(
          ([packages, campaigns, listings, verified]) => ({ placements, packages, campaigns, listings, verified })
        )
      : { placements: null, packages: [], campaigns: [], listings: [], verified: false };
  } catch (error) {
    console.error(error);
  }

  const payment = params.payment ? PAYMENT_MESSAGES[params.payment] : undefined;
  const placements = data?.placements?.filter((p) => p.isActive) ?? [];
  const forSale = data?.packages.filter((p) => p.isActive && p.organizationTypes.includes(membership.type) && placements.some((pl) => pl.key === p.placement)) ?? [];

  return (
    <>
      <DashboardPageHeader
        eyebrow={membership.name}
        title="Ads"
        description="Promote a published listing in a “Sponsored” spot in search results or on the homepage. OCHWORLD checks each ad before you pay. Sponsored listings are always labelled and never change the normal order of results."
        memberships={account.memberships}
        activeId={membership.id}
        basePath="/dashboard/ads"
      />

      {payment && <FormAlert state={{ type: payment.type, message: payment.message }} />}

      {!data ? (
        <ErrorState className="bg-background" />
      ) : !data.placements ? (
        <EmptyState icon={Megaphone} title="Ads aren't available yet" description="Sponsored listings are coming soon." />
      ) : (
        <>
          <DashboardSection title="Promote a listing">
            <div className="rounded-lg border bg-background p-4 shadow-card sm:p-6">
              {!data.verified ? (
                <p className="text-sm">
                  Ads are for verified accounts.{" "}
                  <Link href={`/dashboard/setup?org=${membership.id}`} className="font-semibold underline">
                    Finish verification
                  </Link>{" "}
                  first.
                </p>
              ) : forSale.length === 0 ? (
                <p className="text-sm text-muted-foreground">There are no ad packages on sale right now. Please check back later.</p>
              ) : data.listings.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {manager ? "Publish a listing first; only published listings can be promoted." : "None of your listings are published yet. Only published listings you work on can be promoted."}
                </p>
              ) : (
                <>
                  {!manager && (
                    <p className="mb-4 text-sm text-muted-foreground">
                      You can request an ad for a listing you work on. Once OCHWORLD approves it, an owner or admin of {membership.name} pays for it.
                    </p>
                  )}
                  <CampaignRequestForm listings={data.listings} packages={forSale} placements={placements} />
                </>
              )}
            </div>
          </DashboardSection>

          <DashboardSection title={`${manager ? "Your ads" : "Ads you requested"} (${data.campaigns.length})`}>
            {data.campaigns.length === 0 ? (
              <EmptyState icon={Megaphone} title="No ads yet" description="Ads you request appear here with their views, clicks and enquiries." className="bg-background" />
            ) : (
              <CampaignList
                campaigns={data.campaigns}
                placements={data.placements}
                actions={(c) => (
                  <>
                    {manager && c.status === "approved" && (
                      <form action={payForCampaign}>
                        <input type="hidden" name="campaignId" value={c.id} />
                        <input type="hidden" name="organizationId" value={membership.id} />
                        <Button type="submit" size="sm">
                          Pay and go live
                        </Button>
                      </form>
                    )}
                    {(c.status === "pending_review" || (manager && c.status === "approved")) && (
                      <form action={cancelCampaign}>
                        <input type="hidden" name="campaignId" value={c.id} />
                        <Button type="submit" size="sm" variant="outline">
                          Cancel
                        </Button>
                      </form>
                    )}
                  </>
                )}
              />
            )}
          </DashboardSection>
        </>
      )}
    </>
  );
}
