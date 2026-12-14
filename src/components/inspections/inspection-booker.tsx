"use client";

import { useCallback, useState, useTransition } from "react";
import Link from "next/link";
import { CalendarCheck, Loader2 } from "lucide-react";
import { SlotPicker } from "@/components/inspections/slot-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { holdInspection } from "@/server/inspections/actions";
import { formatInspectionTime } from "@/shared/inspections/format";
import type { InspectionType } from "@/shared/inspections/types";
import { formatNaira } from "@/shared/format";
import type { TransportType } from "@/shared/transport";
import { vehicleChoices } from "@/algorithms/transport-allocation";

type Props = {
  propertyId: string;
  propertySlug: string;
  types: InspectionType[];
  /** Vehicle types on offer, each with its flat price. Empty: no transport. */
  transportTypes: TransportType[];
  holdMinutes: number;
  /** Online payment switched off: confirm now, pay the OCHWORLD team later. */
  payLater?: boolean;
  signedIn: boolean;
  defaultName?: string;
};

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`);

/**
 * "Schedule an Inspection" on the property page. Choosing a time writes
 * nothing; "Reserve" asks the database to hold the property and an assistant
 * together (and records the transport request), then opens the booking to pay.
 */
export function InspectionBooker({ propertyId, propertySlug, types, transportTypes, holdMinutes, payLater = false, signedIn, defaultName }: Props) {
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const [needsTransport, setNeedsTransport] = useState(false);
  const [startsAt, setStartsAt] = useState<string>();
  const [pickup, setPickup] = useState("");
  const [passengers, setPassengers] = useState(1);
  const [chosenTypeId, setChosenTypeId] = useState<string>();
  const [name, setName] = useState(defaultName ?? "");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [refreshKey, setRefreshKey] = useState(0);
  // One key per attempt: a double click or resend returns the same booking.
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const [pending, startTransition] = useTransition();
  const onSlot = useCallback((v: string | undefined) => setStartsAt(v), []);

  const type = types.find((t) => t.id === typeId);
  if (!type) return null;
  // The cheapest type that fits is suggested; the customer can pick a bigger one.
  const choices = vehicleChoices(transportTypes, passengers);
  const vehicle = (choices.find((c) => c.type.id === chosenTypeId && c.fits) ?? choices.find((c) => c.recommended))?.type;
  const maxSeats = Math.max(1, ...transportTypes.filter((t) => t.isActive).map((t) => t.seats));
  const cheapest = Math.min(...transportTypes.filter((t) => t.isActive).map((t) => t.priceNaira));
  const transportPrice = needsTransport && vehicle ? vehicle.priceNaira : 0;
  const total = type.price + transportPrice;

  function reserve() {
    if (!startsAt) return;
    setMessage(undefined);
    startTransition(async () => {
      const res = await holdInspection({
        propertyId,
        typeId,
        startsAt,
        needsTransport,
        pickup: needsTransport ? pickup : undefined,
        transportTypeId: needsTransport && vehicle?.id ? vehicle.id : undefined,
        passengers: needsTransport ? passengers : undefined,
        contactName: name,
        contactPhone: phone,
        idempotencyKey,
      });
      // Only reached on failure (success redirects to the booking).
      setMessage(res.message);
      setFieldErrors(res.fieldErrors ?? {});
      if (!res.fieldErrors) {
        setStartsAt(undefined);
        setRefreshKey((k) => k + 1);
        setIdempotencyKey(newKey());
      }
    });
  }

  return (
    <div className="space-y-5">
      {types.length > 1 && (
        <div className="space-y-1.5">
          <label htmlFor="insp-type" className="text-sm font-semibold">
            Inspection type
          </label>
          <Select
            id="insp-type"
            value={typeId}
            onChange={(e) => {
              setTypeId(e.target.value);
              setStartsAt(undefined);
            }}
          >
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {t.durationMinutes} min · {t.price === 0 ? "Free" : formatNaira(t.price)}
              </option>
            ))}
          </Select>
        </div>
      )}
      {type.description && <p className="text-sm text-muted-foreground">{type.description}</p>}

      {choices.length > 0 && (
      <label className="flex items-start gap-3 rounded-lg border bg-background p-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[hsl(var(--primary))]"
          checked={needsTransport}
          onChange={(e) => setNeedsTransport(e.target.checked)}
        />
        <span>
          <span className="block font-semibold">I need transport</span>
          <span className="text-muted-foreground">
            We pick you up and bring you back
            {Number.isFinite(cheapest) && cheapest > 0 ? `, from ${formatNaira(cheapest)}` : ""}. The OCHWORLD team arranges the driver and
            sends you their details before the day.
          </span>
        </span>
      </label>
      )}
      {needsTransport && vehicle && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="insp-passengers" className="text-sm font-semibold">
              People travelling
            </label>
            <Input
              id="insp-passengers"
              type="number"
              min={1}
              max={maxSeats}
              value={passengers}
              onChange={(e) => setPassengers(Math.min(maxSeats, Math.max(1, Number(e.target.value) || 1)))}
            />
          </div>
          {choices.length > 1 && (
            <div className="space-y-1.5">
              <label htmlFor="insp-vehicle" className="text-sm font-semibold">
                Vehicle
              </label>
              <Select id="insp-vehicle" value={vehicle.id} onChange={(e) => setChosenTypeId(e.target.value)}>
                {choices.map((c) => (
                  <option key={c.type.id} value={c.type.id} disabled={!c.fits}>
                    {c.type.name} · up to {c.type.seats} · {formatNaira(c.type.priceNaira)}
                    {c.fits ? "" : " (too small)"}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
      )}
      {needsTransport && (
        <div className="space-y-1.5">
          <label htmlFor="insp-pickup" className="text-sm font-semibold">
            Pickup place in Abuja
          </label>
          <Input
            id="insp-pickup"
            value={pickup}
            onChange={(e) => setPickup(e.target.value)}
            placeholder="e.g. Jabi Lake Mall, main entrance"
            aria-invalid={!!fieldErrors.pickup}
          />
          {fieldErrors.pickup && <p className="text-xs text-destructive">{fieldErrors.pickup}</p>}
        </div>
      )}

      <SlotPicker
        propertyId={propertyId}
        typeId={typeId}
        needsTransport={needsTransport}
        value={startsAt}
        onChange={onSlot}
        refreshKey={refreshKey}
      />

      {message && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {message}
          {!Object.keys(fieldErrors).length && " The list above now shows the times still free."}
        </p>
      )}

      {startsAt && (
        <div className="space-y-4 rounded-xl bg-muted p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="insp-name" className="text-sm font-semibold">
                Your name
              </label>
              <Input id="insp-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-invalid={!!fieldErrors.contactName} />
              {fieldErrors.contactName && <p className="text-xs text-destructive">{fieldErrors.contactName}</p>}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="insp-phone" className="text-sm font-semibold">
                Phone
              </label>
              <Input
                id="insp-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
                placeholder="0803 000 0000"
                aria-invalid={!!fieldErrors.contactPhone}
              />
              {fieldErrors.contactPhone && <p className="text-xs text-destructive">{fieldErrors.contactPhone}</p>}
            </div>
          </div>
          <dl className="space-y-1 text-sm">
            <Row label={`${type.name}, ${formatInspectionTime(startsAt)}`} value={type.price === 0 ? "Free" : formatNaira(type.price)} />
            {needsTransport && vehicle && <Row label={`Transport (${vehicle.name})`} value={transportPrice === 0 ? "Free" : formatNaira(transportPrice)} />}
            <div className="flex justify-between border-t pt-2 font-bold">
              <dt>Total</dt>
              <dd>{total === 0 ? "Free" : formatNaira(total)}</dd>
            </div>
          </dl>
          {signedIn ? (
            <Button type="button" className="w-full" onClick={reserve} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CalendarCheck aria-hidden="true" />}
              {total === 0 || payLater ? "Reserve this time" : `Reserve and pay ${formatNaira(total)}`}
            </Button>
          ) : (
            <Link
              href={`/sign-in?next=${encodeURIComponent(`/properties/${propertySlug}#inspection`)}`}
              className={buttonVariants({ className: "w-full" })}
            >
              Sign in to book this time
            </Link>
          )}
          <p className="text-xs text-muted-foreground">
            We hold the time for {holdMinutes} minutes while you {total === 0 || payLater ? "confirm" : "pay"}. If it isn&apos;t completed, the time is released.
            {payLater && total > 0 && " Online payment is coming soon: for now the OCHWORLD team will contact you to arrange payment."}
          </p>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
