import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Megaphone } from "lucide-react";
import { CampaignReviewForm, PackageForm } from "@/frontend/components/ads/ad-forms";
import { CampaignList } from "@/frontend/components/ads/campaign-list";
import { DashboardSection } from "@/frontend/components/dashboard/dashboard-sections";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { Badge } from "@/frontend/components/ui/badge";
import { Button } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { deletePackage, setCampaignPaused, setPlacementActive } from "@/backend/ads/admin-actions";
import { getAdPackages, getAdPlacements, getCampaignsForReview } from "@/backend/ads/queries";
import type { AdCampaign, AdPackage, AdPlacement } from "@/shared/ads";
import { formatNaira } from "@/shared/format";

export const metadata: Metadata = { title: "Ads review" };

/** OCHWORLD team: prices and packages, the review queue, and live ads. Nothing is for sale until a package is switched on. */
export default async function OperationsAdsPage() {
  const account = await requireOnboardedAccount("/dashboard/operations/ads");
  if (!account.isPlatformAdmin) notFound();

  let data: { placements: AdPlacement[] | null; packages: AdPackage[]; campaigns: AdCampaign[] } | null = null;
  try {
    const placements = await getAdPlacements();
    if (placements) {
      const [packages, campaigns] = await Promise.all([getAdPackages(), getCampaignsForReview()]);
      data = { placements, packages, campaigns };
    } else {
      data = { placements: null, packages: [], campaigns: [] };
    }
  } catch (error) {
    console.error(error);
  }

  const header = (
    <DashboardPageHeader
      eyebrow="OCHWORLD operations"
      title="Ads review"
      description="Set the packages and prices on sale, check each ad before it can be paid for, and pause anything that shouldn't be showing."
    />
  );
  if (!data)
    return (
      <>
        {header}
        <ErrorState className="bg-background" />
      </>
    );
  if (!data.placements)
    return (
      <>
        {header}
        <EmptyState icon={Megaphone} title="Ads aren't set up in this database" description="Migration 21 (ads) hasn't been applied yet." />
      </>
    );

  const placements = data.placements;
  const waiting = data.campaigns.filter((c) => c.status === "pending_review");
  const running = data.campaigns.filter((c) => c.status === "active" || c.status === "paused" || c.needsAttention);
  const history = data.campaigns.filter((c) => !waiting.includes(c) && !running.includes(c)).slice(0, 50);

  return (
    <>
      {header}

      <DashboardSection title="Placements">
        <ul className="divide-y rounded-lg border bg-background shadow-card">
          {placements.map((p) => (
            <li key={p.key} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="font-semibold">
                  {p.name} <Badge variant={p.isActive ? "success" : "neutral"}>{p.isActive ? "On" : "Off"}</Badge>
                </p>
                <p className="text-sm text-muted-foreground">{p.description}</p>
              </div>
              <form action={setPlacementActive}>
                <input type="hidden" name="key" value={p.key} />
                <input type="hidden" name="active" value={String(!p.isActive)} />
                <Button type="submit" size="sm" variant="outline">
                  {p.isActive ? "Switch off" : "Switch on"}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      </DashboardSection>

      <DashboardSection title={`Packages (${data.packages.length})`}>
        <div className="space-y-4">
          {data.packages.map((pkg) => (
            <details key={pkg.id} className="rounded-lg border bg-background p-4 shadow-card">
              <summary className="cursor-pointer font-semibold">
                {placements.find((p) => p.key === pkg.placement)?.name} · {pkg.name} · {pkg.days} days · {formatNaira(pkg.priceNaira)}{" "}
                <Badge variant={pkg.isActive ? "success" : "neutral"}>{pkg.isActive ? "On sale" : "Off"}</Badge>
              </summary>
              <div className="mt-4 space-y-3">
                <PackageForm placements={placements} pkg={pkg} />
                <form action={deletePackage}>
                  <input type="hidden" name="id" value={pkg.id} />
                  <Button type="submit" size="sm" variant="ghost">
                    Delete package
                  </Button>
                </form>
              </div>
            </details>
          ))}
          <div className="rounded-lg border bg-background p-4 shadow-card sm:p-6">
            <h3 className="mb-3 font-semibold">Add a package</h3>
            <PackageForm placements={placements} />
          </div>
        </div>
      </DashboardSection>

      <DashboardSection title={`Waiting for review (${waiting.length})`}>
        {waiting.length === 0 ? (
          <EmptyState icon={Megaphone} title="Nothing to review" className="bg-background" />
        ) : (
          <CampaignList campaigns={waiting} placements={placements} showOrganization actions={(c) => <CampaignReviewForm campaignId={c.id} />} />
        )}
      </DashboardSection>

      <DashboardSection title={`Live, paused or needing attention (${running.length})`}>
        {running.length === 0 ? (
          <EmptyState icon={Megaphone} title="No ads running" className="bg-background" />
        ) : (
          <CampaignList
            campaigns={running}
            placements={placements}
            showOrganization
            actions={(c) =>
              c.status === "active" || c.status === "paused" ? (
                <form action={setCampaignPaused}>
                  <input type="hidden" name="campaignId" value={c.id} />
                  <input type="hidden" name="paused" value={String(c.status === "active")} />
                  <Button type="submit" size="sm" variant="outline">
                    {c.status === "active" ? "Pause" : "Resume"}
                  </Button>
                </form>
              ) : null
            }
          />
        )}
      </DashboardSection>

      {history.length > 0 && (
        <DashboardSection title="Recent history">
          <CampaignList campaigns={history} placements={placements} showOrganization />
        </DashboardSection>
      )}
    </>
  );
}
