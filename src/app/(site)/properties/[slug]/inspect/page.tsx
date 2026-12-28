import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarCheck } from "lucide-react";
import { BookingSteps, bookingStepsFor } from "@/frontend/components/inspections/booking-steps";
import { InspectionWizard } from "@/frontend/components/inspections/inspection-wizard";
import { buttonVariants } from "@/frontend/components/ui/button";
import { getViewer } from "@/backend/auth/viewer";
import { getInspectionSettings, getInspectionTypes, getMyInspections, getPublicSpots } from "@/backend/inspections/queries";
import { mapsBrowserKey } from "@/backend/integrations/google-embed";
import { getPropertyBySlug, getSimilarProperties } from "@/backend/properties/queries";
import { formatInspectionDate, formatInspectionTime } from "@/shared/inspections/format";
import { bookingForHome } from "@/shared/inspections/homes";
import type { InspectionBooking } from "@/shared/inspections/types";
import { getPickupEstimates, getTransportTypes, type PickupEstimate } from "@/backend/transport/queries";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ mode?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const property = await getPropertyBySlug((await params).slug).catch(() => null);
  return { title: property ? `Schedule an inspection: ${property.title}` : "Schedule an inspection", robots: { index: false } };
}

/** Booking an inspection: one short form, then a summary. The last step (Confirm) is the held booking's page. */
export default async function InspectPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { mode } = await searchParams;
  const property = await getPropertyBySlug(slug);
  if (!property) notFound();

  const viewer = await getViewer();
  const setup = await Promise.all([
    getInspectionTypes(),
    getInspectionSettings(),
    getTransportTypes().catch((error) => {
      console.error(error);
      return null;
    }),
    getPickupEstimates(property.districtSlug).catch((error): PickupEstimate[] => {
      console.error(error);
      return [];
    }),
  ]).catch((error) => {
    console.error(error);
    return null;
  });

  // One booking per home at a time (owner, 28 Dec 2026): show the first one instead of the form.
  const mine = viewer
    ? await getMyInspections(viewer.id).catch((error): InspectionBooking[] => {
        console.error(error);
        return [];
      })
    : [];
  const booked = bookingForHome(mine, property.id);

  // Other homes for the same trip, only while the super admin offers it.
  const nearbyHomes =
    viewer && !booked && setup && setup[1].extraHomesPricing !== "off"
      ? await getSimilarProperties(property.districtSlug, property.id, 40)
          .then((homes) => homes.filter((h) => !bookingForHome(mine, h.id)))
          .catch((error) => {
            console.error(error);
            return [];
          })
      : [];

  // Where the home is on the booking map: its approximate public pin, or the middle of its area.
  const spot = viewer && !booked && setup
    ? await getPublicSpots([property.id])
        .then((spots) => spots.get(property.id))
        .catch((error) => {
          console.error(error);
          return undefined;
        })
    : undefined;

  const back = (
    <Link href={`/properties/${property.slug}`} className="inline-flex items-center gap-1 text-sm font-semibold text-primary-ink hover:underline">
      <ArrowLeft className="size-4" aria-hidden="true" /> Back to the listing
    </Link>
  );

  return (
    <main className="mx-auto max-w-xl space-y-6 px-4 py-8 sm:px-0 sm:py-10">
      {back}
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-extrabold sm:text-3xl">Schedule an inspection</h1>
        <p className="text-muted-foreground">
          {property.title} · {property.district}, Abuja
        </p>
      </div>

      {!setup || setup[0].length === 0 ? (
        <p className="panel p-6 text-sm text-muted-foreground">
          Inspections can&apos;t be booked online for this listing yet. Please call or WhatsApp OCHWORLD from the listing page.
        </p>
      ) : !viewer ? (
        <>
          <BookingSteps steps={bookingStepsFor(false)} current="Details" />
          <section className="panel flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary-ink">
                <CalendarCheck className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-bold">Sign in to book</h2>
                <p className="text-sm text-muted-foreground">Your booking, payment and the assistant&apos;s details are kept in your account.</p>
              </div>
            </div>
            <Link href={`/sign-in?next=${encodeURIComponent(`/properties/${property.slug}/inspect${mode === "virtual" ? "?mode=virtual" : ""}`)}`} className={buttonVariants()}>
              Sign in to continue
            </Link>
          </section>
        </>
      ) : booked ? (
        <section className="panel space-y-4 p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary-ink">
              <CalendarCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-bold">You&apos;ve already booked this home</h2>
              <p className="text-sm text-muted-foreground">
                {booked.status === "confirmed"
                  ? `Your inspection is on ${formatInspectionDate(booked.startsAt)}, ${formatInspectionTime(booked.startsAt)}.`
                  : "You've paid for an inspection that still needs a new time."}{" "}
                You can change the time or cancel it. To book again, cancel it first.
              </p>
            </div>
          </div>
          <Link href={`/dashboard/inspections/${booked.id}`} className={buttonVariants()}>
            Open my booking
          </Link>
        </section>
      ) : (
        <InspectionWizard
          property={{
            id: property.id,
            slug: property.slug,
            title: property.title,
            districtSlug: property.districtSlug,
            districtName: property.district,
            image: property.images[0],
          }}
          types={setup[0]}
          initialMode={mode === "virtual" ? "virtual" : "physical"}
          transportTypes={setup[2] ?? []}
          pickupAreas={setup[3]}
          mapKey={mapsBrowserKey()}
          spot={spot}
          holdMinutes={setup[1].holdMinutes}
          nearbyHomes={nearbyHomes}
          tripRules={setup[1]}
          payLater={!setup[1].onlinePaymentRequired}
          defaultName={viewer.name}
          email={viewer.email}
        />
      )}
    </main>
  );
}
