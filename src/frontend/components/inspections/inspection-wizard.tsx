"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarDays, CalendarCheck, Car, Check, Clock, Home, Loader2, MapPin, Pencil, PersonStanding, ShieldCheck, Video } from "lucide-react";
import { BookingSteps } from "@/frontend/components/inspections/booking-steps";
import { RideArt } from "@/frontend/components/inspections/ride-art";
import { HomesPicker } from "@/frontend/components/inspections/homes-picker";
import { DayPicker, TimePicker } from "@/frontend/components/inspections/slot-picker";
import { Button, buttonVariants } from "@/frontend/components/ui/button";
import { Input } from "@/frontend/components/ui/input";
import { PickerSheet } from "@/frontend/components/ui/picker-sheet";
import { Select } from "@/frontend/components/ui/select";
import { holdInspection } from "@/backend/inspections/actions";
import type { PickupEstimate } from "@/backend/transport/queries";
import { siteConfig } from "@/shared/config/site";
import { formatNaira } from "@/shared/format";
import { formatInspectionDate, formatInspectionDay, formatInspectionTime } from "@/shared/inspections/format";
import { extraHomesFee, tripMinutes as tripLength } from "@/shared/inspections/homes";
import type { Point } from "@/shared/inspections/route";
import { nearestArea } from "@/algorithms/location";
import { formatTripMinutes, tripStart } from "@/shared/inspections/trip";
import type { InspectionSettings, InspectionType } from "@/shared/inspections/types";
import type { PropertyCardData } from "@/shared/properties/types";
import { RIDE_VEHICLE_LABELS, type TransportType } from "@/shared/transport";
import { cn } from "@/shared/utils";

type Props = {
  property: { id: string; slug: string; title: string; districtSlug: string; districtName: string; image?: { url: string; alt: string } };
  types: InspectionType[];
  /** Which kind is chosen at the start (from the listing's Physical / Virtual boxes). */
  initialMode?: "physical" | "virtual";
  /** Ride options (Regular, Keke Napep, Comfort, Executive). Empty: physical inspections have no ride option. */
  transportTypes: TransportType[];
  pickupAreas: PickupEstimate[];
  /** Google Maps browser key. Absent: the free street map, without a road route. */
  mapKey?: string;
  /** The home's approximate public pin, or the middle of its area (then `area` names it). */
  spot?: { at: Point; area?: string };
  holdMinutes: number;
  /** Other published homes in this district, for the same trip; empty when the super admin has it off. */
  nearbyHomes: PropertyCardData[];
  tripRules: Pick<InspectionSettings, "extraHomesPricing" | "extraHomePrice" | "maxHomes" | "sameDistrictTravelMinutes">;
  /** Online payment switched off: confirm now, pay the OCHWORLD team later. */
  payLater: boolean;
  defaultName?: string;
  email?: string;
};

const TripMap = dynamic(() => import("@/frontend/components/inspections/trip-map").then((m) => m.TripMap), { ssr: false });

/** "own" = the customer makes their own way. */
type RideChoice = string | "own";
type Sheet = "homes" | "date" | "time" | "ride" | null;

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`);
const feeText = (n: number) => (n === 0 ? "Free" : formatNaira(n));

/**
 * Booking an inspection (owner, 18 Dec 2026, after Hauslet's viewing request):
 * one short form (Physical or Virtual, date, time, ride, note), each field
 * opening its own chooser; then a summary with "Change" on every row; then
 * the held booking's page (Confirm). Nothing is written until "Secure this
 * time". Free times, double booking and the fee are decided by the database.
 */
export function InspectionWizard({ property, types, initialMode = "physical", transportTypes, pickupAreas, mapKey, spot, holdMinutes, nearbyHomes, tripRules, payLater, defaultName, email }: Props) {
  const [screen, setScreen] = useState<"Details" | "Summary">("Details");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [typeId, setTypeId] = useState<string | undefined>(types.find((t) => t.mode === initialMode)?.id ?? types[0]?.id);
  const [moreHomes, setMoreHomes] = useState<string[]>([]);
  const [day, setDay] = useState<string>();
  const [startsAt, setStartsAt] = useState<string>();
  const rides = transportTypes.filter((t) => t.isActive);
  const [ride, setRide] = useState<RideChoice | undefined>(rides[0]?.id);
  const [riders, setRiders] = useState(1);
  const [pickupArea, setPickupArea] = useState("");
  const [pickup, setPickup] = useState("");
  // Set by the customer on the map. Sent with the booking only for a ride (the driver needs it), never on their own transport.
  const [start, setStart] = useState<Point>();
  const [name, setName] = useState(defaultName ?? "");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string>();
  // The map loads only once the customer asks for it (Google may set its own cookies).
  const [mapShown, setMapShown] = useState(true); // straight away (owner, 29 Dec 2026)
  const [refreshKey, setRefreshKey] = useState(0);
  // One key per attempt: a double click or resend returns the same booking.
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const [pending, startTransition] = useTransition();
  const onTime = useCallback((v: string | undefined) => setStartsAt(v), []);
  const top = useRef<HTMLDivElement>(null);

  const type = types.find((t) => t.id === typeId);
  const virtual = type?.mode === "virtual";
  // More homes in the same district on one trip: physical inspections only (owner, 27 Dec 2026).
  const canAddHomes = !virtual && nearbyHomes.length > 0;
  // Offered, but this district has no other home to add: say so instead of hiding it (owner, 28 Dec 2026).
  const noHomesToAdd = !virtual && !canAddHomes && tripRules.extraHomesPricing !== "off";
  const extraHomeIds = canAddHomes ? moreHomes : [];
  const extraHomes = extraHomeIds.flatMap((id) => nearbyHomes.find((h) => h.id === id) ?? []);
  const homesFee = extraHomesFee(tripRules, type?.price ?? 0, extraHomeIds.length);
  const fee = (type?.price ?? 0) + homesFee;
  const oneMoreFee = extraHomesFee(tripRules, type?.price ?? 0, 1);
  const length = type ? formatTripMinutes(tripLength(type.durationMinutes, tripRules.sameDistrictTravelMinutes, extraHomeIds.length)) : "";
  const hasRides = !virtual && rides.length > 0;
  const vehicle = rides.find((r) => r.id === ride);
  const rideWanted = hasRides && !!vehicle;
  const area = pickupAreas.find((a) => a.slug === pickupArea);
  const pickupText = [pickup.trim(), area && !pickup.toLowerCase().includes(area.name.toLowerCase()) ? area.name : ""].filter(Boolean).join(", ");
  // The drive from the chosen area, and when to set off. On your own way the area only helps here: it is never sent.
  const tripMinutes = area?.minutes ?? null;
  const setOff = hasRides ? tripStart(startsAt, tripMinutes, !rideWanted) : undefined;
  const drive = tripMinutes !== null ? `${formatTripMinutes(tripMinutes)} drive` : undefined;
  const rideReady = !rideWanted || pickupText.length >= 3;
  const ready = !!type && !!startsAt && rideReady;

  useEffect(() => {
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [screen]);

  // A motorcycle carries one person.
  useEffect(() => {
    if (vehicle && riders > vehicle.seats) setRiders(vehicle.seats);
  }, [vehicle, riders]);

  /** A spot set on the map also fills in its area, which sets the usual drive time. */
  function chooseStart(point: Point) {
    setStart(point);
    const slug = nearestArea(point, pickupAreas);
    if (slug) setPickupArea(slug);
  }

  /** Another area by hand: a spot in the old one no longer fits. */
  function chooseArea(slug: string) {
    setPickupArea(slug);
    setStart(undefined);
  }

  function chooseType(id: string) {
    if (id !== typeId) {
      // Free times depend on the type's length: choose again.
      setDay(undefined);
      setStartsAt(undefined);
    }
    setTypeId(id);
  }

  function chooseHomes(ids: string[]) {
    // A longer trip fits fewer times: choose again.
    setDay(undefined);
    setStartsAt(undefined);
    setMoreHomes(ids);
  }

  function rideDone() {
    if (!rideReady) {
      setErrors((e) => ({ ...e, pickup: "Tell us where to pick you up" }));
      return;
    }
    setErrors((e) => ({ ...e, pickup: "" }));
    setSheet(null);
  }

  function toSummary() {
    if (!ready) {
      if (!rideReady) setErrors((e) => ({ ...e, pickup: "Tell us where to pick you up" }));
      return;
    }
    setMessage(undefined);
    setScreen("Summary");
  }

  function change(to: Sheet) {
    setMessage(undefined);
    setScreen("Details");
    setSheet(to);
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
        pickupPoint: rideWanted ? start : undefined,
        transportTypeId: rideWanted ? vehicle?.id : undefined,
        passengers: rideWanted ? riders : undefined,
        contactName: name,
        contactPhone: phone,
        idempotencyKey,
        note: note.trim() || undefined,
        extraHomeIds: extraHomeIds.length > 0 ? extraHomeIds : undefined,
      });
      // Only reached on failure: success opens the booking page (the Confirm step).
      setMessage(res.message);
      setErrors(res.fieldErrors ?? {});
      if (res.fieldErrors?.pickup) change("ride");
      else if (res.code && ["already_booked", "extra_homes_off", "too_many_homes", "extra_home_unavailable"].includes(res.code)) {
        chooseHomes([]);
        setIdempotencyKey(newKey());
        change(null);
      } else if (!res.fieldErrors) {
        // The time was taken meanwhile: choose again from fresh times.
        setStartsAt(undefined);
        setRefreshKey((k) => k + 1);
        setIdempotencyKey(newKey());
        change("time");
      }
    });
  }

  const when = startsAt ? `${formatInspectionDate(startsAt)}, ${formatInspectionTime(startsAt)}` : undefined;
  // Migration 36: the chosen ride's price is added to the inspection fee (own transport adds nothing).
  const ridePrice = rideWanted && vehicle ? vehicle.priceNaira : 0;
  const total = fee + ridePrice;
  const rideSummary = rideWanted && vehicle ? `${vehicle.name}${pickupText ? ` from ${pickupText}` : ""}${riders > 1 ? ` · ${riders} people` : ""}` : "Your own way";

  return (
    <div ref={top} className="mx-auto max-w-xl scroll-mt-24 space-y-5">
      <BookingSteps steps={["Details", "Summary", "Confirm"]} current={screen} />
      {message && (
        <p role="alert" className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {message}
        </p>
      )}

      {screen === "Details" && (
        <section className="panel space-y-5 p-5 sm:p-7" aria-labelledby="book-title">
          <div className="flex items-start gap-3 border-b pb-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/15 text-primary-ink">
              <CalendarCheck className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="book-title" className="font-display text-xl font-bold">
                Book an inspection
              </h2>
              <p className="text-sm text-muted-foreground">Pick a date and time to see {property.title}.</p>
            </div>
          </div>

          {types.length > 1 && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Inspection</legend>
              <div className="grid grid-cols-2 gap-3">
                {types.map((t) => {
                  const isVirtual = t.mode === "virtual";
                  const Icon = isVirtual ? Video : MapPin;
                  const selected = t.id === typeId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => chooseType(t.id)}
                      className={cn(
                        "flex h-14 items-center justify-center gap-2 rounded-2xl border-2 px-3 font-semibold transition-colors",
                        selected ? "border-foreground bg-primary/10" : "border-border bg-background hover:border-primary"
                      )}
                    >
                      <Icon className="size-5" aria-hidden="true" />
                      {isVirtual ? "Virtual" : "Physical"}
                    </button>
                  );
                })}
              </div>
              {type && (
                <p className="text-xs text-muted-foreground">
                  {virtual
                    ? `A live video call with an OCHWORLD property assistant, about ${type.durationMinutes} minutes.`
                    : `Visit with an OCHWORLD property assistant${hasRides ? ", with a ride there if you'd like one" : ""}.`}
                </p>
              )}
            </fieldset>
          )}

          <div className="space-y-3">
            {canAddHomes && (
              <FieldBox
                label="Homes to visit"
                value={extraHomeIds.length === 0 ? `This home · add up to ${tripRules.maxHomes - 1} more` : `${extraHomeIds.length + 1} homes in ${property.districtName}`}
                placeholder="Homes to visit"
                icon={Home}
                onClick={() => setSheet("homes")}
              />
            )}
            {noHomesToAdd && (
              <div className="flex items-center gap-3 rounded-2xl border border-dashed px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">Homes to visit</p>
                  <p className="font-semibold">Just this home</p>
                  <p className="text-xs text-muted-foreground">
                    You can see up to {tripRules.maxHomes} homes in the same district in one trip. There are no other homes in {property.districtName} to add right now.
                  </p>
                </div>
                <Home className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </div>
            )}
            <FieldBox label="Date" value={day ? formatInspectionDay(day) : undefined} placeholder="Choose a date" icon={CalendarDays} onClick={() => setSheet("date")} disabled={!type} />
            <FieldBox
              label="Time"
              value={startsAt ? `${formatInspectionTime(startsAt)} · Abuja time` : undefined}
              placeholder={day ? "Choose a time" : "Choose a date first"}
              icon={Clock}
              onClick={() => setSheet("time")}
              disabled={!day}
            />
            {hasRides && (
              <FieldBox
                label="Ride"
                value={ride === "own" ? `I'll make my own way${drive ? ` · ${drive}` : ""}` : vehicle ? `${vehicle.name}${pickupText ? ` · from ${pickupText}` : ""}` : undefined}
                placeholder="Choose your ride"
                icon={Car}
                onClick={() => setSheet("ride")}
                error={errors.pickup && !rideReady ? "Add where we pick you up" : undefined}
              />
            )}
            {/* Owner, 19 Dec 2026: the fee appears once the time and ride are chosen, for the chosen type. */}
            {type && (
              <div className="flex items-center justify-between rounded-2xl border border-dashed px-4 py-3" aria-live="polite">
                <span className="text-sm text-muted-foreground">
                  {ready && ridePrice > 0 ? "Total, with your ride" : extraHomeIds.length > 0 ? `Fee for ${extraHomeIds.length + 1} homes` : `${virtual ? "Virtual" : "Physical"} inspection fee`}
                </span>
                <span className={ready ? "font-display text-lg font-bold" : "text-xs text-muted-foreground"}>
                  {ready ? feeText(total) : virtual || !hasRides ? "Shown after you pick a time" : "Shown after you choose your ride"}
                </span>
              </div>
            )}
            <label className="relative block rounded-2xl border bg-background px-4 pb-3 pt-2.5 focus-within:border-foreground">
              <span className="block text-xs text-muted-foreground">Note (optional)</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                rows={2}
                placeholder="e.g. I'd like to see the title document"
                className="mt-0.5 w-full resize-none bg-transparent pr-8 text-base outline-none placeholder:text-muted-foreground/70"
              />
              <Pencil className="absolute right-4 top-4 size-5 text-muted-foreground" aria-hidden="true" />
            </label>
          </div>

          <div className="flex gap-3 border-t pt-4">
            <Link href={`/properties/${property.slug}`} className={buttonVariants({ variant: "outline", size: "lg" })}>
              Cancel
            </Link>
            <Button type="button" size="lg" className="flex-1" onClick={toSummary} disabled={!ready}>
              Continue <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </section>
      )}

      {screen === "Summary" && type && startsAt && (
        <section className="panel overflow-hidden" aria-labelledby="summary-title">
          <div className="space-y-5 p-5 sm:p-7">
            <h2 id="summary-title" className="font-display text-2xl font-extrabold">
              Booking summary
            </h2>
            <div className="flex gap-4">
              <div className="relative size-24 shrink-0 overflow-hidden rounded-2xl bg-muted sm:size-28">
                {property.image && <Image src={property.image.url} alt={property.image.alt} fill sizes="112px" className="object-cover" />}
              </div>
              <div className="min-w-0">
                <p className="text-sm">
                  <span className="font-semibold text-primary-ink">● {virtual ? "Virtual" : "Physical"} inspection</span>
                  <span className="text-muted-foreground"> · {property.districtName}, Abuja</span>
                </p>
                <p className="mt-1 font-display text-lg font-bold leading-snug">{property.title}</p>
              </div>
            </div>

            <dl className="divide-y border-y">
              <SummaryRow label="When" value={when!} detail="Abuja time" onChange={() => change("date")} />
              {canAddHomes && (
                <SummaryRow
                  label="Homes"
                  value={[property.title, ...extraHomes.map((h) => h.title)].map((t, i, all) => (all.length > 1 ? `${i + 1}. ${t}` : t)).join("  ")}
                  detail={extraHomeIds.length > 0 ? `One trip in ${property.districtName}, ${length} in all` : undefined}
                  onChange={() => change("homes")}
                />
              )}
              <SummaryRow label="Inspection" value={type.name} detail={virtual ? "Live video call" : "With an OCHWORLD property assistant"} onChange={() => change(null)} />
              {hasRides && <SummaryRow label="Ride" value={rideSummary} detail={[setOff && (rideWanted ? `Pickup around ${setOff}` : `Leave by about ${setOff}`), drive && `${drive} from ${area!.name}`].filter(Boolean).join(" · ") || undefined} onChange={() => change("ride")} />}
              {note.trim() && <SummaryRow label="Note" value={note.trim()} onChange={() => change(null)} />}
            </dl>

            <div className="space-y-3">
              <h3 className="font-semibold">Your details</h3>
              <div className="grid gap-3 sm:grid-cols-2">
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
              {/* Owner's wording, 18 Dec 2026 (OCHWORLD, not the property manager, makes contact). */}
              <p className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
                <ShieldCheck className="mt-px size-4 shrink-0 text-primary-ink" aria-hidden="true" />
                Your details will only be shared with OCHWORLD staff for the purpose of arranging your property visit. We will contact you
                promptly to coordinate the visit.
              </p>
            </div>

            <div className="space-y-2 border-t pt-4">
              <h3 className="font-semibold">Price details</h3>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{type.name}</span>
                <span>{feeText(type.price)}</span>
              </div>
              {extraHomeIds.length > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">
                    {extraHomeIds.length} more {extraHomeIds.length === 1 ? "home" : "homes"}
                  </span>
                  <span>{homesFee === 0 ? "Included" : formatNaira(homesFee)}</span>
                </div>
              )}
              {hasRides && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Ride</span>
                  <span>{rideWanted ? feeText(ridePrice) : "Not needed"}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between border-t pt-3">
                <span className="font-display text-lg font-bold">Total</span>
                <span className="font-display text-2xl font-extrabold">{feeText(total)}</span>
              </div>
            </div>
          </div>

          <div className="space-y-2 bg-foreground p-4 text-background sm:p-5">
            <Button type="button" size="lg" className="h-14 w-full text-base" onClick={secure} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
              Secure this time
            </Button>
            <p className="text-center text-xs text-background/75">
              {total === 0 || payLater
                ? `Nothing to pay now. We hold the time for ${holdMinutes} minutes while you confirm.`
                : `You won't be charged yet. We hold the time for ${holdMinutes} minutes while you pay.`}
            </p>
            <button type="button" onClick={() => setScreen("Details")} className="mx-auto flex items-center gap-1 text-sm font-semibold text-background/85 hover:underline" disabled={pending}>
              <ArrowLeft className="size-4" aria-hidden="true" /> Back
            </button>
          </div>
        </section>
      )}

      {/* Choosers */}
      {canAddHomes && (
        <PickerSheet
          open={sheet === "homes"}
          onClose={() => setSheet(null)}
          title={`More homes in ${property.districtName}`}
          hint={`See up to ${tripRules.maxHomes} homes in one trip. ${oneMoreFee === 0 ? "No extra fee." : `Each extra home adds ${formatNaira(oneMoreFee)}.`}`}
          footer={
            <Button type="button" size="lg" className="w-full" onClick={() => setSheet(null)}>
              {extraHomeIds.length === 0 ? "Just this home" : `${extraHomeIds.length + 1} homes · ${length}`}
            </Button>
          }
        >
          <HomesPicker first={property.title} homes={nearbyHomes} chosen={moreHomes} onChange={chooseHomes} max={tripRules.maxHomes} />
        </PickerSheet>
      )}
      {type && (
        <PickerSheet open={sheet === "date"} onClose={() => setSheet(null)} title="Choose a date" hint="Greyed-out days have no free times.">
          <DayPicker
            propertyId={property.id}
            typeId={type.id}
            value={day}
            onChange={(d) => {
              if (d !== day) setStartsAt(undefined);
              setDay(d);
              // Straight on to the times for that day.
              setSheet("time");
            }}
            refreshKey={refreshKey}
            extraHomeIds={extraHomeIds}
            emptyMessage={
              <>
                {extraHomeIds.length > 0 && "Try fewer homes: a long trip fits fewer days. "}
                No {virtual ? "virtual" : "inspection"} times are open in the next three weeks. Please call or WhatsApp us on{" "}
                <a href={`tel:${siteConfig.phone}`} className="font-semibold text-foreground underline">
                  {siteConfig.phoneDisplay}
                </a>{" "}
                and we&apos;ll arrange a time.
              </>
            }
          />
        </PickerSheet>
      )}

      {type && day && (
        <PickerSheet
          open={sheet === "time"}
          onClose={() => setSheet(null)}
          title={`Free times on ${formatInspectionDay(day)}`}
          hint="Abuja time"
          footer={
            <div className="flex gap-3">
              <Button type="button" variant="outline" size="lg" onClick={() => setSheet("date")}>
                <ArrowLeft aria-hidden="true" /> Date
              </Button>
              <Button type="button" size="lg" className="flex-1" onClick={() => setSheet(hasRides && !rideReady ? "ride" : null)} disabled={!startsAt}>
                Done
              </Button>
            </div>
          }
        >
          <TimePicker propertyId={property.id} typeId={type.id} day={day} value={startsAt} onChange={onTime} refreshKey={refreshKey} extraHomeIds={extraHomeIds} />
        </PickerSheet>
      )}

      {hasRides && (
        <PickerSheet
          open={sheet === "ride"}
          onClose={() => setSheet(null)}
          title="Select inspection ride"
          hint={type ? `Prices include the ${feeText(fee)} inspection fee.` : undefined}
          footer={
            <Button type="button" size="lg" className="w-full rounded-full bg-success text-success-foreground hover:bg-success/90" onClick={rideDone}>
              {ride === "own" ? `Own transport · ${feeText(fee)}` : vehicle ? `Select ${vehicle.name} · ${feeText(total)}` : "Continue"}
            </Button>
          }
        >
          {/* Owner's mockup, 21 Dec 2026: the trip on top, then one row per ride with what you'd pay in all
              (fee + that ride's price, set by the team). No arrival times: we don't track drivers. */}
          <div className="space-y-4">
            <RideRoute
              own={ride === "own"}
              from={area?.name}
              to={property.districtName}
              minutes={tripMinutes}
              setOff={setOff}
              map={
                spot && (
                  <TripMap
                    googleKey={mapKey}
                    homes={[{ id: property.id, title: spot.area ? `${spot.area} (area)` : "Home (approximate)", at: spot.at, exact: false }]}
                    start={start}
                    areaCentre={area?.centre ?? undefined}
                    startLabel={ride === "own" ? "Start" : "Pickup"}
                    onStart={chooseStart}
                  />
                )
              }
              mapNote={
                (spot?.area ? "This home has no map pin yet, so the map shows the middle of its area." : "The home's spot is approximate. You see the exact one once your booking is confirmed.") +
                (ride === "own" ? " We don't save where you start from." : " Your pickup spot is saved with the booking for your driver and our team, and deleted after the inspection.")
              }
              google={Boolean(mapKey)}
              mapShown={mapShown}
              onMap={setMapShown}
              when={startsAt ? `${day ? formatInspectionDay(day) : formatInspectionDate(startsAt)} · ${formatInspectionTime(startsAt)}` : undefined}
            />

            <ul className="space-y-3" aria-label="Rides">
              {rides.map((r) => {
                const selected = r.id === ride;
                return (
                  <li key={r.id}>
                    <RideRow
                      selected={selected}
                      onSelect={() => setRide(r.id)}
                      icon={<RideArt vehicle={r.vehicle} name={r.name} className="w-10" />}
                      title={r.name}
                      detail={r.description ?? `${RIDE_VEHICLE_LABELS[r.vehicle]} · ${r.seats === 1 ? "1 person" : `up to ${r.seats} people`}`}
                      price={feeText(fee + r.priceNaira)}
                      priceNote={r.priceNaira > 0 ? `ride ${formatNaira(r.priceNaira)}` : "ride free"}
                    />
                  </li>
                );
              })}
              <li>
                <RideRow
                  selected={ride === "own"}
                  onSelect={() => setRide("own")}
                  icon={<PersonStanding className="size-6 text-primary-ink" aria-hidden="true" />}
                  title="Own transport"
                  detail="Meet us at the gate"
                  price={feeText(fee)}
                  priceNote="no ride"
                />
              </li>
            </ul>

            {ride === "own" ? (
              <div className="space-y-2 rounded-2xl border bg-card p-4">
                <Field label="Where are you coming from? (optional)" htmlFor="wiz-from">
                  <Select id="wiz-from" value={pickupArea} onChange={(e) => chooseArea(e.target.value)}>
                    <option value="">Choose an area</option>
                    {pickupAreas.map((a) => (
                      <option key={a.slug} value={a.slug}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <p className="text-xs text-muted-foreground">Only used to show your trip time here. We don&apos;t save it.</p>
              </div>
            ) : (
              <div className="space-y-3 rounded-2xl border bg-card p-4">
                <p className="font-semibold">Where should we pick you up?</p>
                {vehicle && vehicle.seats > 1 && (
                  <div className="flex items-center justify-between gap-3">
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
                <div className="grid gap-3 sm:grid-cols-[11rem_1fr]">
                  <Field label="Pickup area" htmlFor="wiz-area">
                    <Select id="wiz-area" value={pickupArea} onChange={(e) => chooseArea(e.target.value)}>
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
                    />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground">
                  {setOff ? `We pick you up around ${setOff}.` : "We pick you up about 45 minutes before your time, or earlier for a longer drive."}
                </p>
              </div>
            )}
            {drive && (
              <p className="text-xs text-muted-foreground">
                Trip times are between areas and allow for some traffic; rush hour can take longer. Road data ©{" "}
                <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">
                  OpenStreetMap contributors
                </a>
                .
              </p>
            )}
          </div>
        </PickerSheet>
      )}
    </div>
  );
}

/** A tappable field box: small label on top, the choice underneath, an icon on the right. */
function FieldBox({
  label,
  value,
  placeholder,
  icon: Icon,
  onClick,
  disabled,
  error,
}: {
  label: string;
  value?: string;
  placeholder: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;
  onClick: () => void;
  disabled?: boolean;
  error?: string;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-haspopup="dialog"
        className={cn(
          "flex min-h-16 w-full items-center gap-3 rounded-2xl border bg-background px-4 py-2.5 text-left transition-colors hover:border-foreground disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border",
          error && "border-destructive"
        )}
      >
        <span className="min-w-0 flex-1">
          {value ? (
            <>
              <span className="block text-xs text-muted-foreground">{label}</span>
              <span className="block truncate text-base font-semibold">{value}</span>
            </>
          ) : (
            <span className="block text-base text-muted-foreground">
              <span className="sr-only">{label}: </span>
              {placeholder}
            </span>
          )}
        </span>
        <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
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

function SummaryRow({ label, value, detail, onChange }: { label: string; value: string; detail?: string; onChange: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3.5">
      <div className="min-w-0">
        <dt className="font-semibold">{label}</dt>
        <dd className="text-sm">{value}</dd>
        {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
      </div>
      <button type="button" onClick={onChange} className="shrink-0 rounded-full bg-muted px-4 py-2 text-sm font-semibold hover:bg-muted/70">
        Change <span className="sr-only">{label.toLowerCase()}</span>
      </button>
    </div>
  );
}

/**
 * The trip at the top of the ride chooser (owner's mockup, 21 Dec 2026): a
 * drawn route over a dotted map pattern, the pickup and the listing's area,
 * the drive time between the two areas (owner, 25 Dec 2026), when to set off
 * and the inspection time. A drawing until the customer asks for the map
 * (29 Dec 2026), where they can set the pickup spot and see the road.
 * Nothing of ours may cover Google's logo or credits.
 */
function RideRoute({
  own,
  from,
  to,
  minutes,
  setOff,
  when,
  map,
  mapNote,
  google,
  mapShown,
  onMap,
}: {
  own: boolean;
  from?: string;
  to: string;
  minutes: number | null;
  setOff?: string;
  when?: string;
  /** Absent when we hold no position for the home. */
  map?: React.ReactNode;
  mapNote: string;
  google: boolean;
  mapShown: boolean;
  onMap: (shown: boolean) => void;
}) {
  const open = mapShown && !!map;
  return (
    <div className="relative overflow-hidden rounded-3xl bg-muted [background-image:radial-gradient(hsl(var(--foreground)/0.12)_1px,transparent_1px)] [background-size:14px_14px]">
      {open ? (
        map
      ) : (
        <>
          {when && (
            <span className="absolute left-3 top-3 z-10 rounded-full bg-background px-3 py-1 text-xs font-semibold shadow-sm">{when}</span>
          )}
          <svg viewBox="0 0 300 110" className="h-28 w-full" aria-hidden="true" preserveAspectRatio="none">
            <path d="M30 120 C 110 105, 150 40, 262 30" fill="none" className="stroke-success" strokeWidth="5" strokeLinecap="round" />
            <circle cx="262" cy="30" r="8" className="fill-foreground" />
          </svg>
        </>
      )}
      <div className={cn("relative mx-3 mb-3 space-y-2 rounded-2xl bg-background p-3 shadow-card", open ? "mt-3" : "-mt-6")}>
        <p className="flex items-center gap-2.5 text-sm font-semibold">
          <span className="size-3 shrink-0 rounded-full bg-success" aria-hidden="true" />
          <span className="sr-only">From: </span>
          {from ?? <span className="font-normal text-muted-foreground">{own ? "Your own way" : "Choose where we pick you up"}</span>}
        </p>
        <p className="flex items-center gap-2.5 text-sm font-semibold">
          <span className="size-3 shrink-0 rounded-sm bg-foreground" aria-hidden="true" />
          <span className="sr-only">To: </span>
          {to}, Abuja
        </p>
        {minutes !== null && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t pt-2 text-sm" aria-live="polite">
            <Clock className="size-4 text-success" aria-hidden="true" />
            <span>
              Allow <strong>{formatTripMinutes(minutes)}</strong>
            </span>
            {setOff && <span className="text-muted-foreground">{own ? `leave by about ${setOff}` : `pickup around ${setOff}`}</span>}
          </p>
        )}
        {map && (
          <div className="space-y-1.5 border-t pt-2">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onMap(!open)}
              className="flex min-h-10 w-full items-center justify-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors hover:border-success"
            >
              <MapPin className="size-4 text-success" aria-hidden="true" />
              {open ? "Hide map" : own ? "See the home and your route" : "Set your pickup on the map"}
            </button>
            <p className="text-xs text-muted-foreground">
              {open && `${mapNote} `}
              {google ? "The map comes from Google, which may set its own cookies. A spot you set is sent to Google to draw the road." : "The map is OpenStreetMap's."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/** One ride option, as a full-width row: icon, name, detail, and the total on the right. */
function RideRow({
  selected,
  onSelect,
  icon,
  title,
  detail,
  price,
  priceNote,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  detail: string;
  price?: string;
  priceNote?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-3 rounded-3xl border-2 p-3 text-left transition-colors",
        selected ? "border-success bg-success/10" : "border-border bg-card hover:border-success/50"
      )}
    >
      <span className={cn("grid size-14 shrink-0 place-items-center rounded-2xl", selected ? "bg-success/20" : "bg-background")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-semibold">
          {title}
          {selected && (
            <span className="grid size-5 place-items-center rounded-full bg-success text-success-foreground">
              <Check className="size-3.5" aria-hidden="true" />
            </span>
          )}
        </span>
        <span className="block truncate text-sm text-muted-foreground">{detail}</span>
      </span>
      {price && (
        <span className="shrink-0 text-right">
          <span className="block font-display text-base font-bold">{price}</span>
          {priceNote && <span className="block text-[0.7rem] text-muted-foreground">{priceNote}</span>}
        </span>
      )}
    </button>
  );
}
