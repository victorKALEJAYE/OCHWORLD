import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CalendarDays, List, Settings } from "lucide-react";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { OpsBookingActions } from "@/frontend/components/inspections/ops-booking-actions";
import { RunInspection } from "@/frontend/components/inspections/run-inspection";
import { InspectionStatusBadge, PaymentBadge } from "@/frontend/components/inspections/status-badge";
import { buttonVariants } from "@/frontend/components/ui/button";
import { Input } from "@/frontend/components/ui/input";
import { Select } from "@/frontend/components/ui/select";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { formatNaira } from "@/shared/format";
import { formatInspectionDay, formatInspectionTime, inspectionToday } from "@/shared/inspections/format";
import { getAssistants, getInspectionConflicts, getVehicles, searchInspections } from "@/backend/inspections/queries";
import { canStartInspection, tripTitle } from "@/shared/inspections/homes";
import { ATTENTION_LABELS, STATUS_LABELS, type InspectionBooking, type InspectionStatus } from "@/shared/inspections/types";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Operations" };

type Props = {
  searchParams: Promise<{ view?: string; day?: string; days?: string; status?: string; assistant?: string; q?: string; agency?: string }>;
};

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00+01:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const startOf = (day: string) => `${day}T00:00:00+01:00`;

/**
 * The operations calendar: every inspection, who is doing it, what needs
 * fixing. Day view shows one column per assistant; list view filters.
 */
export default async function OperationsPage({ searchParams }: Props) {
  const p = await searchParams;
  const account = await requireOnboardedAccount("/dashboard/operations");
  if (!account.isPlatformAdmin) notFound();

  const view = p.view === "list" ? "list" : "day";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(p.day ?? "") ? p.day! : inspectionToday();
  const span = view === "day" ? 1 : Math.min(Math.max(Number(p.days) || 14, 1), 90);
  const status = (p.status && (p.status === "attention" || p.status in STATUS_LABELS) ? p.status : undefined) as
    | InspectionStatus
    | "attention"
    | undefined;

  let data: Awaited<ReturnType<typeof load>> | null = null;
  try {
    data = await load();
  } catch (error) {
    console.error(error);
  }
  async function load() {
    const [bookings, assistants, vehicles, conflicts, attention] = await Promise.all([
      searchInspections({
        from: startOf(day),
        to: startOf(addDays(day, span)),
        status,
        assistantId: p.assistant || undefined,
        propertyQuery: p.q,
        organization: p.agency,
      }),
      getAssistants(),
      getVehicles(),
      getInspectionConflicts(),
      searchInspections({ status: "attention" }),
    ]);
    return { bookings, assistants, vehicles, conflicts, attention };
  }

  const qs = (extra: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    const all = { view, day, days: p.days, status: p.status, assistant: p.assistant, q: p.q, agency: p.agency, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) sp.set(k, v);
    return `/dashboard/operations?${sp.toString()}`;
  };

  return (
    <>
      <DashboardPageHeader
        eyebrow="OCHWORLD team"
        title="Inspection operations"
        description="All inspection bookings, assistants and vehicles. Times are Abuja time."
        action={
          <Link href="/dashboard/operations/settings" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Settings aria-hidden="true" /> Settings, assistants & vehicles
          </Link>
        }
      />

      {!data ? (
        <ErrorState
          title="We couldn't load inspections"
          description="If inspection booking was just added, the database update may not be live yet."
        />
      ) : (
        <>
          {(data.conflicts.size > 0 || data.attention.length > 0) && (
            <section className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
              <h2 className="flex items-center gap-2 font-bold text-destructive">
                <AlertTriangle className="size-4" aria-hidden="true" /> Needs attention
              </h2>
              <ul className="space-y-1 text-sm">
                {data.attention.map((b) => (
                  <li key={`a-${b.id}`}>
                    <Link href={`/dashboard/inspections/${b.id}`} className="font-semibold underline">
                      {b.reference}
                    </Link>{" "}
                    · {b.property?.title} · {ATTENTION_LABELS[b.needsAttention ?? ""] ?? b.needsAttention}
                  </li>
                ))}
                {[...data.conflicts.entries()].map(([id, reasons]) => (
                  <li key={`c-${id}`}>
                    <Link href={`/dashboard/inspections/${id}`} className="font-semibold underline">
                      Booking
                    </Link>{" "}
                    · {reasons.join("; ")}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <form className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6" action="/dashboard/operations">
            <input type="hidden" name="view" value={view} />
            <label className="text-xs font-semibold">
              {view === "day" ? "Day" : "From"}
              <Input type="date" name="day" defaultValue={day} className="h-9" />
            </label>
            {view === "list" && (
              <label className="text-xs font-semibold">
                Days
                <Input type="number" name="days" min={1} max={90} defaultValue={span} className="h-9" />
              </label>
            )}
            <label className="text-xs font-semibold">
              Status
              <Select name="status" defaultValue={p.status ?? ""} className="h-9">
                <option value="">Any</option>
                {Object.entries(STATUS_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
                <option value="attention">Needs attention</option>
              </Select>
            </label>
            <label className="text-xs font-semibold">
              Assistant
              <Select name="assistant" defaultValue={p.assistant ?? ""} className="h-9">
                <option value="">Any</option>
                {data.assistants.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs font-semibold">
              Property or reference
              <Input name="q" defaultValue={p.q} className="h-9" />
            </label>
            <label className="text-xs font-semibold">
              Property manager
              <Input name="agency" defaultValue={p.agency} className="h-9" />
            </label>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-6">
              <button className={buttonVariants({ size: "sm" })}>Apply</button>
              <Link href={qs({ view: "day" })} className={buttonVariants({ size: "sm", variant: view === "day" ? "secondary" : "outline" })}>
                <CalendarDays aria-hidden="true" /> Day
              </Link>
              <Link href={qs({ view: "list" })} className={buttonVariants({ size: "sm", variant: view === "list" ? "secondary" : "outline" })}>
                <List aria-hidden="true" /> List
              </Link>
              {view === "day" && (
                <span className="ml-auto flex gap-2">
                  <Link href={qs({ day: addDays(day, -1) })} className={buttonVariants({ size: "sm", variant: "ghost" })}>
                    ← Previous
                  </Link>
                  <Link href={qs({ day: addDays(day, 1) })} className={buttonVariants({ size: "sm", variant: "ghost" })}>
                    Next →
                  </Link>
                </span>
              )}
            </div>
          </form>

          {view === "day" ? (
            <DayBoard day={day} {...data} />
          ) : data.bookings.length === 0 ? (
            <p className="text-sm text-muted-foreground">No inspections match these filters.</p>
          ) : (
            <ul className="space-y-3">
              {data.bookings.map((b) => (
                <BookingCard key={b.id} booking={b} {...data!} showDay />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

type BoardData = {
  bookings: InspectionBooking[];
  assistants: Awaited<ReturnType<typeof getAssistants>>;
  vehicles: Awaited<ReturnType<typeof getVehicles>>;
  conflicts: Map<string, string[]>;
};

function DayBoard({ day, bookings, assistants, vehicles, conflicts }: BoardData & { day: string }) {
  const live = bookings.filter((b) => !["cancelled", "expired"].includes(b.status));
  const columns = [
    ...assistants.filter((a) => a.isActive || live.some((b) => b.assistant?.id === a.id)).map((a) => ({ id: a.id, name: a.name, hours: `${a.startsAt}–${a.endsAt}` })),
    { id: "", name: "Unassigned", hours: "" },
  ];
  const other = bookings.filter((b) => ["cancelled", "expired"].includes(b.status));
  return (
    <section className="space-y-4">
      <h2 className="font-bold">{formatInspectionDay(day)}</h2>
      {assistants.length === 0 && (
        <p className="rounded-md bg-muted px-4 py-3 text-sm">
          No property assistants yet, so customers can&apos;t book.{" "}
          <Link href="/dashboard/operations/settings#assistants" className="font-semibold underline">
            Add an assistant
          </Link>
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {columns.map((c) => {
          const jobs = live.filter((b) => (b.assistant?.id ?? "") === c.id);
          if (!c.id && jobs.length === 0) return null;
          return (
            <div key={c.id || "none"} className="panel space-y-3 p-4">
              <div className="flex items-baseline justify-between">
                <h3 className="font-bold">{c.name}</h3>
                <span className="text-xs text-muted-foreground">{jobs.length === 0 ? `Free ${c.hours}` : `${jobs.length} booked · ${c.hours}`}</span>
              </div>
              <ul className="space-y-3">
                {jobs.map((b) => (
                  <BookingCard key={b.id} booking={b} assistants={assistants} vehicles={vehicles} conflicts={conflicts} bookings={[]} compact />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {other.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">{other.length} cancelled or expired</summary>
          <ul className="mt-2 space-y-1">
            {other.map((b) => (
              <li key={b.id}>
                <Link href={`/dashboard/inspections/${b.id}`} className="underline">
                  {b.reference}
                </Link>{" "}
                · {formatInspectionTime(b.startsAt)} · {b.property?.title} · {STATUS_LABELS[b.status]}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function BookingCard({
  booking: b,
  assistants,
  vehicles,
  conflicts,
  compact,
  showDay,
}: BoardData & { booking: InspectionBooking; compact?: boolean; showDay?: boolean }) {
  const problems = conflicts.get(b.id);
  return (
    <li className={cn("space-y-2 rounded-lg border bg-background p-3", problems && "border-destructive/50")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">
          {showDay && `${formatInspectionDay(b.startsAt.slice(0, 10))} · `}
          {formatInspectionTime(b.startsAt)}–{formatInspectionTime(b.endsAt)}
        </span>
        <InspectionStatusBadge status={b.status} />
        <PaymentBadge status={b.paymentStatus} />
      </div>
      <p className="text-sm">
        <Link href={`/dashboard/inspections/${b.id}`} className="font-semibold hover:underline">
          {tripTitle(b.property?.title ?? "Property removed", b.extraHomes.length)}
        </Link>
        <span className="text-muted-foreground">
          {" "}
          · {b.property?.district}
          {b.property?.organizationName && ` · ${b.property.organizationName}`}
        </span>
      </p>
      <p className="text-xs text-muted-foreground">
        {b.reference} · {b.contactName}, {b.contactPhone} · {b.type?.name} · {b.totalPrice === 0 ? "Free" : formatNaira(b.totalPrice)}
        {b.needsTransport && ` · Transport from ${b.pickupDetails}${b.vehicle ? ` (company vehicle: ${b.vehicle.name})` : ""}: see Transport`}
        {!compact && b.assistant && ` · Assistant: ${b.assistant.name}`}
      </p>
      {problems && <p className="text-xs font-semibold text-destructive">{problems.join("; ")}</p>}
      {(b.startedAt || canStartInspection(b.startsAt, b.endsAt)) && <RunInspection booking={b} />}
      <OpsBookingActions
        booking={b}
        assistants={assistants.filter((a) => a.isActive).map((a) => ({ id: a.id, name: a.name }))}
        vehicles={vehicles.filter((v) => v.isActive).map((v) => ({ id: v.id, name: v.name }))}
      />
    </li>
  );
}
