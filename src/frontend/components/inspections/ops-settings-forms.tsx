"use client";

import { useActionState, useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";
import { Input } from "@/frontend/components/ui/input";
import { Select } from "@/frontend/components/ui/select";
import {
  addClosure,
  addTimeOff,
  deleteClosure,
  deleteTimeOff,
  saveAssistant,
  saveExtraHomes,
  saveInspectionSettings,
  saveInspectionType,
  saveOperatingHours,
  saveVehicle,
  type AdminFormState,
} from "@/backend/inspections/admin-actions";
import type {
  InspectionAssistant,
  InspectionSettings,
  InspectionType,
  InspectionVehicle,
  OperatingHours,
  TimeOff,
} from "@/shared/inspections/types";
import { EXTRA_HOMES_PRICING_LABELS } from "@/shared/inspections/homes";
import { WEEKDAYS } from "@/shared/inspections/types";

type Action = (prev: AdminFormState, f: FormData) => Promise<AdminFormState>;

function useForm(action: Action) {
  return useActionState<AdminFormState, FormData>(action, { status: "idle" });
}

function Status({ state }: { state: AdminFormState }) {
  if (state.status === "idle") return null;
  return (
    <p role="status" className={state.status === "success" ? "text-sm text-success" : "text-sm text-destructive"}>
      {state.message}
    </p>
  );
}

function Save({ pending, label = "Save" }: { pending: boolean; label?: string }) {
  return (
    <Button type="submit" size="sm" disabled={pending}>
      {pending && <Loader2 className="animate-spin" aria-hidden="true" />} {label}
    </Button>
  );
}

function NumberField({ name, label, value, hint, min = 0, max }: { name: string; label: string; value: number; hint?: string; min?: number; max?: number }) {
  return (
    <label className="space-y-1 text-sm font-semibold">
      {label}
      <Input type="number" name={name} defaultValue={value} min={min} max={max} className="h-9" required />
      {hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}

function Check({ name, label, defaultChecked }: { name: string; label: string; defaultChecked: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-4" /> {label}
    </label>
  );
}

export function SettingsForm({ settings: s }: { settings: InspectionSettings }) {
  const [state, action, pending] = useForm(saveInspectionSettings);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <NumberField name="hold_minutes" label="Hold length (minutes)" value={s.holdMinutes} min={2} max={120} hint="How long a chosen time is kept while the customer pays." />
        <NumberField name="min_notice_hours" label="Minimum notice (hours)" value={s.minNoticeHours} max={336} />
        <NumberField name="max_advance_days" label="Book up to (days ahead)" value={s.maxAdvanceDays} min={1} max={365} />
        <NumberField name="slot_step_minutes" label="Times offered every (minutes)" value={s.slotStepMinutes} min={5} max={240} />
        <NumberField name="travel_buffer_minutes" label="Travel between districts (minutes)" value={s.travelBufferMinutes} max={480} hint="Used when no exact drive time is set." />
        <NumberField name="same_district_travel_minutes" label="Travel within a district (minutes)" value={s.sameDistrictTravelMinutes} max={480} />
        <NumberField name="transport_lead_minutes" label="Vehicle pickup drive (minutes)" value={s.transportLeadMinutes} max={480} />
        <NumberField name="transport_return_minutes" label="Vehicle return drive (minutes)" value={s.transportReturnMinutes} max={480} />
        <NumberField name="cancellation_cutoff_hours" label="Free changes until (hours before)" value={s.cancellationCutoffHours} max={336} />
      </div>
      <Check
        name="online_payment_required"
        label="Require online payment with Paystack (leave off until Paystack keys are set; customers then confirm and pay the team directly)"
        defaultChecked={s.onlinePaymentRequired}
      />
      <Check name="allow_group_inspections" label="Allow several customers to inspect the same property at the same time" defaultChecked={s.allowGroupInspections} />
      <div className="flex items-center gap-3">
        <Save pending={pending} />
        <Status state={state} />
      </div>
    </form>
  );
}

/** Several homes in one trip: on or off, and how the extra ones are charged. */
export function ExtraHomesForm({ settings: s }: { settings: InspectionSettings }) {
  const [state, action, pending] = useForm(saveExtraHomes);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="space-y-1 text-sm font-semibold">
          How extra homes are charged
          <Select name="extra_homes_pricing" defaultValue={s.extraHomesPricing} className="h-9">
            {Object.entries(EXTRA_HOMES_PRICING_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </label>
        <NumberField name="extra_home_price" label="Amount for each extra home (₦)" value={s.extraHomePrice} hint="Used only with “Set amount for each extra home”." />
        <NumberField name="max_homes" label="Most homes in one trip" value={s.maxHomes} min={2} max={5} hint="The first home counts. 5 at most." />
      </div>
      <div className="flex items-center gap-3">
        <Save pending={pending} />
        <Status state={state} />
      </div>
    </form>
  );
}

export function HoursForm({ hours }: { hours: OperatingHours[] }) {
  const [state, action, pending] = useForm(saveOperatingHours);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-2">
        {WEEKDAYS.map((name, d) => {
          const h = hours.find((x) => x.weekday === d);
          return (
            <div key={d} className="grid grid-cols-[7rem_auto_1fr_1fr] items-center gap-2 text-sm">
              <span className="font-semibold">{name}</span>
              <input type="checkbox" name={`open_${d}`} defaultChecked={!!h?.opensAt} aria-label={`Open on ${name}`} className="size-4" />
              <Input type="time" name={`opens_${d}`} defaultValue={h?.opensAt ?? "09:00"} className="h-9" aria-label={`${name} opens`} />
              <Input type="time" name={`closes_${d}`} defaultValue={h?.closesAt ?? "17:00"} className="h-9" aria-label={`${name} closes`} />
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3">
        <Save pending={pending} />
        <Status state={state} />
      </div>
    </form>
  );
}

export function TypeForm({ type }: { type?: InspectionType }) {
  const [state, action, pending] = useForm(saveInspectionType);
  return (
    <form action={action} className="space-y-3 rounded-lg border bg-background p-4">
      {type && <input type="hidden" name="id" value={type.id} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="space-y-1 text-sm font-semibold lg:col-span-2">
          Name
          <Input name="name" defaultValue={type?.name} required className="h-9" />
        </label>
        <NumberField name="duration_minutes" label="Minutes" value={type?.durationMinutes ?? 45} min={10} max={480} />
        <NumberField name="prep_minutes" label="Prep minutes" value={type?.prepMinutes ?? 15} max={240} />
        <NumberField name="price" label="Fee (₦)" value={type?.price ?? 10000} />
      </div>
      <label className="block space-y-1 text-sm font-semibold">
        Description
        <Input name="description" defaultValue={type?.description} maxLength={300} className="h-9" />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <input type="hidden" name="sort_order" value={type?.sortOrder ?? 0} />
        <input type="hidden" name="mode" value={type?.mode ?? "physical"} />
        <Check name="is_active" label="Offered to customers" defaultChecked={type?.isActive ?? true} />
        <Save pending={pending} label={type ? "Save" : "Add type"} />
        <Status state={state} />
      </div>
    </form>
  );
}

export function AssistantForm({ assistant, districts }: { assistant?: InspectionAssistant; districts: { id: number; name: string }[] }) {
  const [state, action, pending] = useForm(saveAssistant);
  const days = assistant?.workDays ?? [1, 2, 3, 4, 5, 6];
  return (
    <form action={action} className="space-y-3 rounded-lg border bg-background p-4">
      {assistant && <input type="hidden" name="id" value={assistant.id} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="space-y-1 text-sm font-semibold">
          Name
          <Input name="name" defaultValue={assistant?.name} required className="h-9" />
        </label>
        <label className="space-y-1 text-sm font-semibold">
          Phone
          <Input name="phone" type="tel" defaultValue={assistant?.phone} className="h-9" />
        </label>
        <label className="space-y-1 text-sm font-semibold">
          Based in
          <Select name="base_district_id" defaultValue={assistant?.baseDistrictId?.toString() ?? ""} className="h-9">
            <option value="">Anywhere</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="space-y-1 text-sm font-semibold">
          Starts
          <Input type="time" name="starts_at" defaultValue={assistant?.startsAt ?? "09:00"} className="h-9" />
        </label>
        <label className="space-y-1 text-sm font-semibold">
          Finishes
          <Input type="time" name="ends_at" defaultValue={assistant?.endsAt ?? "17:00"} className="h-9" />
        </label>
      </div>
      <details className="text-sm" open={!assistant}>
        <summary className="cursor-pointer font-semibold">
          Areas they look after ({assistant?.areaIds.length ? assistant.areaIds.length : "none: any area"})
        </summary>
        <p className="mt-1 text-xs text-muted-foreground">
          Bookings in these areas go to them first, and they can see all of them. Leave empty for someone who goes anywhere.
        </p>
        <div className="mt-2 grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto sm:grid-cols-3 lg:grid-cols-5">
          {districts.map((d) => (
            <label key={d.id} className="flex items-center gap-1.5">
              <input type="checkbox" name="area_ids" value={d.id} defaultChecked={assistant?.areaIds.includes(d.id)} className="size-4" /> {d.name}
            </label>
          ))}
        </div>
      </details>
      <fieldset className="flex flex-wrap gap-3 text-sm">
        <legend className="mb-1 font-semibold">Works on</legend>
        {WEEKDAYS.map((name, d) => (
          <label key={d} className="flex items-center gap-1.5">
            <input type="checkbox" name="work_days" value={d} defaultChecked={days.includes(d)} className="size-4" /> {name.slice(0, 3)}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-4">
        <Check name="is_active" label="Active" defaultChecked={assistant?.isActive ?? true} />
        <Save pending={pending} label={assistant ? "Save" : "Add assistant"} />
        <Status state={state} />
      </div>
    </form>
  );
}

export function VehicleForm({ vehicle }: { vehicle?: InspectionVehicle }) {
  const [state, action, pending] = useForm(saveVehicle);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3 rounded-lg border bg-background p-4">
      {vehicle && <input type="hidden" name="id" value={vehicle.id} />}
      <label className="min-w-48 flex-1 space-y-1 text-sm font-semibold">
        Vehicle
        <Input name="name" defaultValue={vehicle?.name} placeholder="e.g. Toyota Sienna (ABC-123XY)" required className="h-9" />
      </label>
      <label className="w-24 space-y-1 text-sm font-semibold">
        Seats
        <Input type="number" name="seats" defaultValue={vehicle?.seats ?? 4} min={1} max={60} className="h-9" />
      </label>
      <Check name="is_active" label="Active" defaultChecked={vehicle?.isActive ?? true} />
      <Save pending={pending} label={vehicle ? "Save" : "Add vehicle"} />
      <Status state={state} />
    </form>
  );
}

export function TimeOffForm({ assistants, vehicles }: { assistants: InspectionAssistant[]; vehicles: InspectionVehicle[] }) {
  const [state, action, pending] = useForm(addTimeOff);
  return (
    <form action={action} className="grid gap-3 rounded-lg border bg-background p-4 sm:grid-cols-2 lg:grid-cols-5">
      <label className="space-y-1 text-sm font-semibold">
        Who
        <Select name="resource" required className="h-9" defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {assistants.map((a) => (
            <option key={a.id} value={`assistant:${a.id}`}>
              {a.name}
            </option>
          ))}
          {vehicles.map((v) => (
            <option key={v.id} value={`vehicle:${v.id}`}>
              {v.name} (vehicle)
            </option>
          ))}
        </Select>
      </label>
      <label className="space-y-1 text-sm font-semibold">
        From
        <Input type="datetime-local" name="from" required className="h-9" />
      </label>
      <label className="space-y-1 text-sm font-semibold">
        Until
        <Input type="datetime-local" name="to" required className="h-9" />
      </label>
      <label className="space-y-1 text-sm font-semibold">
        Reason
        <Input name="reason" maxLength={120} placeholder="Leave, servicing…" className="h-9" />
      </label>
      <div className="flex items-end gap-3">
        <Save pending={pending} label="Add" />
      </div>
      <div className="sm:col-span-2 lg:col-span-5">
        <Status state={state} />
      </div>
    </form>
  );
}

export function ClosureForm() {
  const [state, action, pending] = useForm(addClosure);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="space-y-1 text-sm font-semibold">
        Date
        <Input type="date" name="day" required className="h-9" />
      </label>
      <label className="min-w-48 flex-1 space-y-1 text-sm font-semibold">
        Reason
        <Input name="reason" maxLength={120} placeholder="e.g. Public holiday" className="h-9" />
      </label>
      <Save pending={pending} label="Close this day" />
      <Status state={state} />
    </form>
  );
}

export function DeleteButton({ kind, id, label }: { kind: "timeoff" | "closure"; id: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      aria-label={label}
      disabled={pending}
      onClick={() => start(() => (kind === "timeoff" ? deleteTimeOff(id) : deleteClosure(id)))}
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
    </Button>
  );
}

export type { TimeOff };
