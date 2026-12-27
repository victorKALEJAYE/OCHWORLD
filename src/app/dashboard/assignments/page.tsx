import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarCheck } from "lucide-react";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { RunInspection } from "@/frontend/components/inspections/run-inspection";
import { InspectionStatusBadge } from "@/frontend/components/inspections/status-badge";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { getBookingsInMyAreas, getMyAssignments } from "@/backend/inspections/queries";
import { formatInspectionDay, formatInspectionTime } from "@/shared/inspections/format";
import { tripTitle } from "@/shared/inspections/homes";
import type { InspectionBooking } from "@/shared/inspections/types";

export const metadata: Metadata = { title: "My assignments" };

/** For OCHWORLD property assistants: the inspections they are showing, soonest first. */
export default async function AssignmentsPage() {
  const account = await requireOnboardedAccount("/dashboard/assignments");
  let bookings: InspectionBooking[] | null = null;
  let inAreas: InspectionBooking[] = [];
  let failed = false;
  try {
    [bookings, inAreas] = await Promise.all([getMyAssignments(account.userId), getBookingsInMyAreas(account.userId)]);
  } catch (error) {
    console.error(error);
    failed = true;
  }
  if (!failed && !bookings) notFound();

  return (
    <>
      <DashboardPageHeader
        eyebrow="Property assistant"
        title="My assignments"
        description="Inspections you are showing. Press Start when you meet the customer and End when you finish. Call them if anything changes; trips are under Transport."
      />
      {failed || !bookings ? (
        <ErrorState className="bg-background" />
      ) : bookings.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="No inspections assigned" description="New ones appear here and you'll get a notification." className="bg-background" />
      ) : (
        <BookingList bookings={bookings} />
      )}
      {inAreas.length > 0 && (
        <section className="mt-8 space-y-3">
          <div>
            <h2 className="font-display text-xl font-bold">Other bookings in your areas</h2>
            <p className="text-sm text-muted-foreground">Shown by a colleague. Useful if you need to cover for them.</p>
          </div>
          <BookingList bookings={inAreas} showAssistant />
        </section>
      )}
    </>
  );
}

function BookingList({ bookings, showAssistant = false }: { bookings: InspectionBooking[]; showAssistant?: boolean }) {
  return (
        <ul className="divide-y rounded-lg border bg-background shadow-card">
          {bookings.map((b) => (
            <li key={b.id} className="space-y-1 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  {formatInspectionDay(b.startsAt.slice(0, 10))} · {formatInspectionTime(b.startsAt)}–{formatInspectionTime(b.endsAt)}
                </span>
                <InspectionStatusBadge status={b.status} />
              </div>
              <p className="text-sm">
                <Link href={`/dashboard/inspections/${b.id}`} className="font-semibold hover:underline">
                  {tripTitle(b.property?.title ?? "Property removed", b.extraHomes.length)}
                </Link>
                <span className="text-muted-foreground">
                  {b.property?.address ? ` · ${b.property.address}` : ""}
                  {b.property?.district ? ` · ${b.property.district}` : ""}
                </span>
              </p>
              <p className="text-sm text-muted-foreground">
                {b.contactName},{" "}
                <a href={`tel:${b.contactPhone}`} className="underline">
                  {b.contactPhone}
                </a>{" "}
                · {b.type?.name} · {b.reference}
                {showAssistant && ` · ${b.assistant?.name ?? "not assigned"}`}
                {b.needsTransport && " · transport: see Transport"}
              </p>
              {b.extraHomes.length > 0 && (
                <ul className="text-sm text-muted-foreground">
                  {b.extraHomes.map((h) => (
                    <li key={h.id}>
                      {formatInspectionTime(h.startsAt)} · {h.title ?? "Listing no longer online"}
                      {h.address ? ` · ${h.address}` : ""}
                    </li>
                  ))}
                </ul>
              )}
              {!showAssistant && b.status === "confirmed" && (
                <div className="pt-2">
                  <RunInspection booking={b} />
                </div>
              )}
            </li>
          ))}
        </ul>
  );
}
