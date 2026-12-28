import { DataLoadError } from "@/backend/db/errors";
import type { AssistantOption } from "@/algorithms/assignment";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import type {
  AgentRating,
  ExtraHomesPricing,
  InspectionAssistant,
  InspectionBooking,
  InspectionEvent,
  InspectionSettings,
  InspectionStatus,
  InspectionType,
  InspectionVehicle,
  OperatingHours,
  OrganizationInspection,
  TimeOff,
} from "@/shared/inspections/types";

/**
 * Server-only reads for inspection booking. RLS decides which bookings each
 * person sees: customers their own, admins all, assistants theirs and those in
 * their areas. Agencies get a summary without customer details (getOrganizationInspections).
 */

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

export function toInspectionType(r: Row): InspectionType {
  return {
    id: r.id as string,
    slug: r.slug as string,
    name: r.name as string,
    description: str(r.description),
    durationMinutes: r.duration_minutes as number,
    prepMinutes: r.prep_minutes as number,
    price: r.price as number,
    isActive: r.is_active as boolean,
    sortOrder: r.sort_order as number,
    // Before migration 31 there is no mode column: tell video types by their name.
    mode: r.mode === "virtual" || (r.mode == null && /video|virtual/i.test(`${r.slug} ${r.name}`)) ? "virtual" : "physical",
  };
}

export async function getInspectionTypes(includeInactive = false): Promise<InspectionType[]> {
  const db = untyped(await createClient());
  let q = db.from("inspection_types").select("*").order("sort_order").order("name");
  if (!includeInactive) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) throw new DataLoadError("inspection types", error);
  return (data ?? []).map(toInspectionType);
}

export async function getInspectionSettings(): Promise<InspectionSettings> {
  const db = untyped(await createClient());
  const { data: r, error } = await db.from("inspection_settings").select("*").maybeSingle();
  if (error || !r) throw new DataLoadError("inspection settings", error);
  return {
    timeZone: r.time_zone,
    slotStepMinutes: r.slot_step_minutes,
    holdMinutes: r.hold_minutes,
    minNoticeHours: r.min_notice_hours,
    maxAdvanceDays: r.max_advance_days,
    travelBufferMinutes: r.travel_buffer_minutes,
    sameDistrictTravelMinutes: r.same_district_travel_minutes,
    transportPrice: r.transport_price,
    transportLeadMinutes: r.transport_lead_minutes,
    transportReturnMinutes: r.transport_return_minutes,
    cancellationCutoffHours: r.cancellation_cutoff_hours,
    allowGroupInspections: r.allow_group_inspections,
    onlinePaymentRequired: r.online_payment_required ?? false,
    // Before migration 40 there are no such columns: one home per booking.
    extraHomesPricing: (r.extra_homes_pricing as ExtraHomesPricing | undefined) ?? "off",
    extraHomePrice: r.extra_home_price ?? 0,
    maxHomes: r.max_homes ?? 5,
  };
}

export async function getOperatingHours(): Promise<OperatingHours[]> {
  const db = untyped(await createClient());
  const { data, error } = await db.from("inspection_operating_hours").select("*").order("weekday");
  if (error) throw new DataLoadError("opening hours", error);
  return (data ?? []).map((r: Row) => ({
    weekday: r.weekday as number,
    opensAt: str(r.opens_at)?.slice(0, 5),
    closesAt: str(r.closes_at)?.slice(0, 5),
  }));
}

export async function getClosures(): Promise<{ day: string; reason?: string }[]> {
  const db = untyped(await createClient());
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await db.from("inspection_closures").select("*").gte("day", today).order("day");
  if (error) throw new DataLoadError("closed days", error);
  return (data ?? []).map((r: Row) => ({ day: r.day as string, reason: str(r.reason) }));
}

const BOOKING_COLUMNS = `id, reference, customer_id, status, payment_status, starts_at, ends_at, hold_expires_at, needs_transport,
  pickup_details, contact_name, contact_phone, contact_email, inspection_price, transport_price, total_price,
  needs_attention, cancel_reason, customer_note, created_at,
  type:inspection_types(id, name),
  property:properties!inspection_bookings_property_id_fkey(id, title, slug, address, district:districts(name), organization:organizations(name), property_images(url, alt, position)),
  assistant:inspection_assistants(id, name, phone),
  vehicle:inspection_vehicles(id, name)`;

/** The listing's first photo, when the visitor may see it (RLS: published listings, or their own). */
function firstPhoto(images: unknown): { url: string; alt: string } | undefined {
  const list = Array.isArray(images) ? (images as Row[]) : [];
  const first = [...list].sort((x, y) => Number(x.position ?? 0) - Number(y.position ?? 0))[0];
  return first?.url ? { url: first.url as string, alt: str(first.alt) ?? "" } : undefined;
}

function toBooking(r: Row): InspectionBooking {
  const p = r.property as Row | null;
  const a = r.assistant as Row | null;
  const v = r.vehicle as Row | null;
  const t = r.type as Row | null;
  return {
    id: r.id as string,
    reference: r.reference as string,
    customerId: r.customer_id as string,
    status: r.status as InspectionStatus,
    paymentStatus: r.payment_status as InspectionBooking["paymentStatus"],
    startsAt: r.starts_at as string,
    endsAt: r.ends_at as string,
    holdExpiresAt: str(r.hold_expires_at),
    needsTransport: r.needs_transport as boolean,
    pickupDetails: str(r.pickup_details),
    contactName: r.contact_name as string,
    contactPhone: r.contact_phone as string,
    contactEmail: str(r.contact_email),
    inspectionPrice: r.inspection_price as number,
    transportPrice: r.transport_price as number,
    totalPrice: r.total_price as number,
    needsAttention: str(r.needs_attention),
    cancelReason: str(r.cancel_reason),
    customerNote: str(r.customer_note),
    createdAt: r.created_at as string,
    extraHomes: [],
    extraHomesPrice: 0,
    type: t ? { id: t.id as string, name: t.name as string } : null,
    property: p
      ? {
          id: p.id as string,
          title: p.title as string,
          slug: p.slug as string,
          address: str(p.address),
          district: str((p.district as Row | null)?.name),
          organizationName: str((p.organization as Row | null)?.name),
          image: firstPhoto(p.property_images),
        }
      : null,
    assistant: a ? { id: a.id as string, name: a.name as string, phone: str(a.phone) } : null,
    vehicle: v ? { id: v.id as string, name: v.name as string } : null,
  };
}

/**
 * Adds each booking's other homes and its Start/End times (migration 40). Read
 * separately so the pages still work on a database without it (logged).
 */
async function withTrips(rows: Row[]): Promise<InspectionBooking[]> {
  const bookings = rows.map(toBooking);
  if (bookings.length === 0) return bookings;
  const db = untyped(await createClient());
  const { data, error } = await db
    .from("inspection_bookings")
    .select("id, extra_homes_price, started_at, ended_at, homes:inspection_extra_homes(property_id, position, starts_at, ends_at, property:properties(title, slug, address))")
    .in("id", bookings.map((b) => b.id));
  if (error) {
    console.error("withTrips", error);
    return bookings;
  }
  const trips = new Map((data as Row[]).map((r) => [r.id as string, r]));
  return bookings.map((b) => {
    const r = trips.get(b.id);
    if (!r) return b;
    const homes = [...((r.homes as Row[] | null) ?? [])].sort((x, y) => Number(x.position) - Number(y.position));
    return {
      ...b,
      extraHomesPrice: r.extra_homes_price as number,
      startedAt: str(r.started_at),
      endedAt: str(r.ended_at),
      extraHomes: homes.map((h) => {
        const p = h.property as Row | null;
        return { id: h.property_id as string, title: str(p?.title), slug: str(p?.slug), address: str(p?.address), startsAt: h.starts_at as string, endsAt: h.ends_at as string };
      }),
    };
  });
}

type SpotRow = { id: string; map_lat: number | null; map_lng: number | null; district: { name: string; lat: number | null; lng: number | null } | null };

/** Public points: the listing's approximate pin, else the middle of its area (`area`). Homes with neither are left out. */
export async function getPublicSpots(propertyIds: string[]): Promise<Map<string, { at: [number, number]; area?: string }>> {
  const { data, error } = await untyped(await createClient()).from("properties").select("id, map_lat, map_lng, district:districts(name, lat, lng)").in("id", propertyIds);
  if (error) throw new DataLoadError("home locations", error);
  return new Map(
    (data as unknown as SpotRow[]).flatMap((r): [string, { at: [number, number]; area?: string }][] => {
      if (r.map_lat !== null && r.map_lng !== null) return [[r.id, { at: [r.map_lat, r.map_lng] }]];
      if (r.district && r.district.lat !== null && r.district.lng !== null) return [[r.id, { at: [r.district.lat, r.district.lng], area: r.district.name }]];
      return [];
    })
  );
}

/**
 * The booking's map: each home at its exact pin when the database allows it
 * (migration 44: the customer and assistant of a confirmed physical booking),
 * otherwise at its public point; and the pickup spot, for those who may see it.
 */
export async function getBookingMap(booking: InspectionBooking): Promise<{ homes: { id: string; title: string; at: [number, number]; exact: boolean }[]; pickup?: [number, number] }> {
  if (!booking.property) return { homes: [] };
  const db = untyped(await createClient());
  const homes = [{ id: booking.property.id, title: booking.property.title }, ...booking.extraHomes.map((h) => ({ id: h.id, title: h.title ?? "Home" }))];
  const [spots, exact, pickup] = await Promise.all([
    getPublicSpots(homes.map((h) => h.id)).catch((error) => {
      console.error(error);
      return new Map<string, { at: [number, number] }>();
    }),
    db.rpc("inspection_exact_locations", { p_booking: booking.id }),
    db.from("inspection_pickups").select("lat, lng").eq("booking_id", booking.id).maybeSingle(),
  ]);
  if (exact.error) console.error("getBookingMap: exact locations", exact.error);
  if (pickup.error) console.error("getBookingMap: pickup", pickup.error);
  const pins = new Map(((exact.data ?? []) as { property_id: string; lat: number; lng: number }[]).map((r) => [r.property_id, [r.lat, r.lng] as [number, number]]));
  return {
    homes: homes.flatMap((h) => {
      const pin = pins.get(h.id);
      const at = pin ?? spots.get(h.id)?.at;
      return at ? [{ ...h, at, exact: Boolean(pin) }] : [];
    }),
    pickup: pickup.data ? [pickup.data.lat as number, pickup.data.lng as number] : undefined,
  };
}

/** Whether the viewer may start and end this inspection: the team or its agent. */
export async function canRunInspection(bookingId: string): Promise<boolean> {
  const { data, error } = await untyped(await createClient()).rpc("can_handle_transport", { p_booking: bookingId });
  if (error) console.error("canRunInspection", error);
  return data === true;
}

/** The customer's own rating of this inspection's agent. Undefined before migration 40 (no rating form then). */
export async function getMyRating(bookingId: string): Promise<{ stars: number; comment?: string } | null | undefined> {
  const { data, error } = await untyped(await createClient()).from("inspection_ratings").select("stars, comment").eq("booking_id", bookingId).maybeSingle();
  if (error) {
    console.error("getMyRating", error);
    return undefined;
  }
  return data ? { stars: data.stars as number, comment: str(data.comment) } : null;
}

/** Every rating, newest first. RLS: platform admins only. */
export async function getAgentRatings(): Promise<AgentRating[]> {
  const { data, error } = await untyped(await createClient())
    .from("inspection_ratings")
    .select("booking_id, stars, comment, created_at, assistant:inspection_assistants(name), booking:inspection_bookings(reference)")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new DataLoadError("agent ratings", error);
  return (data as Row[]).map((r) => ({
    bookingId: r.booking_id as string,
    reference: ((r.booking as Row | null)?.reference as string) ?? "Booking",
    agent: str((r.assistant as Row | null)?.name) ?? "Removed agent",
    stars: r.stars as number,
    comment: str(r.comment),
    createdAt: r.created_at as string,
  }));
}

/** The signed-in customer's bookings, newest first. */
export async function getMyInspections(userId: string): Promise<InspectionBooking[]> {
  const db = untyped(await createClient());
  const { data, error } = await db
    .from("inspection_bookings")
    .select(BOOKING_COLUMNS)
    .eq("customer_id", userId)
    .order("starts_at", { ascending: false })
    .limit(100);
  if (error) throw new DataLoadError("your inspections", error);
  return withTrips(data ?? []);
}

/**
 * Inspections assigned to the signed-in OCHWORLD assistant, from yesterday
 * on, soonest first. Null when they aren't an assistant.
 */
export async function getMyAssignments(userId: string): Promise<InspectionBooking[] | null> {
  const db = untyped(await createClient());
  const { data: me, error: meError } = await db.from("inspection_assistants").select("id").eq("user_id", userId).maybeSingle();
  if (meError) throw new DataLoadError("your assistant record", meError);
  if (!me) return null;
  const { data, error } = await db
    .from("inspection_bookings")
    .select(BOOKING_COLUMNS)
    .eq("assistant_id", (me as Row).id as string)
    .in("status", ["confirmed", "completed", "no_show"])
    .gte("starts_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    .order("starts_at")
    .limit(100);
  if (error) throw new DataLoadError("your assignments", error);
  return withTrips(data ?? []);
}

/**
 * Confirmed upcoming bookings in the signed-in assistant's areas that someone
 * else is showing. RLS (migration 24) limits them to their areas;
 * empty before that migration or when they have no areas.
 */
export async function getBookingsInMyAreas(userId: string): Promise<InspectionBooking[]> {
  const db = untyped(await createClient());
  const { data: me, error: meError } = await db.from("inspection_assistants").select("id, area_ids").eq("user_id", userId).maybeSingle();
  if (meError) {
    if (meError.code === "42703") return [];
    throw new DataLoadError("your areas", meError);
  }
  const areas = ((me as Row | null)?.area_ids as number[] | undefined) ?? [];
  if (!me || areas.length === 0) return [];
  const { data, error } = await db
    .from("inspection_bookings")
    .select(BOOKING_COLUMNS.replace("property_id_fkey(", "property_id_fkey!inner(district_id, "))
    .eq("status", "confirmed")
    .neq("assistant_id", (me as Row).id as string)
    .in("property.district_id", areas)
    .gte("starts_at", new Date().toISOString())
    .order("starts_at")
    .limit(100);
  if (error) throw new DataLoadError("bookings in your areas", error);
  return withTrips((data ?? []) as unknown as Row[]);
}

/**
 * For the OCHWORLD team: every active assistant measured against one booking
 * (migration 24). Null on a database without it.
 */
export async function getAssistantOptions(bookingId: string): Promise<AssistantOption[] | null> {
  const db = untyped(await createClient());
  const { data, error } = await db.rpc("inspection_assistant_options", { p_booking: bookingId });
  if (error) {
    if (["PGRST202", "42883", "42703"].includes(error.code)) return null;
    throw new DataLoadError("assistant suggestions", error);
  }
  return ((data ?? []) as Row[]).map((r) => ({
    assistantId: r.assistant_id as string,
    name: r.name as string,
    isCurrent: Boolean(r.is_current),
    isFree: Boolean(r.is_free),
    areaFit: Math.max(0, Math.min(2, Number(r.area_fit) || 0)) as 0 | 1 | 2,
    fromDistrict: str(r.from_district),
    travelMinutes: Number(r.travel_minutes) || 0,
    idleMinutes: r.idle_minutes === null || r.idle_minutes === undefined ? undefined : Number(r.idle_minutes),
    jobsThatDay: Number(r.jobs_that_day) || 0,
  }));
}

/**
 * Inspections on an organization's listings, without customer details
 * (migration 25). Null on a database without it.
 */
export async function getOrganizationInspections(organizationId: string): Promise<OrganizationInspection[] | null> {
  const db = untyped(await createClient());
  const { data, error } = await db.rpc("organization_inspections", { p_org: organizationId });
  if (error) {
    if (["PGRST202", "42883"].includes(error.code)) return null;
    throw new DataLoadError("inspections on your listings", error);
  }
  return ((data ?? []) as Row[]).map((r) => ({
    reference: r.reference as string,
    propertyTitle: r.property_title as string,
    propertySlug: r.property_slug as string,
    typeName: str(r.inspection_type),
    startsAt: r.starts_at as string,
    endsAt: r.ends_at as string,
    status: r.status as InspectionStatus,
  }));
}

/** One booking the viewer may see (RLS), or null. */
export async function getInspection(id: string): Promise<InspectionBooking | null> {
  const db = untyped(await createClient());
  const { data, error } = await db.from("inspection_bookings").select(BOOKING_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new DataLoadError("the inspection", error);
  return data ? (await withTrips([data]))[0] : null;
}

/**
 * Video call details for a virtual booking (migration 35): the link, if staff
 * added one, and whether this viewer may set it (the team or the booking's
 * assistant). Read separately so the booking page still works before the
 * migration: then it returns null.
 */
export async function getInspectionVideo(id: string): Promise<{ link: string | null; canEdit: boolean } | null> {
  const db = untyped(await createClient());
  const [row, staff] = await Promise.all([
    db.from("inspection_bookings").select("video_link").eq("id", id).maybeSingle(),
    db.rpc("can_handle_transport", { p_booking: id }),
  ]);
  if (row.error) {
    console.error("getInspectionVideo", row.error);
    return null;
  }
  return { link: (row.data?.video_link as string | null) ?? null, canEdit: staff.data === true };
}

export async function getInspectionEvents(bookingId: string): Promise<InspectionEvent[]> {
  const db = untyped(await createClient());
  const { data, error } = await db
    .from("inspection_booking_events")
    .select("id, event, details, created_at")
    .eq("booking_id", bookingId)
    .order("created_at");
  if (error) throw new DataLoadError("booking history", error);
  return (data ?? []).map((r: Row) => ({
    id: r.id as number,
    event: r.event as string,
    details: (r.details as Record<string, unknown>) ?? {},
    createdAt: r.created_at as string,
  }));
}

export type InspectionFilters = {
  from?: string;
  to?: string;
  status?: InspectionStatus | "attention";
  assistantId?: string;
  propertyQuery?: string;
  organization?: string;
};

/** Operations list (admins see everything via RLS). */
export async function searchInspections(f: InspectionFilters): Promise<InspectionBooking[]> {
  const db = untyped(await createClient());
  let q = db.from("inspection_bookings").select(BOOKING_COLUMNS).order("starts_at").limit(300);
  if (f.from) q = q.gte("starts_at", f.from);
  if (f.to) q = q.lt("starts_at", f.to);
  if (f.status === "attention") q = q.not("needs_attention", "is", null);
  else if (f.status) q = q.eq("status", f.status);
  if (f.assistantId) q = q.eq("assistant_id", f.assistantId);
  const { data, error } = await q;
  if (error) throw new DataLoadError("inspections", error);
  let rows = await withTrips(data ?? []);
  const needle = f.propertyQuery?.trim().toLowerCase();
  if (needle) rows = rows.filter((b) => b.property?.title.toLowerCase().includes(needle) || b.extraHomes.some((h) => h.title?.toLowerCase().includes(needle)) || b.reference.toLowerCase().includes(needle));
  const org = f.organization?.trim().toLowerCase();
  if (org) rows = rows.filter((b) => b.property?.organizationName?.toLowerCase().includes(org));
  return rows;
}

export async function getAssistants(): Promise<InspectionAssistant[]> {
  const db = untyped(await createClient());
  const { data, error } = await db.from("inspection_assistants").select("*").order("name");
  if (error) throw new DataLoadError("assistants", error);
  return (data ?? []).map((r: Row) => ({
    id: r.id as string,
    name: r.name as string,
    phone: str(r.phone),
    baseDistrictId: (r.base_district_id as number | null) ?? undefined,
    areaIds: (r.area_ids as number[] | undefined) ?? [],
    workDays: (r.work_days as number[]) ?? [],
    startsAt: (r.starts_at as string).slice(0, 5),
    endsAt: (r.ends_at as string).slice(0, 5),
    isActive: r.is_active as boolean,
  }));
}

export async function getVehicles(): Promise<InspectionVehicle[]> {
  const db = untyped(await createClient());
  const { data, error } = await db.from("inspection_vehicles").select("*").order("name");
  if (error) throw new DataLoadError("vehicles", error);
  return (data ?? []).map((r: Row) => ({
    id: r.id as string,
    name: r.name as string,
    seats: r.seats as number,
    isActive: r.is_active as boolean,
  }));
}

/** Upcoming leave / servicing. Ranges come back as Postgres text: ["from","to"). */
export async function getTimeOff(): Promise<TimeOff[]> {
  const db = untyped(await createClient());
  const { data, error } = await db.from("inspection_time_off").select("*").order("created_at", { ascending: false }).limit(100);
  if (error) throw new DataLoadError("time off", error);
  return (data ?? [])
    .map((r: Row) => {
      const m = /^[[(]"?([^",]+)"?,"?([^",)\]]+)"?[)\]]$/.exec(String(r.period));
      return {
        id: r.id as string,
        resource: r.resource as "assistant" | "vehicle",
        resourceId: r.resource_id as string,
        from: m?.[1] ?? "",
        to: m?.[2] ?? "",
        reason: str(r.reason),
      };
    })
    .filter((t: TimeOff) => !t.to || new Date(t.to) > new Date());
}

/** Upcoming bookings with a problem (assistant on leave, nobody assigned…). Admins only. */
export async function getInspectionConflicts(): Promise<Map<string, string[]>> {
  const db = untyped(await createClient());
  const { data, error } = await db.rpc("inspection_conflicts");
  if (error) throw new DataLoadError("scheduling conflicts", error);
  const map = new Map<string, string[]>();
  for (const r of (data ?? []) as { booking_id: string; reason: string }[]) {
    map.set(r.booking_id, [...(map.get(r.booking_id) ?? []), r.reason]);
  }
  return map;
}

export async function getDistrictOptions(): Promise<{ id: number; name: string }[]> {
  const db = untyped(await createClient());
  const { data, error } = await db.from("districts").select("id, name").order("name");
  if (error) throw new DataLoadError("districts", error);
  return (data ?? []) as { id: number; name: string }[];
}
