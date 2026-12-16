"use client";

import { useCallback, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, Car, Footprints, Loader2, MapPin, ShieldCheck, Video } from "lucide-react";
import { vehicleChoices } from "@/algorithms/transport-allocation";
import { BookingSteps } from "@/frontend/components/inspections/booking-steps";
import { SlotPicker } from "@/frontend/components/inspections/slot-picker";
import { Button } from "@/frontend/components/ui/button";
import { Input, fieldClasses } from "@/frontend/components/ui/input";
import { Select } from "@/frontend/components/ui/select";
import { holdInspection } from "@/backend/inspections/actions";
import type { PickupEstimate } from "@/backend/transport/queries";
import { formatNaira } from "@/shared/format";
import { formatInspectionDate, formatInspectionTime } from "@/shared/inspections/format";
import type { InspectionType } from "@/shared/inspections/types";
import type { TransportType } from "@/shared/transport";
import { cn } from "@/shared/utils";

type Props = {
  property: { id: string; slug: string; title: string; districtSlug: string; districtName: string };
  types: InspectionType[];
  /** Vehicle types on offer, each with its flat price. Empty: no ride option. */
  transportTypes: TransportType[];
  pickupAreas: PickupEstimate[];
  holdMinutes: number;
  /** Online payment switched off: confirm now, pay the OCHWORLD team later. */
  payLater: boolean;
  defaultName?: string;
  email?: string;
};

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`);
const isVideo = (t: InspectionType) => /video|virtual/i.test(`${t.slug} ${t.name}`);

/**
 * The 3-step booking from the owner's 15 Dec 2026 designs. Steps 1 (details)
 * and 2 (ride) write nothing; "Secure this time" asks the database to hold the
 * time (as before), then step 3 is the booking page with its timer and payment.
 * Every rule (free times, double booking, prices) stays in the database.
 */
export function InspectionWizard({ property, types, transportTypes, pickupAreas, holdMinutes, payLater, defaultName, email }: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const [visitors, setVisitors] = useState(1);
  const [startsAt, setStartsAt] = useState<string>();
  const offersRides = transportTypes.some((t) => t.isActive);
  const [needsRide, setNeedsRide] = useState(offersRides);
  const [pickupArea, setPickupArea] = useState("");
  const [pickup, setPickup] = useState("");
  const [chosenVehicle, setChosenVehicle] = useState<string>();
  const [name, setName] = useState(defaultName ?? "");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string>();
  const [refreshKey, setRefreshKey] = useState(0);
  // One key per attempt: a double click or resend returns the same booking.
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const [pending, startTransition] = useTransition();
  const onSlot = useCallback((v: string | undefined) => setStartsAt(v), []);

  const type = types.find((t) => t.id === typeId);
  if (!type) return null;
  const video = isVideo(type);
  const rideWanted = needsRide && offersRides && !video;
  const maxVisitors = Math.max(6, ...transportTypes.filter((t) => t.isActive).map((t) => t.seats));
  const choices = vehicleChoices(transportTypes, visitors);
  const vehicle = (choices.find((c) => c.type.id === chosenVehicle && c.fits) ?? choices.find((c) => c.recommended))?.type;
  const ridePrice = rideWanted && vehicle ? vehicle.priceNaira : 0;
  const total = type.price + ridePrice;
  const area = pickupAreas.find((a) => a.slug === pickupArea);
  const pickupText = [pickup.trim(), area && !pickup.toLowerCase().includes(area.name.toLowerCase()) ? area.name : ""].filter(Boolean).join(", ");

  function checkDetails(): boolean {
    const e: Record<string, string> = {};
    if (!startsAt) e.startsAt = "Choose a date and time";
    if (name.trim().length < 2) e.contactName = "Enter your name";
    if (!/^[+0-9 ()-]{7,20}$/.test(phone.trim())) e.contactPhone = "Enter a phone number (digits only)";
    if (rideWanted && pickupText.length < 3) e.pickup = "Tell us where to pick you up";
    if (note.length > 500) e.note = "Keep the note under 500 characters";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function next() {
    if (!checkDetails()) return;
    if (video || !offersRides) secure();
    else setStep(2);
  }

  function secure() {
    if (!startsAt) return;
    setMessage(undefined);
    startTransition(async () => {
      const res = await holdInspection({
        propertyId: property.id,
        typeId,
        startsAt,
        needsTransport: rideWanted,
        pickup: rideWanted ? pickupText : undefined,
        transportTypeId: rideWanted && vehicle?.id ? vehicle.id : undefined,
        passengers: rideWanted ? visitors : undefined,
        contactName: name,
        contactPhone: phone,
        idempotencyKey,
        note: note.trim() || undefined,
      });
      // Only reached on failure (success opens step 3, the booking).
      setMessage(res.message);
      setErrors(res.fieldErrors ?? {});
      if (res.fieldErrors) {
        setStep(1);
      } else {
        // The time was taken meanwhile: back to step 1 with fresh times.
        setStartsAt(undefined);
        setRefreshKey((k) => k + 1);
        setIdempotencyKey(newKey());
        setStep(1);
      }
    });
  }

  const summary = (
    <aside className="space-y-4 rounded-2xl bg-black p-5 text-white shadow-card sm:p-6">
      <div>
        <p className="text-sm font-semibold text-brand-gold">{startsAt ? `${formatInspectionDate(startsAt)} · ${formatInspectionTime(startsAt)}` : "Choose a time"}</p>
        <h2 className="font-display text-lg font-extrabold">{property.title}</h2>
        <p className="text-sm text-white/70">{property.districtName}, Abuja</p>
      </div>
      <dl className="space-y-2 border-t border-white/15 pt-4 text-sm">
        <SummaryRow label={type.name} value={type.price === 0 ? "Free" : formatNaira(type.price)} />
        {step === 2 && <SummaryRow label={rideWanted && vehicle ? `Ride: ${vehicle.name}` : "Own transport"} value={ridePrice === 0 ? "₦0" : formatNaira(ridePrice)} />}
        <div className="flex justify-between border-t border-white/15 pt-3 text-base font-bold">
          <dt>Total</dt>
          <dd className="text-brand-gold">{total === 0 ? "Free" : formatNaira(total)}</dd>
        </div>
      </dl>
      <p className="flex gap-2 text-xs text-white/70">
        <ShieldCheck className="size-4 shrink-0 text-brand-gold" aria-hidden="true" />
        Your phone number goes only to OCHWORLD staff for this visit. The listing&apos;s agency sees the date and time, not your details.
      </p>
    </aside>
  );

  return (
    <div className="space-y-6">
      <BookingSteps current={step} />
      {message && (
        <p role="alert" className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {message}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
        {step === 1 ? (
          <div className="space-y-6">
            <Section title="How do you want to inspect?">
              <div className="grid gap-3 sm:grid-cols-2">
                {types.map((t) => {
                  const Icon = isVideo(t) ? Video : MapPin;
                  return (
                    <Choice
                      key={t.id}
                      selected={t.id === typeId}
                      onSelect={() => {
                        setTypeId(t.id);
                        setStartsAt(undefined);
                      }}
                      icon={<Icon className="size-5" aria-hidden="true" />}
                      title={t.name}
                      detail={`${t.description ?? `${t.durationMinutes} minutes with an OCHWORLD property assistant`} · ${t.price === 0 ? "Free" : formatNaira(t.price)}`}
                    />
                  );
                })}
              </div>
              <Field label="Number of visitors" htmlFor="wiz-visitors">
                <Select id="wiz-visitors" value={visitors} onChange={(e) => setVisitors(Number(e.target.value))}>
                  {Array.from({ length: maxVisitors }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? "Just me" : `${n} visitors`}
                    </option>
                  ))}
                </Select>
              </Field>
            </Section>

            <Section title="Date and time">
              <SlotPicker propertyId={property.id} typeId={typeId} needsTransport={rideWanted} value={startsAt} onChange={onSlot} refreshKey={refreshKey} />
              {errors.startsAt && <p className="text-xs text-destructive">{errors.startsAt}</p>}
            </Section>

            <Section title="Your details">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor="wiz-name" error={errors.contactName}>
                  <Input id="wiz-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-invalid={!!errors.contactName} />
                </Field>
                <Field label="Phone (WhatsApp if you have it)" htmlFor="wiz-phone" error={errors.contactPhone}>
                  <Input
                    id="wiz-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                    placeholder="0803 000 0000"
                    aria-invalid={!!errors.contactPhone}
                  />
                </Field>
              </div>
              {email && <p className="text-xs text-muted-foreground">Confirmation goes to {email}.</p>}
            </Section>

            {offersRides && !video && (
              <Section
                title="Pickup"
                action={
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" className="size-4 accent-[hsl(var(--primary))]" checked={needsRide} onChange={(e) => setNeedsRide(e.target.checked)} />
                    Include a ride
                  </label>
                }
              >
                {needsRide ? (
                  <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
                    <Field label="Pickup area" htmlFor="wiz-area">
                      <Select id="wiz-area" value={pickupArea} onChange={(e) => setPickupArea(e.target.value)}>
                        <option value="">Choose an area</option>
                        {pickupAreas.map((a) => (
                          <option key={a.slug} value={a.slug}>
                            {a.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Pickup place or landmark" htmlFor="wiz-pickup" error={errors.pickup}>
                      <Input
                        id="wiz-pickup"
                        value={pickup}
                        onChange={(e) => setPickup(e.target.value)}
                        placeholder="e.g. Jabi Lake Mall, main entrance"
                        aria-invalid={!!errors.pickup}
                      />
                    </Field>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">You&apos;ll make your own way and meet the OCHWORLD property assistant at the gate.</p>
                )}
              </Section>
            )}

            <Section title="Anything we should check? (optional)">
              <textarea
                id="wiz-note"
                aria-label="Special request"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="e.g. I'd like to see the original title document and check the borehole."
                className={cn(fieldClasses, "h-auto py-2")}
              />
              {errors.note && <p className="text-xs text-destructive">{errors.note}</p>}
              <p className="text-xs text-muted-foreground">Seen by the OCHWORLD team and your property assistant only.</p>
            </Section>

            <Button type="button" size="lg" className="w-full" onClick={next} disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
              {video || !offersRides ? "Secure this time" : "Continue to ride"}
              {!pending && <ArrowRight aria-hidden="true" />}
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            <Section title="Your trip">
              <div className="space-y-3 rounded-xl border bg-muted/40 p-4">
                <p className="flex items-start gap-3 text-sm">
                  <span className="mt-1 size-3 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                  <span>
                    <span className="block text-xs text-muted-foreground">Pickup</span>
                    {rideWanted ? pickupText : "Your own way"}
                  </span>
                </p>
                <p className="flex items-start gap-3 text-sm">
                  <span className="mt-1 size-3 shrink-0 rounded-sm bg-black" aria-hidden="true" />
                  <span>
                    <span className="block text-xs text-muted-foreground">Inspection</span>
                    {property.title}, {property.districtName}
                  </span>
                </p>
                {rideWanted && area?.minutes != null && (
                  <p className="text-xs text-muted-foreground">
                    Usual drive: about {Math.max(5, Math.round(area.minutes / 5) * 5)} minutes{area.estimated ? " (estimate)" : ""}. Pickup is about 45 minutes before your time.
                  </p>
                )}
              </div>
            </Section>

            <Section title="Choose your ride">
              <div className="space-y-3">
                {choices.map((c) => (
                  <Choice
                    key={c.type.id}
                    selected={rideWanted && vehicle?.id === c.type.id}
                    disabled={!c.fits}
                    onSelect={() => {
                      setNeedsRide(true);
                      setChosenVehicle(c.type.id);
                    }}
                    icon={<Car className="size-5" aria-hidden="true" />}
                    title={c.type.name}
                    badge={c.recommended ? "Recommended" : undefined}
                    detail={`${transportTypes.find((t) => t.id === c.type.id)?.description ? `${transportTypes.find((t) => t.id === c.type.id)?.description} · ` : ""}up to ${c.type.seats} ${c.type.seats === 1 ? "person" : "people"}${c.fits ? "" : " (too small for your group)"}`}
                    price={c.type.priceNaira === 0 ? "Free" : formatNaira(c.type.priceNaira)}
                  />
                ))}
                <Choice
                  selected={!rideWanted}
                  onSelect={() => setNeedsRide(false)}
                  icon={<Footprints className="size-5" aria-hidden="true" />}
                  title="Own transport"
                  detail="Meet the OCHWORLD property assistant at the gate"
                  price="₦0"
                />
              </div>
              {needsRide && pickupText.length < 3 && (
                <p className="text-sm text-destructive">Go back and add a pickup place, or choose Own transport.</p>
              )}
              <p className="text-xs text-muted-foreground">
                The OCHWORLD team books your driver and sends you their name and phone number before the day.
              </p>
            </Section>

            <div className="flex flex-col-reverse gap-3 sm:flex-row">
              <Button type="button" variant="outline" size="lg" onClick={() => setStep(1)} disabled={pending}>
                <ArrowLeft aria-hidden="true" /> Back
              </Button>
              <Button type="button" size="lg" className="flex-1" onClick={secure} disabled={pending || (rideWanted && pickupText.length < 3)}>
                {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
                Secure this time{total > 0 && !payLater ? ` · ${formatNaira(total)}` : ""}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              We hold the time for {holdMinutes} minutes while you {total === 0 || payLater ? "confirm" : "pay"}. If it isn&apos;t completed, the time is released.
            </p>
          </div>
        )}
        {summary}
      </div>
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, htmlFor, error, children }: { label: string; htmlFor: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function Choice(props: {
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  detail: string;
  badge?: string;
  price?: string;
}) {
  return (
    <button
      type="button"
      onClick={props.onSelect}
      disabled={props.disabled}
      aria-pressed={props.selected}
      className={cn(
        "flex w-full items-center gap-4 rounded-2xl border-2 bg-background p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        props.selected ? "border-black" : "border-border hover:border-primary"
      )}
    >
      <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", props.selected ? "bg-black text-brand-gold" : "bg-muted text-foreground")}>
        {props.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-semibold">
          {props.title}
          {props.badge && <span className="rounded-full bg-primary/20 px-2 py-0.5 text-xs font-semibold text-primary-ink">{props.badge}</span>}
        </span>
        <span className="block text-sm text-muted-foreground">{props.detail}</span>
      </span>
      {props.price && <span className="shrink-0 font-display text-lg font-extrabold">{props.price}</span>}
    </button>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-white/70">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
