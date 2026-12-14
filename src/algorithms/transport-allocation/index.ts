/**
 * Transport recommendations (proposal §8.2). Explains and orders; the
 * database decides prices and who may change a trip (ADR-0004). Drivers are
 * arranged by hand (owner's choice, 14 Dec 2026), so this module suggests a
 * vehicle type and orders the team's work list. It does not pick drivers.
 */
import { TRANSPORT_DEFAULTS } from "./config";

export { TRANSPORT_DEFAULTS } from "./config";

export type VehicleType = { id: string; name: string; seats: number; priceNaira: number; isActive: boolean; sortOrder?: number };

export type TypeChoice = { type: VehicleType; fits: boolean; recommended: boolean; reason: string };

/**
 * Every active type with whether it fits the group and which one is
 * recommended: the cheapest that fits (fewest seats, then the team's order, on a tie).
 * Mirrors the database's choice when the customer doesn't pick one.
 */
export function vehicleChoices(types: VehicleType[], passengers: number): TypeChoice[] {
  const riders = Math.max(1, Math.floor(passengers) || 1);
  const active = types.filter((t) => t.isActive);
  const best = [...active]
    .filter((t) => t.seats >= riders)
    .sort((a, b) => a.priceNaira - b.priceNaira || a.seats - b.seats || (a.sortOrder ?? 0) - (b.sortOrder ?? 0))[0];
  return [...active]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.priceNaira - b.priceNaira)
    .map((type) => {
      const fits = type.seats >= riders;
      return {
        type,
        fits,
        recommended: type.id === best?.id,
        reason: !fits
          ? `Seats ${type.seats}; you need ${riders}`
          : type.id === best?.id
            ? `Cheapest option for ${riders} ${riders === 1 ? "person" : "people"}`
            : `Fits ${riders} (up to ${type.seats})`,
      };
    });
}

export type TripStatus = "requested" | "arranged" | "en_route" | "completed" | "cancelled" | "unavailable";
export type Trip = {
  id: string;
  status: TripStatus;
  /** When the inspection starts. */
  startsAt: Date;
  bookingConfirmed: boolean;
  refundDue: boolean;
};

export type Urgency = "overdue" | "urgent" | "soon" | "later" | "done";
export type PrioritisedTrip<T extends Trip> = { trip: T; urgency: Urgency; pickupAt: Date; reason: string };

const URGENCY_ORDER: Record<Urgency, number> = { overdue: 0, urgent: 1, soon: 2, later: 3, done: 4 };

/**
 * The team's work list, most pressing first:
 * 1. overdue: a refund is due (always first), or pickup time passed and the trip still isn't arranged;
 * 2. urgent: not arranged and pickup within 24 hours;
 * 3. soon: on its way, or arranged and pickup within 24 hours;
 * 4. later: everything else still open;
 * 5. done: completed, cancelled, or unavailable with nothing owed.
 * Within a group, the earliest pickup comes first.
 */
export function prioritiseTrips<T extends Trip>(
  trips: T[],
  now: Date,
  rules: { urgentWithinHours: number; leadMinutes: number } = TRANSPORT_DEFAULTS
): PrioritisedTrip<T>[] {
  const hour = 60 * 60 * 1000;
  return trips
    .map((trip) => {
      const pickupAt = new Date(trip.startsAt.getTime() - rules.leadMinutes * 60 * 1000);
      const hoursLeft = (pickupAt.getTime() - now.getTime()) / hour;
      let urgency: Urgency;
      let reason: string;
      if (trip.refundDue) {
        urgency = "overdue";
        reason = "No car was found and the customer has paid: refund the transport part";
      } else if (["completed", "cancelled", "unavailable"].includes(trip.status)) {
        urgency = "done";
        reason = "Nothing left to do";
      } else if (trip.status === "requested" && !trip.bookingConfirmed) {
        urgency = "later";
        reason = "Booking not confirmed yet";
      } else if (trip.status === "requested" && hoursLeft <= 0) {
        urgency = "overdue";
        reason = "Pickup time has passed and no driver is recorded";
      } else if (trip.status === "requested" && hoursLeft <= rules.urgentWithinHours) {
        urgency = "urgent";
        reason = `Pickup in ${Math.max(1, Math.round(hoursLeft))} h and no driver yet`;
      } else if (trip.status === "en_route" || hoursLeft <= rules.urgentWithinHours) {
        urgency = "soon";
        reason = trip.status === "en_route" ? "On the way" : "Driver arranged; pickup within a day";
      } else {
        urgency = "later";
        reason = trip.status === "requested" ? "Arrange a driver before the day" : "Driver arranged";
      }
      return { trip, urgency, pickupAt, reason };
    })
    .sort(
      (a, b) =>
        URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency] ||
        Number(b.trip.refundDue) - Number(a.trip.refundDue) ||
        a.pickupAt.getTime() - b.pickupAt.getTime()
    );
}
