import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarCheck, Car, MapPin, MessageSquare, ShieldCheck, User } from "lucide-react";
import { rankAssistants, type RankedAssistant } from "@/algorithms/assignment";
import { AssistantSuggestions } from "@/frontend/components/inspections/assistant-suggestions";
import { BookingSteps, bookingStepsFor } from "@/frontend/components/inspections/booking-steps";
import { CancelButton, HoldCountdown, PayButton, RescheduleControl } from "@/frontend/components/inspections/booking-actions";
import { InspectionStatusBadge, PaymentBadge } from "@/frontend/components/inspections/status-badge";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { formatNaira } from "@/shared/format";
import { formatInspectionDate, formatInspectionTime } from "@/shared/inspections/format";
import { getAssistantOptions, getInspection, getInspectionEvents, getInspectionSettings } from "@/backend/inspections/queries";
import { ATTENTION_LABELS, PAYMENT_LABELS, STATUS_LABELS, type InspectionEvent } from "@/shared/inspections/types";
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
  const future = new Date(booking.startsAt).getTime() > Date.now();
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

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {stepThree && <BookingSteps steps={bookingStepsFor(!booking.needsTransport && /video|virtual/i.test(booking.type?.name ?? ""))} current="Confirm" />}
      <div className="space-y-2">
        <Link href={isAdmin ? "/dashboard/operations" : "/dashboard/inspections"} className="text-sm font-semibold text-primary-ink hover:underline">
          ← {isAdmin ? "Operations" : "My inspections"}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <InspectionStatusBadge status={booking.status} />
          <PaymentBadge status={booking.paymentStatus} />
          <span className="text-sm text-muted-foreground">{booking.reference}</span>
        </div>
        <h1 className="font-display text-2xl font-extrabold sm:text-3xl">{booking.property?.title ?? "Inspection"}</h1>
      </div>

      {payment && PAYMENT_OUTCOME[payment] && (
        <p role="status" className="rounded-md bg-muted px-4 py-3 text-sm font-medium">
          {PAYMENT_OUTCOME[payment]}
        </p>
      )}
      {booking.status === "confirmed" && booking.totalPrice > 0 && ["unpaid", "pending"].includes(booking.paymentStatus) && (
        <p className="rounded-md bg-muted px-4 py-3 text-sm">
          Your inspection is confirmed. The OCHWORLD team will contact you to arrange payment of {formatNaira(booking.totalPrice)}.
        </p>
      )}
      {booking.needsAttention && (
        <p className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {ATTENTION_LABELS[booking.needsAttention] ?? booking.needsAttention}
        </p>
      )}

      {holdLive && (
        <section className="grid gap-4 sm:grid-cols-[1fr_17rem]">
          <div className="panel space-y-4 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary-ink">Lock your viewing time</p>
                <h2 className="text-lg font-bold">Your time is held</h2>
                <p className="text-sm text-muted-foreground">
                  {booking.totalPrice === 0 || payLater ? "Confirm" : "Pay"} before the timer ends, or the time is released for others.
                </p>
              </div>
              <span className="rounded-full bg-primary/20 px-3 py-1 text-primary-ink">
                <HoldCountdown until={booking.holdExpiresAt!} />
              </span>
            </div>
            <PayButton bookingId={booking.id} total={booking.totalPrice} payLater={payLater} />
            <p className="flex gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="size-4 shrink-0 text-primary-ink" aria-hidden="true" />
              {payLater
                ? `Online payment isn't available yet. Confirm now and the OCHWORLD team will contact you to arrange payment of ${formatNaira(booking.totalPrice)} before the inspection.`
                : "You pay on Paystack's secure page by card, bank transfer or the other options it offers. OCHWORLD never sees your card details."}
            </p>
          </div>
          <div className="space-y-3 rounded-2xl bg-black p-5 text-white shadow-card">
            <p className="text-sm font-semibold text-brand-gold">
              {formatInspectionDate(booking.startsAt)} · {formatInspectionTime(booking.startsAt)}
            </p>
            <p className="font-display font-extrabold">{booking.property?.title ?? "Inspection"}</p>
            <dl className="space-y-1.5 border-t border-white/15 pt-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-white/70">{booking.type?.name ?? "Inspection"}</dt>
                <dd>{booking.inspectionPrice === 0 ? "Free" : formatNaira(booking.inspectionPrice)}</dd>
              </div>
              {booking.needsTransport && (
                <div className="flex justify-between gap-3">
                  <dt className="text-white/70">Ride{transport ? ` (${transport.categoryName})` : ""}</dt>
                  <dd>{formatNaira(booking.transportPrice)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 border-t border-white/15 pt-2 text-base font-bold">
                <dt>Total</dt>
                <dd className="text-brand-gold">{booking.totalPrice === 0 ? "Free" : formatNaira(booking.totalPrice)}</dd>
              </div>
            </dl>
          </div>
        </section>
      )}
      {booking.status === "expired" && booking.paymentStatus !== "paid" && (
        <p className="rounded-md bg-muted px-4 py-3 text-sm">
          This hold ran out before it was {booking.totalPrice === 0 ? "confirmed" : "paid"}, so the time was released.{" "}
          {booking.property && (
            <Link href={`/properties/${booking.property.slug}/inspect`} className="font-semibold underline">
              Choose a time again
            </Link>
          )}
        </p>
      )}

      <section className="panel grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
        <Detail icon={CalendarCheck} label="When">
          {formatInspectionDate(booking.startsAt)}
          <br />
          {formatInspectionTime(booking.startsAt)} – {formatInspectionTime(booking.endsAt)} (Abuja time)
        </Detail>
        <Detail icon={MapPin} label="Where">
          {[booking.property?.address, booking.property?.district, "Abuja"].filter(Boolean).join(", ")}
          {booking.property && (
            <>
              <br />
              <Link href={`/properties/${booking.property.slug}`} className="text-sm font-semibold text-primary-ink hover:underline">
                View listing
              </Link>
            </>
          )}
        </Detail>
        <Detail icon={User} label="Property assistant">
          {booking.status === "confirmed" || isAdmin
            ? (booking.assistant?.name ?? "Being assigned")
            : "Assigned when your booking is confirmed"}
          {isAdmin && booking.assistant?.phone && <span className="block text-sm text-muted-foreground">{booking.assistant.phone}</span>}
        </Detail>
        <Detail icon={Car} label="Transport">
          {!booking.needsTransport ? (
            "Not needed"
          ) : transport ? (
            <>
              {transport.categoryName} for {transport.passengers} · {TRANSPORT_STATUS_LABELS[transport.status]}
              <span className="block text-sm text-muted-foreground">Pickup: {transport.pickupDetails}</span>
              {transport.driverName && ["arranged", "en_route"].includes(transport.status) && (
                <span className="block text-sm">
                  Driver: {transport.driverName}, <a href={`tel:${transport.driverPhone}`} className="font-semibold underline">{transport.driverPhone}</a>
                  {transport.vehicleDetails && ` · ${transport.vehicleDetails}`}
                </span>
              )}
              {transport.note && ["arranged", "en_route"].includes(transport.status) && (
                <span className="block text-sm text-muted-foreground">{transport.note}</span>
              )}
              <span className="block text-sm text-muted-foreground">
                {TRANSPORT_STATUS_HELP[transport.status]}
                {transport.refundStatus === "due" && " The transport part will be refunded."}
                {transport.refundStatus === "refunded" && " The transport part was refunded."}
              </span>
              {isAdmin && booking.vehicle && <span className="block text-sm text-muted-foreground">Company vehicle: {booking.vehicle.name}</span>}
            </>
          ) : isCustomer ? (
            <>Pickup: {booking.pickupDetails}</>
          ) : (
            "Requested (pickup details are private)"
          )}
        </Detail>
        {booking.customerNote && (
          <div className="sm:col-span-2">
            <Detail icon={MessageSquare} label={booking.customerId === account.userId ? "Your note for the visit" : "Customer's note"}>
              {booking.customerNote}
            </Detail>
          </div>
        )}
        <dl className="space-y-1 border-t pt-4 text-sm sm:col-span-2">
          <Price label={booking.type?.name ?? "Inspection"} value={booking.inspectionPrice} />
          {booking.needsTransport && <Price label="Transport" value={booking.transportPrice} />}
          <div className="flex justify-between border-t pt-2 font-bold">
            <dt>Total</dt>
            <dd>{booking.totalPrice === 0 ? "Free" : formatNaira(booking.totalPrice)}</dd>
          </div>
          <p className="pt-1 text-xs text-muted-foreground">
            Booked for {booking.contactName}, {booking.contactPhone}
            {isAdmin && booking.contactEmail ? `, ${booking.contactEmail}` : ""}.
          </p>
        </dl>
      </section>

      {isCustomer && (canChange || ["held", "confirmed"].includes(booking.status) || (booking.status === "expired" && booking.paymentStatus === "paid")) && (
        <section className="panel space-y-3 p-5 sm:p-6">
          <h2 className="font-bold">Change or cancel</h2>
          {canChange && booking.property && booking.type && (
            <RescheduleControl
              bookingId={booking.id}
              propertyId={booking.property.id}
              typeId={booking.type.id}
              needsTransport={booking.needsTransport}
            />
          )}
          {booking.status === "confirmed" && insideCutoff && !isAdmin && (
            <p className="text-sm text-muted-foreground">
              It&apos;s less than {cutoffHours} hours to your inspection, so it can&apos;t be moved online. Please contact OCHWORLD.
            </p>
          )}
          {future && (
            <CancelButton
              bookingId={booking.id}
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
        <section className="panel space-y-3 p-5 sm:p-6">
          <h2 className="font-bold">History</h2>
          <ol className="space-y-2 text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-2 border-b pb-2 last:border-0">
                <span>{describeEvent(e)}</span>
                <time className="text-muted-foreground" dateTime={e.createdAt}>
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
    case "vehicle":
      return "Vehicle assigned";
    case "transport":
      return `Transport: ${TRANSPORT_STATUS_LABELS[d.to as keyof typeof TRANSPORT_STATUS_LABELS] ?? d.to}`;
    case "transport_refunded":
      return "Transport part refunded";
    default:
      return e.event;
  }
}

function Detail({ icon: Icon, label, children }: { icon: typeof MapPin; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-primary-ink">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
        <div className="font-medium">{children}</div>
      </div>
    </div>
  );
}

function Price({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{value === 0 ? "Free" : formatNaira(value)}</dd>
    </div>
  );
}
