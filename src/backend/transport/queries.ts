import { createClient } from "@/backend/db/server";
import { DataLoadError } from "@/backend/db/errors";
import { untyped } from "@/backend/db/untyped";
import type { TransportRequest, TransportTrip, TransportType } from "@/shared/transport";
import { areaRelevance } from "@/algorithms/location";
import { getAreas, getTravelTimes } from "@/backend/discovery/queries";

/** Error codes meaning "migration 22 isn't applied to this database yet". */
export const TRANSPORT_NOT_YET = new Set(["42P01", "42703", "42704", "PGRST202", "PGRST205"]);

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

function toType(r: Row): TransportType {
  return {
    id: r.id as string,
    name: r.name as string,
    description: str(r.description),
    seats: r.seats as number,
    priceNaira: r.price_naira as number,
    isActive: r.is_active as boolean,
    sortOrder: r.sort_order as number,
    // Before migration 31 there is no vehicle column: one seat means a motorcycle.
    vehicle:
      r.vehicle === "tricycle" ? "tricycle" : r.vehicle === "motorcycle" || (r.vehicle == null && (r.seats as number) <= 1) ? "motorcycle" : "car",
  };
}

function toRequest(r: Row): TransportRequest {
  return {
    id: r.id as string,
    bookingId: r.booking_id as string,
    categoryName: r.category_name as string,
    passengers: r.passengers as number,
    pickupDetails: r.pickup_details as string,
    priceNaira: r.price_naira as number,
    status: r.status as TransportRequest["status"],
    driverName: str(r.driver_name),
    driverPhone: str(r.driver_phone),
    vehicleDetails: str(r.vehicle_details),
    note: str(r.note),
    arrangedAt: str(r.arranged_at),
    refundStatus: r.refund_status as TransportRequest["refundStatus"],
  };
}

const REQUEST_COLUMNS =
  "id, booking_id, category_name, passengers, pickup_details, price_naira, status, driver_name, driver_phone, vehicle_details, note, arranged_at, refund_status";

/** Vehicle types: active ones for everyone, all of them for the team. Null on a database without migration 22. */
export async function getTransportTypes(): Promise<TransportType[] | null> {
  const { data, error } = await untyped(await createClient())
    .from("transport_categories")
    .select("*")
    .order("sort_order")
    .order("name");
  if (error) {
    if (TRANSPORT_NOT_YET.has(error.code)) return null;
    throw new DataLoadError("vehicle types", error);
  }
  return (data as Row[]).map(toType);
}

/** The trip for one booking, if the viewer may see it (customer, its assistant, the team). */
export async function getTransportForBooking(bookingId: string): Promise<TransportRequest | null> {
  const { data, error } = await untyped(await createClient())
    .from("transport_requests")
    .select(REQUEST_COLUMNS)
    .eq("booking_id", bookingId)
    .maybeSingle();
  if (error) {
    if (TRANSPORT_NOT_YET.has(error.code)) return null;
    throw new DataLoadError("transport", error);
  }
  return data ? toRequest(data as Row) : null;
}

/**
 * Open trips and recent history the viewer may handle: everything for the
 * team, only their own bookings for an assistant (RLS decides).
 */
export async function getTransportTrips(): Promise<TransportTrip[] | null> {
  const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const { data, error } = await untyped(await createClient())
    .from("transport_requests")
    .select(
      `${REQUEST_COLUMNS}, booking:inspection_bookings!inner(reference, status, payment_status, starts_at, contact_name, contact_phone,
        property:properties!inspection_bookings_property_id_fkey(title, district:districts(name)), assistant:inspection_assistants(name))`
    )
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) {
    if (TRANSPORT_NOT_YET.has(error.code)) return null;
    throw new DataLoadError("transport trips", error);
  }
  return (data as Row[])
    .filter((r) => r.refund_status === "due" || new Date((r.booking as Row).starts_at as string).getTime() >= since)
    .map((r) => {
    const b = r.booking as Row;
    const p = b.property as Row | null;
    return {
      ...toRequest(r),
      booking: {
        reference: b.reference as string,
        status: b.status as string,
        paymentStatus: b.payment_status as string,
        startsAt: b.starts_at as string,
        contactName: b.contact_name as string,
        contactPhone: b.contact_phone as string,
        propertyTitle: str(p?.title),
        propertyDistrict: str((p?.district as Row | null)?.name),
        assistantName: str((b.assistant as Row | null)?.name),
      },
    };
  });
}

/** Whether the signed-in user is an OCHWORLD inspection assistant (they may arrange their bookings' trips). */
export async function isInspectionAssistant(userId: string): Promise<boolean> {
  const { data, error } = await untyped(await createClient())
    .from("inspection_assistants")
    .select("id")
    .eq("user_id", userId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) {
    console.error("isInspectionAssistant failed", error);
    return false;
  }
  return !!data;
}

export type PickupEstimate = { slug: string; name: string; centre: [number, number] | null; minutes: number | null; estimated: boolean };

/**
 * Every Abuja area as a pickup point, with the usual drive to the listing's
 * area: stored travel times where we have them, otherwise an estimate from the
 * area centres (marked). Used to show "about 24 min" on the ride step.
 */
export async function getPickupEstimates(propertyDistrictSlug: string): Promise<PickupEstimate[]> {
  const [areas, travel] = await Promise.all([getAreas(), getTravelTimes()]);
  return areas.map((a) => {
    const to = areaRelevance(a.slug, areas, travel).find((r) => r.slug === propertyDistrictSlug);
    return { slug: a.slug, name: a.name, centre: a.centre, minutes: to?.minutes ?? null, estimated: to?.estimated ?? true };
  });
}
