"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";
import { Input } from "@/frontend/components/ui/input";
import { Select } from "@/frontend/components/ui/select";
import { arrangeTrip, saveTransportType, type TransportFormState } from "@/backend/transport/actions";
import { RIDE_VEHICLE_LABELS, RIDE_VEHICLES, type TransportRequest, type TransportType } from "@/shared/transport";
import { cn } from "@/shared/utils";

const IDLE: TransportFormState = { status: "idle" };

function Status({ state }: { state: TransportFormState }) {
  if (state.status === "idle") return null;
  return (
    <p role="status" className={cn("text-sm", state.status === "success" ? "text-success" : "text-destructive")}>
      {state.message}
    </p>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="space-y-1 text-sm font-semibold">
      {label}
      {children}
      {hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}

/** Record (or change) who is driving. The customer sees these details. */
export function ArrangeTripForm({ trip }: { trip: TransportRequest }) {
  const [state, action, pending] = useActionState(arrangeTrip, IDLE);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="requestId" value={trip.id} />
      <Field label="Driver's name">
        <Input name="driverName" defaultValue={trip.driverName} required minLength={2} maxLength={100} className="h-9" />
      </Field>
      <Field label="Driver's phone">
        <Input name="driverPhone" type="tel" defaultValue={trip.driverPhone} required minLength={7} maxLength={20} className="h-9" />
      </Field>
      <Field label="Vehicle (optional)">
        <Input name="vehicle" defaultValue={trip.vehicleDetails} maxLength={120} placeholder="e.g. Silver Corolla, ABC-123DE" className="h-9" />
      </Field>
      <Field label="Message to the customer (optional)">
        <Input name="note" defaultValue={trip.note} maxLength={300} placeholder="e.g. Driver calls 30 minutes before" className="h-9" />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />} {trip.driverName ? "Update driver" : "Save driver"}
        </Button>
        <Status state={state} />
      </div>
    </form>
  );
}

/** OCHWORLD team: edit a ride option (Regular, Keke Napep, Comfort or Executive) and its price, added to the inspection fee. */
export function TransportTypeForm({ type }: { type?: TransportType }) {
  const [state, action, pending] = useActionState(saveTransportType, IDLE);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {type && <input type="hidden" name="id" value={type.id} />}
      <Field label="Name">
        <Input name="name" defaultValue={type?.name} placeholder="e.g. SUV" required minLength={2} maxLength={40} className="h-9" />
      </Field>
      <Field label="Price (₦, added to the fee)">
        <Input type="number" name="priceNaira" defaultValue={type?.priceNaira ?? 0} min={0} max={10000000} step={1} required className="h-9" />
      </Field>
      <Field label="Seats">
        <Input type="number" name="seats" defaultValue={type?.seats ?? 4} min={1} max={60} required className="h-9" />
      </Field>
      <Field label="Vehicle">
        <Select name="vehicle" defaultValue={type?.vehicle ?? "car"} className="h-9">
          {RIDE_VEHICLES.map((v) => (
            <option key={v} value={v}>
              {RIDE_VEHICLE_LABELS[v]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Order in the list">
        <Input type="number" name="sortOrder" defaultValue={type?.sortOrder ?? 0} min={0} max={999} className="h-9" />
      </Field>
      <div className="sm:col-span-2 lg:col-span-5">
        <Field label="Description (optional)">
          <Input name="description" defaultValue={type?.description} maxLength={200} className="h-9" />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-5">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={type?.isActive ?? true} className="size-4" /> Customers can choose this ride
        </label>
        <Button type="submit" size="sm" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />} {type ? "Save" : "Add vehicle type"}
        </Button>
        <Status state={state} />
      </div>
    </form>
  );
}
