import Link from "next/link";
import { InspectionStatusBadge } from "@/frontend/components/inspections/status-badge";
import { formatInspectionWindow } from "@/shared/inspections/format";
import type { OrganizationInspection } from "@/shared/inspections/types";

/**
 * Inspections an OCHWORLD property assistant is showing on the organization's
 * listings. Customer details stay with OCHWORLD (migration 25).
 */
export function OrganizationInspections({
  organizationId,
  organizationName,
  inspections,
}: {
  organizationId: string;
  organizationName: string;
  inspections: OrganizationInspection[];
}) {
  const now = Date.now();
  const upcoming = inspections.filter((i) => new Date(i.endsAt).getTime() > now && i.status === "confirmed");
  return (
    <section className="space-y-3 rounded-lg border bg-background p-4 shadow-card sm:p-6" aria-labelledby={`insp-${organizationId}`}>
      <div>
        <h2 id={`insp-${organizationId}`} className="text-base font-bold">
          Upcoming inspections on {organizationName}&apos;s listings
        </h2>
        <p className="text-sm text-muted-foreground">An OCHWORLD property assistant shows the property. Customer details stay with OCHWORLD.</p>
      </div>
      {upcoming.length === 0 ? (
        <p className="text-sm text-muted-foreground">None booked right now.</p>
      ) : (
        <ul className="divide-y text-sm">
          {upcoming.map((i) => (
            <li key={`${i.reference}-${i.propertySlug}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="font-semibold">{formatInspectionWindow(i.startsAt, i.endsAt)}</span>
              <Link href={`/properties/${i.propertySlug}`} className="hover:underline">
                {i.propertyTitle}
              </Link>
              <span className="text-muted-foreground">
                {i.typeName ? `${i.typeName} · ` : ""}
                {i.reference}
              </span>
              <InspectionStatusBadge status={i.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
