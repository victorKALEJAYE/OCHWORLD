import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { InspectionStatusBadge, PaymentBadge } from "@/frontend/components/inspections/status-badge";
import { buttonVariants } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { formatNaira } from "@/shared/format";
import { formatInspectionWindow } from "@/shared/inspections/format";
import { getMyInspections } from "@/backend/inspections/queries";
import type { InspectionBooking } from "@/shared/inspections/types";

export const metadata: Metadata = { title: "My inspections" };

type Props = { searchParams: Promise<{ payment?: string }> };

/** The customer's inspection bookings: upcoming first, then past. */
export default async function MyInspectionsPage({ searchParams }: Props) {
  const { payment } = await searchParams;
  const account = await requireOnboardedAccount("/dashboard/inspections");

  let bookings: InspectionBooking[] | null = null;
  try {
    bookings = await getMyInspections(account.userId);
  } catch (error) {
    console.error(error);
  }

  const now = Date.now();
  const upcoming = bookings?.filter((b) => new Date(b.endsAt).getTime() > now && ["held", "confirmed"].includes(b.status)) ?? [];
  const other = bookings?.filter((b) => !upcoming.includes(b)) ?? [];

  return (
    <>
      <DashboardPageHeader title="My inspections" description="Property visits you have booked with an OCHWORLD property assistant." />
      {payment && (
        <p role="status" className="rounded-md bg-muted px-4 py-3 text-sm">
          {payment === "error" || payment === "not_verified"
            ? "We couldn't confirm your payment yet. If you were charged, it will show here shortly; otherwise please try again."
            : "Payment received."}
        </p>
      )}
      {bookings === null ? (
        <ErrorState title="We couldn't load your inspections" description="Please refresh the page in a moment." />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="No inspections yet"
          description="Open any property and choose “Schedule an Inspection” to visit it with a property assistant."
          action={
            <Link href="/properties" className={buttonVariants()}>
              Browse properties
            </Link>
          }
        />
      ) : (
        <div className="space-y-8">
          {upcoming.length > 0 && <BookingList title="Upcoming" bookings={upcoming} />}
          {other.length > 0 && <BookingList title="Past and cancelled" bookings={other} />}
        </div>
      )}
    </>
  );
}

function BookingList({ title, bookings }: { title: string; bookings: InspectionBooking[] }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">{title}</h2>
      <ul className="space-y-3">
        {bookings.map((b) => (
          <li key={b.id}>
            <Link href={`/dashboard/inspections/${b.id}`} className="panel block p-4 transition-colors hover:border-primary sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <InspectionStatusBadge status={b.status} />
                <PaymentBadge status={b.paymentStatus} />
                <span className="ml-auto text-xs text-muted-foreground">{b.reference}</span>
              </div>
              <p className="mt-2 font-semibold">{b.property?.title ?? "Property removed"}</p>
              <p className="text-sm text-muted-foreground">{formatInspectionWindow(b.startsAt, b.endsAt)}</p>
              <p className="mt-1 text-sm font-semibold">{b.totalPrice === 0 ? "Free" : formatNaira(b.totalPrice)}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
