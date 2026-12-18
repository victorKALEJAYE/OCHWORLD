"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Loader2, MapPin, ShieldCheck, Video } from "lucide-react";
import { BookingSteps, bookingStepsFor, type BookingStep } from "@/frontend/components/inspections/booking-steps";
import { RideArt } from "@/frontend/components/inspections/ride-art";
import { DayPicker, TimePicker } from "@/frontend/components/inspections/slot-picker";
import { BottomSheet, bottomSheetSpacer } from "@/frontend/components/ui/bottom-sheet";
import { Button } from "@/frontend/components/ui/button";
import { Input, fieldClasses } from "@/frontend/components/ui/input";
import { Select } from "@/frontend/components/ui/select";
import { holdInspection } from "@/backend/inspections/actions";
import type { PickupEstimate } from "@/backend/transport/queries";
import { siteConfig } from "@/shared/config/site";
import { formatNaira } from "@/shared/format";
import { formatInspectionDate, formatInspectionDay, formatInspectionTime } from "@/shared/inspections/format";
import type { InspectionType } from "@/shared/inspections/types";
import type { TransportType } from "@/shared/transport";
import { cn } from "@/shared/utils";

type Props = {
  property: { id: string; slug: string; title: string; districtSlug: string; districtName: string; image?: { url: string; alt: string } };
  types: InspectionType[];
  /** Ride options (Regular, Comfort). Empty: physical inspections have no ride option. */
  transportTypes: TransportType[];
  pickupAreas: PickupEstimate[];
  holdMinutes: number;
  /** Online payment switched off: confirm now, pay the OCHWORLD team later. */
  payLater: boolean;
  defaultName?: string;
  email?: string;
};

/** "own" = the customer makes their own way. */
type RideChoice = string | "own";

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`);
const feeText = (n: number) => (n === 0 ? "Free" : formatNaira(n));

/**
 * Booking an inspection, one step at a time (owner, 18 Dec 2026):
 * Property → Inspection → Date & time → Ride (physical only) → Review → Confirm.
 * Every answer stays in this component, so Back and Continue never lose
 * anything. Nothing is written until "Secure this time" on Review; the
 * database then holds the time and the booking page is the Confirm step.
 * Free times, double booking and the fee are all decided by the database.
 */
export function InspectionWizard({ property, types, transportTypes, pickupAreas, holdMinutes, payLater, defaultName, email }: Props) {
  const [step, setStep] = useState<BookingStep>("Property");
  const [typeId, setTypeId] = useState<string>();
  const [day, setDay] = useState<string>();
  const [startsAt, setStartsAt] = useState<string>();
  const rides = transportTypes.filter((t) => t.isActive);
  const [ride, setRide] = useState<RideChoice | undefined>(rides[0]?.id);
  const [riders, setRiders] = useState(1);
  const [pickupArea, setPickupArea] = useState("");
  const [pickup, setPickup] = useState("");
  const [name, setName] = useState(defaultName ?? "");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string>();
  const [refreshKey, setRefreshKey] = useState(0);
  // One key per attempt: a double click or resend returns the same booking.
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const [pending, startTransition] = useTransition();
  const onTime = useCallback((v: string | undefined) => setStartsAt(v), []);
  const top = useRef<HTMLDivElement>(null);
  const times = useRef<HTMLDivElement>(null);

  const type = types.find((t) => t.id === typeId);
  const virtual = type?.mode === "virtual";
  const steps = bookingStepsFor(virtual || rides.length === 0);
  const flow: BookingStep[] = steps.filter((s) => s !== "Confirm");
  const vehicle = rides.find((r) => r.id === ride);
  const rideWanted = !virtual && !!vehicle;
  const area = pickupAreas.find((a) => a.slug === pickupArea);
  const pickupText = [pickup.trim(), area && !pickup.toLowerCase().includes(area.name.toLowerCase()) ? area.name : ""].filter(Boolean).join(", ");

  // Each new step starts at the top of the page.
  useEffect(() => {
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [step]);

  // Picking a day brings its free times into view (below the dates on phones).
  useEffect(() => {
    if (day) times.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [day]);

  // A motorcycle carries one person.
  useEffect(() => {
    if (vehicle && riders > vehicle.seats) setRiders(vehicle.seats);
  }, [vehicle, riders]);

  function go(to: BookingStep) {
    setMessage(undefined);
    setStep(to);
  }
  const at = flow.indexOf(step);
  const back = () => at > 0 && go(flow[at - 1]);
  const forward = () => at < flow.length - 1 && go(flow[at + 1]);

  function rideReady(): boolean {
    if (!rideWanted) return true;
    const ok = pickupText.length >= 3;
    setErrors((e) => ({ ...e, pickup: ok ? "" : "Tell us where to pick you up" }));
    return ok;
  }

  function secure() {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.contactName = "Enter your name";
    if (!/^[+0-9 ()-]{7,20}$/.test(phone.trim())) e.contactPhone = "Enter a phone number (digits only)";
    setErrors(e);
    if (Object.keys(e).length > 0 || !type || !startsAt) return;
    setMessage(undefined);
    startTransition(async () => {
      const res = await holdInspection({
        propertyId: property.id,
        typeId: type.id,
        startsAt,
        needsTransport: rideWanted,
        pickup: rideWanted ? pickupText : undefined,
        transportTypeId: rideWanted ? vehicle?.id : undefined,
        passengers: rideWanted ? riders : undefined,
        contactName: name,
        contactPhone: phone,
        idempotencyKey,
        note: note.trim() || undefined,
      });
      // Only reached on failure: success opens the booking page (the Confirm step).
      setMessage(res.message);
      setErrors(res.fieldErrors ?? {});
      if (res.fieldErrors?.pickup) setStep("Ride");
      else if (!res.fieldErrors) {
        // The time was taken meanwhile: back to the times, freshly loaded.
        setStartsAt(undefined);
        setRefreshKey((k) => k + 1);
        setIdempotencyKey(newKey());
        setStep("Date & time");
      }
    });
  }

  const nav = (canContinue: boolean, onContinue: () => void = forward, label = "Continue") => (
    <div className="flex gap-3 pt-2">
      {at > 0 && (
        <Button type="button" variant="outline" size="lg" onClick={back} disabled={pending}>
          <ArrowLeft aria-hidden="true" /> Back
        </Button>
      )}
      <Button type="button" size="lg" className="flex-1" onClick={onContinue} disabled={!canContinue || pending}>
        {label} <ArrowRight aria-hidden="true" />
      </Button>
    </div>
  );

  return (
    <div ref={top} className={cn("scroll-mt-24 space-y-6", step === "Ride" && bottomSheetSpacer)}>
      <BookingSteps steps={steps} current={step} />
      {message && (
        <p role="alert" className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {message}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div className="min-w-0">
          {step === "Property" && (
            <Panel title="The property you're inspecting">
              <div className="flex gap-4">
                <div className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-muted sm:size-28">
                  {property.image && <Image src={property.image.url} alt={property.image.alt} fill sizes="112px" className="object-cover" />}
                </div>
                <div className="min-w-0">
                  <p className="font-display text-lg font-bold leading-snug">{property.title}</p>
                  <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                    <MapPin className="size-4" aria-hidden="true" /> {property.districtName}, Abuja
                  </p>
                  <Link href="/properties" className="mt-2 inline-block text-sm font-semibold text-primary-ink hover:underline">
                    Choose a different property
                  </Link>
                </div>
              </div>
              {nav(true)}
            </Panel>
          )}

          {step === "Inspection" && (
            <Panel title="How would you like to inspect?">
              <div className="grid gap-3">
                {types.map((t) => {
                  const isVirtual = t.mode === "virtual";
                  const Icon = isVirtual ? Video : MapPin;
                  const selected = t.id === typeId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        if (t.id !== typeId) {
                          // Free times depend on the type's length: choose again.
                          setDay(undefined);
                          setStartsAt(undefined);
                        }
                        setTypeId(t.id);
                      }}
                      className={cn(
                        "flex w-full items-start gap-4 rounded-2xl border-2 bg-background p-4 text-left transition-colors",
                        selected ? "border-foreground" : "border-border hover:border-primary"
                      )}
                    >
                      <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", selected ? "bg-foreground text-brand-gold" : "bg-muted")}>
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-3">
                          <span className="font-semibold">{t.name}</span>
                          <span className="font-display text-lg font-extrabold">{feeText(t.price)}</span>
                        </span>
                        <span className="mt-0.5 block text-sm text-muted-foreground">
                          {t.description ?? (isVirtual ? "A live video call with an OCHWORLD property assistant." : "Visit with an OCHWORLD property assistant.")}
                        </span>
                        <span className="mt-1 block text-xs font-semibold text-primary-ink">
                          {isVirtual ? `About ${t.durationMinutes} minutes, from wherever you are` : rides.length > 0 ? "Your ride there is included" : `About ${t.durationMinutes} minutes at the property`}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {nav(!!type)}
            </Panel>
          )}

          {step === "Date & time" && type && (
            <Panel title="Pick a date and time" hint="Abuja time">
              <DayPicker
                propertyId={property.id}
                typeId={type.id}
                value={day}
                onChange={(d) => {
                  if (d !== day) setStartsAt(undefined);
                  setDay(d);
                }}
                refreshKey={refreshKey}
                emptyMessage={
                  <>
                    No {virtual ? "virtual" : "inspection"} times are open in the next three weeks. Please call or WhatsApp us on{" "}
                    <a href={`tel:${siteConfig.phone}`} className="font-semibold text-foreground underline">
                      {siteConfig.phoneDisplay}
                    </a>{" "}
                    and we&apos;ll arrange a time.
                  </>
                }
              />
              {day ? (
                <div ref={times} className="scroll-mb-28 space-y-3 border-t pt-4">
                  <h3 className="font-semibold">Free times on {formatInspectionDay(day)}</h3>
                  <TimePicker propertyId={property.id} typeId={type.id} day={day} value={startsAt} onChange={onTime} refreshKey={refreshKey} />
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Pick a day to see its free times. Greyed-out days have none.</p>
              )}
              {nav(!!startsAt)}
            </Panel>
          )}

          {step === "Ride" && type && (
            <>
              <Panel title="Where should we pick you up?">
                <div className="space-y-3 rounded-xl border bg-muted/40 p-4">
                  <div className="grid gap-3 sm:grid-cols-[13rem_1fr]">
                    <Field label="Pickup area" htmlFor="wiz-area">
                      <Select id="wiz-area" value={pickupArea} onChange={(e) => setPickupArea(e.target.value)} disabled={!rideWanted}>
                        <option value="">Choose an area</option>
                        {pickupAreas.map((a) => (
                          <option key={a.slug} value={a.slug}>
                            {a.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Place or landmark" htmlFor="wiz-pickup" error={errors.pickup || undefined}>
                      <Input
                        id="wiz-pickup"
                        value={pickup}
                        onChange={(e) => setPickup(e.target.value)}
                        placeholder="e.g. Jabi Lake Mall, main entrance"
                        aria-invalid={!!errors.pickup}
                        disabled={!rideWanted}
                      />
                    </Field>
                  </div>
                  <p className="flex items-start gap-3 border-t pt-3 text-sm">
                    <span className="mt-1 size-3 shrink-0 rounded-sm bg-foreground" aria-hidden="true" />
                    <span>
                      <span className="block text-xs text-muted-foreground">To the inspection</span>
                      {property.title}, {property.districtName}
                    </span>
                  </p>
                  {rideWanted && area?.minutes != null && (
                    <p className="text-xs text-muted-foreground">
                      Usual trip: about {Math.max(5, Math.round(area.minutes / 5) * 5)} minutes{area.estimated ? " (estimate)" : ""}. We pick you up about 45 minutes
                      before your time.
                    </p>
                  )}
                </div>
              </Panel>

              <BottomSheet label="Choose your ride" className="mt-6 lg:mt-6">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-lg font-bold">Choose your ride</h2>
                  <span className="text-xs font-semibold text-primary-ink">Included in your fee</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {rides.map((r) => {
                    const selected = r.id === ride;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setRide(r.id)}
                        className={cn(
                          "relative flex flex-col rounded-2xl border-2 bg-background p-3 text-left transition-colors",
                          selected ? "border-foreground bg-primary/10" : "border-border hover:border-primary"
                        )}
                      >
                        {selected && (
                          <span className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-foreground text-background">
                            <Check className="size-3.5" aria-hidden="true" />
                          </span>
                        )}
                        <span aria-hidden="true">
                          <RideArt vehicle={r.vehicle} className="mx-auto max-w-[7.5rem]" />
                        </span>
                        <span className="mt-2 font-semibold">{r.name}</span>
                        <span className="text-xs text-muted-foreground">{r.description ?? (r.vehicle === "motorcycle" ? "Motorcycle" : "Car")}</span>
                      </button>
                    );
                  })}
                </div>
                {vehicle && vehicle.seats > 1 && (
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <label htmlFor="wiz-riders" className="text-sm font-semibold">
                      People riding
                    </label>
                    <Select id="wiz-riders" value={riders} onChange={(e) => setRiders(Number(e.target.value))} className="w-36">
                      {Array.from({ length: vehicle.seats }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n === 1 ? "Just me" : `${n} people`}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                {ride === "own" && (
                  <p className="mt-3 rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">
                    You&apos;ll make your own way and meet the OCHWORLD property assistant at the gate.
                  </p>
                )}
                {nav(!!ride, () => rideReady() && forward())}
                <button
                  type="button"
                  onClick={() => setRide(ride === "own" ? rides[0]?.id : "own")}
                  className="mt-2 w-full text-center text-sm font-semibold text-muted-foreground underline-offset-2 hover:underline"
                >
                  {ride === "own" ? "I'd like a ride after all" : "I'll make my own way"}
                </button>
              </BottomSheet>
            </>
          )}

          {step === "Review" && type && startsAt && (
            <Panel title="Review your booking">
              <dl className="divide-y rounded-xl border">
                <ReviewRow label="Property" value={`${property.title}, ${property.districtName}`} onChange={() => go("Property")} />
                <ReviewRow label="Inspection" value={type.name} onChange={() => go("Inspection")} />
                <ReviewRow label="When" value={`${formatInspectionDate(startsAt)}, ${formatInspectionTime(startsAt)}`} onChange={() => go("Date & time")} />
                {!virtual && rides.length > 0 && (
                  <ReviewRow
                    label="Ride"
                    value={rideWanted && vehicle ? `${vehicle.name} from ${pickupText}${riders > 1 ? ` · ${riders} people` : ""}` : "Your own way"}
                    onChange={() => go("Ride")}
                  />
                )}
              </dl>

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
              {email && <p className="-mt-2 text-xs text-muted-foreground">Confirmation goes to {email}.</p>}

              <Field label="Anything we should check? (optional)" htmlFor="wiz-note" error={errors.note}>
                <textarea
                  id="wiz-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="e.g. I'd like to see the original title document and check the borehole."
                  className={cn(fieldClasses, "h-auto py-2")}
                />
              </Field>

              <div className="flex items-center justify-between rounded-xl bg-foreground px-4 py-3 text-background">
                <span className="text-sm">{rideWanted ? "Inspection fee, ride included" : "Inspection fee"}</span>
                <span className="font-display text-xl font-extrabold text-brand-gold">{feeText(type.price)}</span>
              </div>
              <p className="flex gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="size-4 shrink-0 text-primary-ink" aria-hidden="true" />
                We hold the time for {holdMinutes} minutes while you {type.price === 0 || payLater ? "confirm" : "pay"}. Your phone number goes only to OCHWORLD
                staff for this visit.
              </p>

              <div className="flex gap-3">
                <Button type="button" variant="outline" size="lg" onClick={back} disabled={pending}>
                  <ArrowLeft aria-hidden="true" /> Back
                </Button>
                <Button type="button" size="lg" className="flex-1" onClick={secure} disabled={pending}>
                  {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
                  Secure this time
                </Button>
              </div>
            </Panel>
          )}
        </div>

        {/* Laptops: what's chosen so far */}
        <aside className="hidden space-y-3 rounded-2xl bg-black p-5 text-white shadow-card lg:block">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-gold">Your booking</p>
          <p className="font-display font-bold leading-snug">{property.title}</p>
          <dl className="space-y-2 border-t border-white/15 pt-3 text-sm">
            <SummaryRow label="Inspection" value={type?.name} />
            <SummaryRow label="Date" value={day ? formatInspectionDay(day) : undefined} />
            <SummaryRow label="Time" value={startsAt ? formatInspectionTime(startsAt) : undefined} />
            {!virtual && rides.length > 0 && <SummaryRow label="Ride" value={!type ? undefined : rideWanted ? vehicle?.name : "Own way"} />}
          </dl>
          <div className="flex justify-between border-t border-white/15 pt-3 font-bold">
            <span>Fee</span>
            <span className="text-brand-gold">{type ? feeText(type.price) : "—"}</span>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Panel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl font-bold">{title}</h2>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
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

function ReviewRow({ label, value, onChange }: { label: string; value: string; onChange: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-sm font-semibold">{value}</dd>
      </div>
      <button type="button" onClick={onChange} className="shrink-0 text-sm font-semibold text-primary-ink hover:underline">
        Change
      </button>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-white/60">{label}</dt>
      <dd className={cn("text-right font-semibold", !value && "text-white/40")}>{value ?? "—"}</dd>
    </div>
  );
}
