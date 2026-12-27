import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import {
  AssistantForm,
  ClosureForm,
  DeleteButton,
  ExtraHomesForm,
  HoursForm,
  SettingsForm,
  TimeOffForm,
  TypeForm,
  VehicleForm,
} from "@/frontend/components/inspections/ops-settings-forms";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { formatInspectionDate, formatInspectionDay, formatInspectionTime } from "@/shared/inspections/format";
import {
  getAssistants,
  getClosures,
  getDistrictOptions,
  getInspectionSettings,
  getInspectionTypes,
  getOperatingHours,
  getTimeOff,
  getVehicles,
} from "@/backend/inspections/queries";

export const metadata: Metadata = { title: "Inspection settings" };

/** Everything the scheduling rules use, editable by the OCHWORLD team. Nothing is hard-coded. */
export default async function OperationsSettingsPage() {
  const account = await requireOnboardedAccount("/dashboard/operations/settings");
  if (!account.isPlatformAdmin) notFound();

  let data: Awaited<ReturnType<typeof loadAll>> | undefined;
  try {
    data = await loadAll();
  } catch (error) {
    console.error(error);
  }
  async function loadAll() {
    const [settings, hours, types, assistants, vehicles, timeOff, closures, districts] = await Promise.all([
      getInspectionSettings(),
      getOperatingHours(),
      getInspectionTypes(true),
      getAssistants(),
      getVehicles(),
      getTimeOff(),
      getClosures(),
      getDistrictOptions(),
    ]);
    return { settings, hours, types, assistants, vehicles, timeOff, closures, districts };
  }

  if (!data) {
    return <ErrorState title="We couldn't load the inspection settings" description="If inspection booking was just added, the database update may not be live yet." />;
  }
  const d = data;
  const nameOf = (resource: string, id: string) =>
    resource === "assistant" ? d.assistants.find((a) => a.id === id)?.name : d.vehicles.find((v) => v.id === id)?.name;

  return (
    <>
      <DashboardPageHeader
        eyebrow="OCHWORLD team"
        title="Inspection settings"
        description="Prices, opening hours, assistants and vehicles. Changes apply to new bookings straight away; existing bookings keep their price."
        action={
          <Link href="/dashboard/operations" className="text-sm font-semibold text-primary-ink hover:underline">
            ← Operations
          </Link>
        }
      />

      <Section title="Booking rules">
        <SettingsForm settings={data.settings} />
      </Section>

      {/* Owner, 18 Dec 2026: only Physical and Virtual. Land is retired. Rides have their own price (21 Dec 2026). */}
      <Section title="Inspection fees">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            What the customer pays for the inspection. The ride they choose is added on top:{" "}
            <Link href="/dashboard/transport#rides" className="font-semibold text-primary-ink underline">
              set ride prices, including Keke and Executive
            </Link>
            .
          </p>
          {data.types
            .filter((t) => t.slug !== "land")
            .map((t) => (
              <TypeForm key={t.id} type={t} />
            ))}
        </div>
      </Section>

      <Section title="Several homes in one trip" id="homes">
        <p className="text-sm text-muted-foreground">
          Customers booking a physical inspection can add more homes in the same district. The ride is charged once. Each home takes the usual
          inspection time, plus the travel within a district set above.
        </p>
        <ExtraHomesForm settings={data.settings} />
      </Section>

      <Section title="Opening hours (Abuja time)">
        <HoursForm hours={data.hours} />
        <div className="mt-6 space-y-3">
          <h3 className="font-semibold">Closed days</h3>
          <ClosureForm />
          {data.closures.length > 0 && (
            <ul className="divide-y rounded-lg border bg-background text-sm">
              {data.closures.map((c) => (
                <li key={c.day} className="flex items-center justify-between px-3 py-1.5">
                  <span>
                    {formatInspectionDay(c.day)} {c.reason && <span className="text-muted-foreground">· {c.reason}</span>}
                  </span>
                  <DeleteButton kind="closure" id={c.day} label={`Reopen ${c.day}`} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <Section title="Property assistants" id="assistants">
        <div className="space-y-3">
          {data.assistants.length === 0 && (
            <p className="text-sm text-muted-foreground">Add at least one assistant: customers only see times when an assistant is free.</p>
          )}
          {data.assistants.map((a) => (
            <AssistantForm key={a.id} assistant={a} districts={data.districts} />
          ))}
          <details open={data.assistants.length === 0}>
            <summary className="cursor-pointer text-sm font-semibold">Add an assistant</summary>
            <div className="mt-3">
              <AssistantForm districts={data.districts} />
            </div>
          </details>
        </div>
      </Section>

      <Section title="Vehicles">
        <div className="space-y-3">
          {data.vehicles.length === 0 && <p className="text-sm text-muted-foreground">No vehicles yet: customers can&apos;t ask for transport until you add one.</p>}
          {data.vehicles.map((v) => (
            <VehicleForm key={v.id} vehicle={v} />
          ))}
          <VehicleForm />
        </div>
      </Section>

      <Section title="Leave and servicing">
        <TimeOffForm assistants={data.assistants} vehicles={data.vehicles} />
        {data.timeOff.length > 0 && (
          <ul className="mt-3 divide-y rounded-lg border bg-background text-sm">
            {data.timeOff.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                <span>
                  <span className="font-semibold">{nameOf(t.resource, t.resourceId) ?? "Removed"}</span> ·{" "}
                  {t.from && `${formatInspectionDate(t.from)} ${formatInspectionTime(t.from)}`} → {t.to && `${formatInspectionDate(t.to)} ${formatInspectionTime(t.to)}`}
                  {t.reason && <span className="text-muted-foreground"> · {t.reason}</span>}
                </span>
                <DeleteButton kind="timeoff" id={t.id} label="Remove time off" />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

function Section({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="panel scroll-mt-24 space-y-4 p-5 sm:p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}
