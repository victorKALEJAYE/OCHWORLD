import { DashboardSection } from "@/frontend/components/dashboard/dashboard-sections";
import { RideArt } from "@/frontend/components/inspections/ride-art";
import { TransportTypeForm } from "@/frontend/components/transport/transport-forms";
import { Badge } from "@/frontend/components/ui/badge";
import { formatNaira } from "@/shared/format";
import { RIDE_VEHICLE_LABELS, type TransportType } from "@/shared/transport";

/**
 * Every ride, its price and whether customers can choose it (super admin).
 * First on the Transport page, and rides still waiting for a price are open,
 * because the owner couldn't find them folded at the bottom (28 Dec 2026).
 */
export function RideOptions({ types }: { types: TransportType[] }) {
  const waiting = types.filter((t) => !t.isActive && t.priceNaira === 0);
  return (
    <DashboardSection id="rides" title={`Rides and prices (${types.length})`}>
      <div className="space-y-3">
        {waiting.length > 0 && (
          <p className="rounded-lg bg-primary/15 px-4 py-3 text-sm">
            Customers can&apos;t see <strong>{waiting.map((t) => t.name).join(" or ")}</strong> yet. Enter the price, tick &ldquo;Customers can choose this
            ride&rdquo;, then Save.
          </p>
        )}
        {types.map((t) => (
          <details key={t.id} open={waiting.includes(t)} className="rounded-lg border bg-background p-4 shadow-card">
            <summary className="cursor-pointer">
              <span className="inline-flex w-[calc(100%-1.25rem)] flex-wrap items-center gap-x-3 gap-y-1 align-middle">
                <RideArt vehicle={t.vehicle} name={t.name} className="w-12 shrink-0" />
                <span className="font-semibold">{t.name}</span>
                <Badge variant={t.isActive ? "success" : "neutral"}>{t.isActive ? "On offer" : "Hidden"}</Badge>
                <span className="text-sm text-muted-foreground">
                  {RIDE_VEHICLE_LABELS[t.vehicle]}, up to {t.seats} ·{" "}
                  {t.priceNaira === 0 ? (t.isActive ? "free" : "no price yet") : `${formatNaira(t.priceNaira)} on top of the fee`}
                </span>
              </span>
            </summary>
            <div className="mt-4">
              <TransportTypeForm type={t} />
            </div>
          </details>
        ))}
      </div>
    </DashboardSection>
  );
}
