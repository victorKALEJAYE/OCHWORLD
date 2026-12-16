import { prioritiseTrips, type PrioritisedTrip, type Trip } from "@/algorithms/transport-allocation";
import { getInspectionSettings } from "@/backend/inspections/queries";
import type { TransportTrip } from "@/shared/transport";
import { getTransportTrips } from "./queries";

export type WorkItem = PrioritisedTrip<Trip & { data: TransportTrip }>;

/** The trips the viewer may handle, most pressing first. Null on a database without migration 22. */
export async function getTransportWorkList(now = new Date()): Promise<WorkItem[] | null> {
  const [trips, settings] = await Promise.all([getTransportTrips(), getInspectionSettings().catch(() => null)]);
  if (!trips) return null;
  return prioritiseTrips(
    trips.map((t) => ({
      id: t.id,
      status: t.status,
      startsAt: new Date(t.booking.startsAt),
      bookingConfirmed: t.booking.status === "confirmed",
      refundDue: t.refundStatus === "due",
      data: t,
    })),
    now,
    { urgentWithinHours: 24, leadMinutes: settings?.transportLeadMinutes ?? 45 }
  );
}
