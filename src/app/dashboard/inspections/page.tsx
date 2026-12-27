import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CalendarCheck, ChevronRight } from "lucide-react";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { InspectionStatusBadge, PaymentBadge } from "@/frontend/components/inspections/status-badge";
import { buttonVariants } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { formatNaira } from "@/shared/format";
import { formatInspectionWindow } from "@/shared/inspections/format";
import { getMyInspections } from "@/backend/inspections/queries";
import { tripTitle } from "@/shared/inspections/homes";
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
          description="Open any property and choose “Book an inspection” to visit it with a property assistant."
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

const monthFmt = new Intl.DateTimeFormat("en-NG", { month: "short", timeZone: "Africa/Lagos" });
const dayFmt = new Intl.DateTimeFormat("en-NG", { day: "numeric", timeZone: "Africa/Lagos" });

function BookingList({ title, bookings }: { title: string; bookings: InspectionBooking[] }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">{title}</h2>
      <ul className="space-y-3">
        {bookings.map((b) => {
          const start = new Date(b.startsAt);
          return (
            <li key={b.id}>
              <Link
                href={`/dashboard/inspections/${b.id}`}
                className="panel flex items-center gap-4 p-3 transition-colors hover:border-primary sm:p-4"
              >
                <div aria-hidden="true" className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-muted sm:size-24">
                  {b.property?.image ? (
                    <>
                      <Image src={b.property.image.url} alt="" fill sizes="96px" className="object-cover" />
                      <span className="absolute left-1.5 top-1.5 rounded-lg bg-background/95 px-1.5 py-0.5 text-center leading-none shadow-sm">
                        <span className="block font-display text-base font-extrabold">{dayFmt.format(start)}</span>
                        <span className="block text-[0.65rem] font-semibold uppercase text-muted-foreground">{monthFmt.format(start)}</span>
                      </span>
                    </>
                  ) : (
                    <span className="flex size-full flex-col items-center justify-center leading-none">
                      <span className="font-display text-2xl font-extrabold">{dayFmt.format(start)}</span>
                      <span className="mt-1 text-xs font-semibold uppercase text-muted-foreground">{monthFmt.format(start)}</span>
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <InspectionStatusBadge status={b.status} />
                    <PaymentBadge status={b.paymentStatus} />
                  </div>
                  <p className="truncate font-semibold">{tripTitle(b.property?.title ?? "Property removed", b.extraHomes.length)}</p>
                  <p className="text-sm text-muted-foreground">{formatInspectionWindow(b.startsAt, b.endsAt)}</p>
                  <p className="text-sm">
                    <span className="text-muted-foreground">{b.type?.name ?? "Inspection"} · </span>
                    <span className="font-semibold">{b.totalPrice === 0 ? "Free" : formatNaira(b.totalPrice)}</span>
                  </p>
                </div>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
