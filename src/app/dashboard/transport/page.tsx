import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Car } from "lucide-react";
import { DashboardSection } from "@/frontend/components/dashboard/dashboard-sections";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { ArrangeTripForm, TransportTypeForm } from "@/frontend/components/transport/transport-forms";
import { Badge } from "@/frontend/components/ui/badge";
import { Button } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { markTripRefunded, setTripStatus } from "@/backend/transport/actions";
import { getTransportTypes, isInspectionAssistant } from "@/backend/transport/queries";
import { getTransportWorkList, type WorkItem } from "@/backend/transport/service";
import { formatNaira } from "@/shared/format";
import { formatInspectionDate, formatInspectionTime } from "@/shared/inspections/format";
import { TRANSPORT_STATUS_LABELS, type TransportType } from "@/shared/transport";
import { RIDE_VEHICLE_LABELS } from "@/shared/transport";

export const metadata: Metadata = { title: "Transport" };

const URGENCY_LABELS: Record<WorkItem["urgency"], string> = {
  overdue: "Act now",
  urgent: "Urgent",
  soon: "Today",
  later: "Coming up",
  done: "Done",
};

/**
 * Trips to arrange for inspections with transport. The OCHWORLD team sees all
 * of them and manages vehicle types; an assistant sees only their bookings' trips.
 */
export default async function TransportPage() {
  const account = await requireOnboardedAccount("/dashboard/transport");
  const isAdmin = account.isPlatformAdmin;
  if (!isAdmin && !(await isInspectionAssistant(account.userId))) notFound();

  let work: WorkItem[] | null = null;
  let types: TransportType[] | null = null;
  let failed = false;
  try {
    [work, types] = await Promise.all([getTransportWorkList(), isAdmin ? getTransportTypes() : Promise.resolve([])]);
  } catch (error) {
    console.error(error);
    failed = true;
  }

  const header = (
    <DashboardPageHeader
      eyebrow={isAdmin ? "OCHWORLD operations" : "Property assistant"}
      title="Transport"
      description="Record who is driving for each inspection with transport. The customer sees the driver's name, phone and car on their booking."
    />
  );
  if (failed)
    return (
      <>
        {header}
        <ErrorState className="bg-background" />
      </>
    );
  if (!work)
    return (
      <>
        {header}
        <EmptyState icon={Car} title="Transport isn't set up in this database" description="Migration 22 (transport) hasn't been applied yet." />
      </>
    );

  const open = work.filter((w) => w.urgency !== "done");
  const done = work.filter((w) => w.urgency === "done").slice(0, 30);

  return (
    <>
      {header}

      <DashboardSection title={`To do (${open.length})`}>
        {open.length === 0 ? (
          <EmptyState icon={Car} title="No trips to arrange" className="bg-background" />
        ) : (
          <ul className="space-y-3">
            {open.map((w) => (
              <TripCard key={w.trip.id} item={w} isAdmin={isAdmin} />
            ))}
          </ul>
        )}
      </DashboardSection>

      {done.length > 0 && (
        <DashboardSection title="Recently finished">
          <ul className="space-y-3">
            {done.map((w) => (
              <TripCard key={w.trip.id} item={w} isAdmin={isAdmin} />
            ))}
          </ul>
        </DashboardSection>
      )}

      {isAdmin && types && (
        <DashboardSection title={`Ride options (${types.length})`}>
          <div className="space-y-4">
            {types.map((t) => (
              <details key={t.id} className="rounded-lg border bg-background p-4 shadow-card">
                <summary className="cursor-pointer font-semibold">
                  {t.name} · {RIDE_VEHICLE_LABELS[t.vehicle]} · up to {t.seats} · {t.priceNaira === 0 ? (t.isActive ? "free" : "no price yet") : `${formatNaira(t.priceNaira)} on top of the fee`}{" "}
                  <Badge variant={t.isActive ? "success" : "neutral"}>{t.isActive ? "On offer" : "Off"}</Badge>
                </summary>
                <div className="mt-4">
                  <TransportTypeForm type={t} />
                </div>
              </details>
            ))}
            {/* Owner, 18 Dec 2026: fixed ride options, so no "add" form. Keke Napep (27 Dec 2026) starts off until it has a price. */}
          </div>
        </DashboardSection>
      )}
    </>
  );
}

function TripCard({ item, isAdmin }: { item: WorkItem; isAdmin: boolean }) {
  const t = item.trip.data;
  const b = t.booking;
  const canArrange = b.status === "confirmed" && (t.status === "requested" || t.status === "arranged");
  return (
    <li className="space-y-3 rounded-lg border bg-background p-4 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            Pickup {formatInspectionDate(item.pickupAt.toISOString())}, {formatInspectionTime(item.pickupAt.toISOString())}
            <span className="font-normal text-muted-foreground"> · inspection {formatInspectionTime(b.startsAt)}</span>
          </p>
          <p className="text-sm">
            From <span className="font-semibold">{t.pickupDetails}</span> to {b.propertyTitle ?? "the property"}
            {b.propertyDistrict ? `, ${b.propertyDistrict}` : ""}
          </p>
          <p className="text-sm text-muted-foreground">
            {t.categoryName} for {t.passengers} · {b.contactName},{" "}
            <a href={`tel:${b.contactPhone}`} className="underline">
              {b.contactPhone}
            </a>
            {b.assistantName ? ` · assistant ${b.assistantName}` : ""} ·{" "}
            <Link href={`/dashboard/inspections/${t.bookingId}`} className="underline">
              {b.reference}
            </Link>
          </p>
          <p className="text-xs text-muted-foreground">{item.reason}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={item.urgency === "overdue" || item.urgency === "urgent" ? "solid" : "neutral"}>{URGENCY_LABELS[item.urgency]}</Badge>
          <Badge variant={t.status === "arranged" || t.status === "completed" ? "success" : "outline"}>{TRANSPORT_STATUS_LABELS[t.status]}</Badge>
        </div>
      </div>

      {t.driverName && (
        <p className="text-sm">
          Driver: <span className="font-semibold">{t.driverName}</span>, {t.driverPhone}
          {t.vehicleDetails && ` · ${t.vehicleDetails}`}
          {t.note && <span className="block text-muted-foreground">“{t.note}”</span>}
        </p>
      )}

      {canArrange && (
        <details className="rounded-md bg-muted p-3" open={t.status === "requested"}>
          <summary className="cursor-pointer text-sm font-semibold">{t.driverName ? "Change driver" : "Record the driver"}</summary>
          <div className="mt-3">
            <ArrangeTripForm trip={t} />
          </div>
        </details>
      )}

      <div className="flex flex-wrap gap-2">
        {t.status === "arranged" && <StatusButton id={t.id} status="en_route" label="Driver on the way" />}
        {t.status === "en_route" && <StatusButton id={t.id} status="completed" label="Trip completed" />}
        {(t.status === "requested" || t.status === "arranged") && ["held", "confirmed", "expired"].includes(b.status) && (
          <StatusButton
            id={t.id}
            status="unavailable"
            label="No car available"
            variant="outline"
            hint={b.paymentStatus === "paid" ? `Marks ${formatNaira(t.priceNaira)} for refund` : "Removes the transport charge"}
          />
        )}
        {isAdmin && t.refundStatus === "due" && (
          <form action={markTripRefunded}>
            <input type="hidden" name="requestId" value={t.id} />
            <Button type="submit" size="sm">
              Refunded {formatNaira(t.priceNaira)} in Paystack
            </Button>
          </form>
        )}
      </div>
    </li>
  );
}

function StatusButton({
  id,
  status,
  label,
  variant = "secondary",
  hint,
}: {
  id: string;
  status: "en_route" | "completed" | "unavailable";
  label: string;
  variant?: "secondary" | "outline";
  hint?: string;
}) {
  return (
    <form action={setTripStatus} className="flex items-center gap-2">
      <input type="hidden" name="requestId" value={id} />
      <input type="hidden" name="status" value={status} />
      <Button type="submit" size="sm" variant={variant} title={hint}>
        {label}
      </Button>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </form>
  );
}
