import Link from "next/link";
import { Badge } from "@/frontend/components/ui/badge";
import { CAMPAIGN_STATUS_LABELS, clickRate, type AdCampaign, type AdPlacement } from "@/shared/ads";
import { formatDate, formatNaira } from "@/shared/format";

/**
 * One row per ad: listing, package, status, dates and results. `actions`
 * renders the buttons that apply to that row (pay, cancel, review, pause).
 */
export function CampaignList({
  campaigns,
  placements,
  showOrganization = false,
  actions,
}: {
  campaigns: AdCampaign[];
  placements: AdPlacement[];
  showOrganization?: boolean;
  actions?: (c: AdCampaign) => React.ReactNode;
}) {
  const placementName = (key: string) => placements.find((p) => p.key === key)?.name ?? key;
  return (
    <ul className="divide-y rounded-lg border bg-background shadow-card">
      {campaigns.map((c) => {
        const rate = clickRate(c.impressions, c.clicks);
        return (
          <li key={c.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">
                  {c.property ? (
                    <Link href={`/properties/${c.property.slug}`} className="hover:underline">
                      {c.property.title}
                    </Link>
                  ) : (
                    "Listing removed"
                  )}
                </p>
                <p className="text-sm text-muted-foreground">
                  {showOrganization && c.organizationName ? `${c.organizationName} · ` : ""}
                  {placementName(c.placement)} · {c.packageName} · {c.days} days · {formatNaira(c.priceNaira)}
                  {c.impressionsCap ? ` · up to ${c.impressionsCap.toLocaleString()} views` : ""}
                </p>
                <p className="text-xs text-muted-foreground">
                  {c.reference}
                  {c.startsAt && c.endsAt ? ` · ${formatDate(c.startsAt)} to ${formatDate(c.endsAt)}` : ` · requested ${formatDate(c.createdAt)}`}
                </p>
              </div>
              <Badge variant={c.status === "active" ? "success" : c.status === "approved" ? "brand" : "neutral"}>
                {CAMPAIGN_STATUS_LABELS[c.status]}
              </Badge>
            </div>

            {c.status === "rejected" && c.rejectionReason && <p className="text-sm">Reason: {c.rejectionReason}</p>}
            {c.needsAttention && (
              <p className="text-sm text-destructive">Payment needs checking by OCHWORLD ({c.needsAttention.replaceAll("_", " ")}).</p>
            )}

            {(c.startsAt || c.impressions > 0) && (
              <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <div>
                  <dt className="inline text-muted-foreground">Views </dt>
                  <dd className="inline font-semibold">{c.impressions.toLocaleString()}</dd>
                </div>
                <div>
                  <dt className="inline text-muted-foreground">Clicks </dt>
                  <dd className="inline font-semibold">
                    {c.clicks.toLocaleString()}
                    {rate !== null && <span className="font-normal text-muted-foreground"> ({rate}%)</span>}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-muted-foreground">Enquiries </dt>
                  <dd className="inline font-semibold">{c.enquiries.toLocaleString()}</dd>
                </div>
              </dl>
            )}

            {actions && <div className="flex flex-wrap gap-2">{actions(c)}</div>}
          </li>
        );
      })}
    </ul>
  );
}
