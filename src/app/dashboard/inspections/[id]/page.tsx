import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarCheck, Car, Home, Map as MapIcon, MapPin, MessageSquare, Phone, ShieldCheck, User, Video } from "lucide-react";
import { rankAssistants, type RankedAssistant } from "@/algorithms/assignment";
import { AssistantSuggestions } from "@/frontend/components/inspections/assistant-suggestions";
import { BookingMap } from "@/frontend/components/inspections/booking-map";
import { BookingSteps, bookingStepsFor } from "@/frontend/components/inspections/booking-steps";
import { CancelButton, HoldCountdown, PayButton, RescheduleControl } from "@/frontend/components/inspections/booking-actions";
import { RateAgent } from "@/frontend/components/inspections/rate-agent";
import { RunInspection } from "@/frontend/components/inspections/run-inspection";
import { InspectionStatusBadge, PaymentBadge } from "@/frontend/components/inspections/status-badge";
import { VideoLinkForm } from "@/frontend/components/inspections/video-link-form";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { formatNaira } from "@/shared/format";
import { formatInspectionDate, formatInspectionTime } from "@/shared/inspections/format";
import { canRunInspection, getAssistantOptions, getBookingMap, getInspection, getInspectionEvents, getInspectionSettings, getInspectionVideo, getMyRating } from "@/backend/inspections/queries";
import { ATTENTION_LABELS, PAYMENT_LABELS, STATUS_LABELS, type InspectionEvent } from "@/shared/inspections/types";
import { mapsBrowserKey } from "@/backend/integrations/google-embed";
import { spotUrl } from "@/shared/inspections/route";
import { getTransportForBooking } from "@/backend/transport/queries";
import { TRANSPORT_STATUS_HELP, TRANSPORT_STATUS_LABELS, type TransportRequest } from "@/shared/transport";

export const metadata: Metadata = { title: "Inspection" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ payment?: string }> };

const PAYMENT_OUTCOME: Record<string, string> = {
  confirmed: "Payment received: your inspection is confirmed.",
  duplicate: "Payment received: your inspection is confirmed.",
  already_paid: "This booking was already paid. If you were charged twice, the OCHWORLD team will refund you.",
  underpaid: "The amount paid was less than the total. The OCHWORLD team will contact you.",
  paid_needs_new_time:
    "Payment received, but your hold ran out and the time was taken meanwhile. Please choose a new time below, or cancel for a refund.",
  refund_due: "This booking was cancelled before the payment arrived. You'll be refunded.",
};

/** One booking: hold countdown and payment, then details, changes and history. */
export default async function InspectionPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { payment } = await searchParams;
  const account = await requireOnboardedAccount(`/dashboard/inspections/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [booking, events, settings, transport] = await Promise.all([
    getInspection(id),
    getInspectionEvents(id).catch((): InspectionEvent[] => []),
    getInspectionSettings().catch(() => null),
    // Only the customer, the booking's assistant and the team can see this (RLS).
    getTransportForBooking(id).catch((error): TransportRequest | null => {
      console.error(error);
      return null;
    }),
  ]);
  if (!booking) notFound();

  const isAdmin = account.isPlatformAdmin;
  // The team sees assistants ranked for this booking (migration 24; null before it).
  let suggestions: RankedAssistant[] | null = null;
  if (isAdmin && ["held", "confirmed"].includes(booking.status)) {
    const options = await getAssistantOptions(booking.id).catch((error) => {
      console.error(error);
      return null;
    });
    suggestions = options && rankAssistants(options);
  }
  // Agencies can see bookings on their listings, but only the customer or the OCHWORLD team can change them.
  const isCustomer = booking.customerId === account.userId || isAdmin;
  const running = Boolean(booking.startedAt) && booking.status === "confirmed";
  const future = new Date(booking.startsAt).getTime() > Date.now() && (!running || isAdmin);
  const cutoffHours = settings?.cancellationCutoffHours ?? 24;
  const insideCutoff = new Date(booking.startsAt).getTime() < Date.now() + cutoffHours * 3_600_000;
  const payLater = !(settings?.onlinePaymentRequired ?? false) && booking.totalPrice > 0;
  const holdLive = booking.status === "held" && booking.holdExpiresAt && new Date(booking.holdExpiresAt).getTime() > Date.now();
  const canChange =
    future &&
    booking.property &&
    booking.type &&
    ((booking.status === "confirmed" && (isAdmin || !insideCutoff)) || (booking.status === "expired" && booking.paymentStatus === "paid"));

  // Last step of the booking flow ("Confirm"): the customer's own held booking.
  const stepThree = holdLive && booking.customerId === account.userId;

  const virtual = /video|virtual/i.test(booking.type?.name ?? "");
  const video = virtual ? await getInspectionVideo(booking.id) : null;
  // Virtual inspections have no trip, so no map.
  const map = !virtual && ["held", "confirmed"].includes(booking.status) ? await getBookingMap(booking) : null;
  const callOpen = ["held", "confirmed"].includes(booking.status) && new Date(booking.endsAt).getTime() > Date.now();
  const when = `${formatInspectionDate(booking.startsAt)}, ${formatInspectionTime(booking.startsAt)} – ${formatInspectionTime(booking.endsAt)}`;
  const fee = (n: number) => (n === 0 ? "Free" : formatNaira(n));
  const canRun = booking.status === "confirmed" && (await canRunInspection(booking.id));
  const canRate = booking.status === "completed" && booking.customerId === account.userId && booking.assistant;
  const rating = canRate ? await getMyRating(booking.id) : undefined;
  const homes = booking.extraHomes;
  const showChanges =
    isCustomer && (!running || isAdmin) && (canChange || ["held", "confirmed"].includes(booking.status) || (booking.status === "expired" && booking.paymentStatus === "paid"));

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {stepThree && <BookingSteps steps={bookingStepsFor(virtual)} current="Confirm" />}
      <Link
        href={isAdmin ? "/dashboard/operations" : "/dashboard/inspections"}
        className="inline-flex items-center gap-1 text-sm font-semibold text-primary-ink hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> {isAdmin ? "Operations" : "My inspections"}
      </Link>

      {payment && PAYMENT_OUTCOME[payment] && (
        <p role="status" className="rounded-2xl bg-success/10 px-4 py-3 text-sm font-medium">
          {PAYMENT_OUTCOME[payment]}
        </p>
      )}
      {booking.status === "confirmed" && booking.totalPrice > 0 && ["unpaid", "pending"].includes(booking.paymentStatus) && (
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm">
          Your inspection is confirmed. The OCHWORLD team will contact you to arrange payment of {formatNaira(booking.totalPrice)}.
        </p>
      )}
      {!isAdmin && booking.status === "cancelled" && ["refund_due", "refunded"].includes(booking.paymentStatus) && (
        <p role="status" className="rounded-2xl bg-muted px-4 py-3 text-sm">
          {booking.paymentStatus === "refunded"
            ? "Your refund has been made. Your bank may take a few days to show it."
            : booking.needsAttention === "late_cancellation_refund_check"
              ? "Refund requested. You cancelled close to the inspection, so the OCHWORLD team is reviewing it under the cancellation policy."
              : "Refund requested. The OCHWORLD team will send it to the card or account you paid with."}
        </p>
      )}
      {/* The customer reads the refund lines above, not the team's own notes. */}
      {booking.needsAttention && (isAdmin || !["refund_due", "late_cancellation_refund_check"].includes(booking.needsAttention)) && (
        <p className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {ATTENTION_LABELS[booking.needsAttention] ?? booking.needsAttention}
        </p>
      )}
      {booking.status === "expired" && booking.paymentStatus !== "paid" && (
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm">
          This hold ran out before it was {booking.totalPrice === 0 ? "confirmed" : "paid"}, so the time was released.{" "}
          {booking.property && (
            <Link href={`/properties/${booking.property.slug}/inspect`} className="font-semibold underline">
              Choose a time again
            </Link>
          )}
        </p>
      )}

      {canRun && (
        <section className="panel space-y-2 p-5 sm:p-6" aria-label="Run this inspection">
          <h2 className="font-bold">For the agent</h2>
          <RunInspection booking={booking} />
        </section>
      )}
      {running && !canRun && (
        <p role="status" className="rounded-2xl bg-success/10 px-4 py-3 text-sm font-medium">
          Your inspection started at {formatInspectionTime(booking.startedAt!)}.
        </p>
      )}
      {canRate && rating !== undefined && (
        <section className="panel p-5 sm:p-6">
          <RateAgent bookingId={booking.id} agent={booking.assistant!.name} rating={rating} />
        </section>
      )}

      <section className="panel overflow-hidden" aria-labelledby="booking-title">
        <div className="space-y-5 p-5 sm:p-7">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h1 id="booking-title" className="font-display text-2xl font-extrabold">
              {stepThree ? "Secure your booking" : "Your booking"}
            </h1>
            <span className="whitespace-nowrap text-xs text-muted-foreground">Ref. {booking.reference}</span>
          </div>

          <div className="flex gap-4">
            <div className="relative size-24 shrink-0 overflow-hidden rounded-2xl bg-muted sm:size-28">
              {booking.property?.image ? (
                <Image src={booking.property.image.url} alt={booking.property.image.alt} fill sizes="112px" className="object-cover" />
              ) : (
                <span className="grid size-full place-items-center text-muted-foreground">
                  <Home className="size-8" aria-hidden="true" />
                </span>
              )}
            </div>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <InspectionStatusBadge status={booking.status} />
                <PaymentBadge status={booking.paymentStatus} />
              </div>
              <p className="font-display text-lg font-bold leading-snug">{booking.property?.title ?? "Inspection"}</p>
              <p className="text-sm text-muted-foreground">
                <span className="font-semibold text-primary-ink">● {booking.type?.name ?? "Inspection"}</span>
                {booking.property?.district && ` · ${booking.property.district}, Abuja`}
              </p>
            </div>
          </div>

          {holdLive && (
            <div className="flex items-center justify-between gap-4 rounded-2xl bg-primary/15 px-4 py-3">
              <div>
                <p className="font-semibold">Your time is held</p>
                <p className="text-xs text-muted-foreground">
                  {booking.totalPrice === 0 || payLater ? "Confirm" : "Pay"} before the timer ends, or it&apos;s released for others.
                </p>
              </div>
              <span className="text-primary-ink">
                <HoldCountdown until={booking.holdExpiresAt!} />
              </span>
            </div>
          )}

          <dl className="divide-y border-y">
            <Row icon={CalendarCheck} label="When" detail="Abuja time">
              {when}
            </Row>
            <Row icon={virtual ? Video : MapPin} label={virtual ? "How" : "Where"}>
              {virtual ? "Live video call with an OCHWORLD property assistant" : [booking.property?.address, booking.property?.district, "Abuja"].filter(Boolean).join(", ")}
              {virtual && callOpen && video?.link && (
                <a
                  href={video.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90"
                >
                  <Video className="size-4" aria-hidden="true" /> Join video call
                </a>
              )}
              {virtual && callOpen && !video?.link && (
                <span className="mt-1 block text-sm text-muted-foreground">
                  Your property assistant will WhatsApp video call you on {booking.contactPhone} at the booked time. If they send a call
                  link instead, it appears here and in your email.
                </span>
              )}
              {virtual && callOpen && video?.canEdit && <VideoLinkForm bookingId={booking.id} current={video.link} />}
              {booking.property && (
                <Link href={`/properties/${booking.property.slug}`} className="mt-0.5 block text-sm font-semibold text-primary-ink hover:underline">
                  View listing
                </Link>
              )}
            </Row>
            {map && map.homes.length > 0 && (
              <Row icon={MapIcon} label="Map">
                <BookingMap googleKey={mapsBrowserKey()} homes={map.homes} pickup={map.pickup} confirmed={booking.status === "confirmed"} />
              </Row>
            )}
            {homes.length > 0 && (
              <Row icon={Home} label={`Homes on this trip (${homes.length + 1})`}>
                <ol className="mt-1 space-y-1.5">
                  {[{ id: "first", title: booking.property?.title, slug: booking.property?.slug, address: booking.property?.address, startsAt: booking.startsAt }, ...homes].map((h, i) => (
                    <li key={h.id}>
                      <span className="font-semibold">{formatInspectionTime(h.startsAt)}</span> · {i + 1}.{" "}
                      {h.slug ? (
                        <Link href={`/properties/${h.slug}`} className="font-semibold text-primary-ink hover:underline">
                          {h.title}
                        </Link>
                      ) : (
                        "A listing that is no longer online"
                      )}
                      {h.address && <span className="block text-xs text-muted-foreground">{h.address}</span>}
                    </li>
                  ))}
                </ol>
              </Row>
            )}
            <Row icon={User} label="Property assistant">
              {booking.status === "confirmed" || isAdmin ? (booking.assistant?.name ?? "Being assigned") : "Assigned when your booking is confirmed"}
              {isAdmin && booking.assistant?.phone && <span className="block text-sm text-muted-foreground">{booking.assistant.phone}</span>}
            </Row>
            {!virtual && (
              <Row icon={Car} label="Ride">
                {!booking.needsTransport ? (
                  "Your own way"
                ) : transport ? (
                  <>
                    {transport.categoryName}
                    {transport.passengers > 1 ? ` for ${transport.passengers}` : ""} · {TRANSPORT_STATUS_LABELS[transport.status]}
                    <span className="block text-sm text-muted-foreground">Pickup: {transport.pickupDetails}</span>
                    {map?.pickup && (
                      <a href={spotUrl(map.pickup)} target="_blank" rel="noopener noreferrer" className="block text-sm font-semibold text-primary-ink hover:underline">
                        Open the pickup spot on a map
                      </a>
                    )}
                    {transport.driverName && ["arranged", "en_route"].includes(transport.status) && (
                      <span className="block text-sm">
                        Driver: {transport.driverName},{" "}
                        <a href={`tel:${transport.driverPhone}`} className="font-semibold underline">
                          {transport.driverPhone}
                        </a>
                        {transport.vehicleDetails && ` · ${transport.vehicleDetails}`}
                      </span>
                    )}
                    {transport.note && ["arranged", "en_route"].includes(transport.status) && (
                      <span className="block text-sm text-muted-foreground">{transport.note}</span>
                    )}
                    <span className="block text-xs text-muted-foreground">
                      {TRANSPORT_STATUS_HELP[transport.status]}
                      {transport.refundStatus === "due" && " The transport part will be refunded."}
                      {transport.refundStatus === "refunded" && " The transport part was refunded."}
                    </span>
                    {isAdmin && booking.vehicle && <span className="block text-xs text-muted-foreground">Company vehicle: {booking.vehicle.name}</span>}
                  </>
                ) : isCustomer ? (
                  <>Pickup: {booking.pickupDetails}</>
                ) : (
                  "Requested (pickup details are private)"
                )}
              </Row>
            )}
            {booking.customerNote && (
              <Row icon={MessageSquare} label={booking.customerId === account.userId ? "Your note" : "Customer's note"}>
                {booking.customerNote}
              </Row>
            )}
            <Row icon={Phone} label="Booked for">
              {booking.contactName}, {booking.contactPhone}
              {isAdmin && booking.contactEmail ? `, ${booking.contactEmail}` : ""}
            </Row>
          </dl>

          <div className="space-y-2">
            <h2 className="font-semibold">Price details</h2>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">{booking.type?.name ?? "Inspection"}</span>
              <span>{fee(booking.inspectionPrice - booking.extraHomesPrice)}</span>
            </div>
            {homes.length > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  {homes.length} more {homes.length === 1 ? "home" : "homes"}
                </span>
                <span>{booking.extraHomesPrice === 0 ? "Included" : formatNaira(booking.extraHomesPrice)}</span>
              </div>
            )}
            {booking.needsTransport && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Ride</span>
                <span>{booking.transportPrice === 0 ? "Included" : formatNaira(booking.transportPrice)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t pt-3">
              <span className="font-display text-lg font-bold">Total</span>
              <span className="font-display text-2xl font-extrabold">{fee(booking.totalPrice)}</span>
            </div>
          </div>
        </div>

        {holdLive && (
          <div className="space-y-2 bg-foreground p-4 text-background sm:p-5">
            <PayButton bookingId={booking.id} total={booking.totalPrice} payLater={payLater} />
            <p className="flex justify-center gap-2 text-center text-xs text-background/75">
              <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
              {payLater
                ? `Online payment isn't available yet. Confirm now and the OCHWORLD team will contact you to arrange payment of ${formatNaira(booking.totalPrice)} before the inspection.`
                : booking.totalPrice === 0
                  ? "Nothing to pay."
                  : "You pay on Paystack's secure page. OCHWORLD never sees your card details."}
            </p>
          </div>
        )}
      </section>

      {showChanges && (
        <section className="panel space-y-3 p-5 sm:p-6">
          <h2 className="font-bold">Change or cancel</h2>
          {canChange && booking.property && booking.type && (
            <RescheduleControl bookingId={booking.id} propertyId={booking.property.id} typeId={booking.type.id} needsTransport={booking.needsTransport} extraHomeIds={homes.map((h) => h.id)} />
          )}
          {booking.status === "confirmed" && insideCutoff && !isAdmin && (
            <p className="text-sm text-muted-foreground">
              It&apos;s less than {cutoffHours} hours to your inspection, so it can&apos;t be moved online. Please contact OCHWORLD.
            </p>
          )}
          {future && (
            <CancelButton
              bookingId={booking.id}
              paid={booking.paymentStatus === "paid"}
              warning={
                booking.paymentStatus === "paid"
                  ? insideCutoff && !isAdmin
                    ? `You're cancelling less than ${cutoffHours} hours before. The OCHWORLD team will decide on a refund under the cancellation policy.`
                    : "You'll be refunded to the card or account you paid with."
                  : undefined
              }
            />
          )}
        </section>
      )}

      {suggestions && suggestions.length > 0 && (
        <section className="panel space-y-3 p-5 sm:p-6">
          <div>
            <h2 className="font-bold">Property assistants</h2>
            <p className="text-sm text-muted-foreground">Ranked by area, drive from their previous job, waiting time and how busy their day is.</p>
          </div>
          <AssistantSuggestions bookingId={booking.id} ranked={suggestions} canAssign={future} />
        </section>
      )}

      {events.length > 0 && (
        <section className="panel space-y-4 p-5 sm:p-6">
          <h2 className="font-bold">History</h2>
          <ol className="relative space-y-4 border-l-2 border-muted pl-5">
            {/* "attention" entries are team notes (e.g. a refund to check), not for this list. */}
            {events.filter((e) => e.event !== "attention").map((e) => (
              <li key={e.id} className="relative">
                <span aria-hidden="true" className="absolute -left-[1.6rem] top-1.5 size-2.5 rounded-full bg-primary ring-4 ring-card" />
                <p className="text-sm font-semibold">{describeEvent(e)}</p>
                <time className="text-xs text-muted-foreground" dateTime={e.createdAt}>
                  {formatInspectionDate(e.createdAt)}, {formatInspectionTime(e.createdAt)}
                </time>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function describeEvent(e: InspectionEvent): string {
  const d = e.details as Record<string, string>;
  switch (e.event) {
    case "created":
      return "Time held";
    case "status":
      return `Status: ${STATUS_LABELS[d.to as keyof typeof STATUS_LABELS] ?? d.to}`;
    case "rescheduled":
      return `Moved to ${formatInspectionDate(d.to)}, ${formatInspectionTime(d.to)}`;
    case "payment":
      return `Payment: ${PAYMENT_LABELS[d.to as keyof typeof PAYMENT_LABELS] ?? d.to}`;
    case "assistant":
      return "Property assistant assigned";
    case "started":
      return "Inspection started";
    case "ended":
      return "Inspection ended";
    case "vehicle":
      return "Vehicle assigned";
    case "transport":
      return `Transport: ${TRANSPORT_STATUS_LABELS[d.to as keyof typeof TRANSPORT_STATUS_LABELS] ?? d.to}`;
    case "transport_refunded":
      return "Transport part refunded";
    case "video_link":
      return d.set ? "Video call link sent" : "Video call link removed";
    default:
      return e.event;
  }
}

function Row({ icon: Icon, label, detail, children }: { icon: typeof MapPin; label: string; detail?: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-3.5">
      <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="font-semibold">{label}</dt>
        <dd className="text-sm">{children}</dd>
        {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
      </div>
    </div>
  );
}
