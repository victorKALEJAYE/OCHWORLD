"use server";

import { PIN_BOUNDS } from "@/shared/validation/listing";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import { inspectionErrorMessage } from "@/backend/inspections/errors";
import type { InspectionDay, InspectionSlot } from "@/shared/inspections/types";
import { initializeTransaction, paymentsConfigured } from "@/backend/integrations/paystack";

/**
 * Inspection booking writes. Every rule (free times, double booking, holds,
 * who may do what) is enforced by the database functions in migration 13;
 * these actions validate input, call them and turn error codes into plain words.
 */

type Result<T = undefined> = { ok: true; data: T } | { ok: false; message: string };

const uuid = z.string().uuid();
const homeIds = z.array(uuid).max(4);
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ── Browsing (read-only; nothing is written) ──

export async function getInspectionDays(propertyId: string, typeId: string, fromDay: string, days = 21, extraHomeIds: string[] = []): Promise<Result<InspectionDay[]>> {
  if (!uuid.safeParse(propertyId).success || !uuid.safeParse(typeId).success || !isoDay.safeParse(fromDay).success || !homeIds.safeParse(extraHomeIds).success) {
    return { ok: false, message: "Invalid request." };
  }
  const db = untyped(await createClient());
  const { data, error } = await db.rpc("inspection_available_days", {
    p_property: propertyId,
    p_type: typeId,
    p_from: fromDay,
    p_days: Math.min(Math.max(days, 1), 62),
    ...(extraHomeIds.length > 0 && { p_extra: extraHomeIds }),
  });
  if (error) {
    console.error("getInspectionDays failed", error);
    return { ok: false, message: "We couldn't load available dates. Please try again." };
  }
  return { ok: true, data: (data ?? []).map((r: { day: string; slots: number }) => ({ day: r.day, slots: r.slots })) };
}

export async function getInspectionSlots(propertyId: string, typeId: string, day: string, extraHomeIds: string[] = []): Promise<Result<InspectionSlot[]>> {
  if (!uuid.safeParse(propertyId).success || !uuid.safeParse(typeId).success || !isoDay.safeParse(day).success || !homeIds.safeParse(extraHomeIds).success) {
    return { ok: false, message: "Invalid request." };
  }
  const db = untyped(await createClient());
  const { data, error } = await db.rpc("inspection_available_slots", {
    p_property: propertyId,
    p_type: typeId,
    p_day: day,
    ...(extraHomeIds.length > 0 && { p_extra: extraHomeIds }),
  });
  if (error) {
    console.error("getInspectionSlots failed", error);
    return { ok: false, message: "We couldn't load available times. Please try again." };
  }
  return {
    ok: true,
    data: (data ?? []).map((r: { starts_at: string; ends_at: string; transport_available: boolean }) => ({
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      transportAvailable: r.transport_available,
    })),
  };
}

// ── Customer ──

const holdSchema = z
  .object({
    propertyId: uuid,
    typeId: uuid,
    startsAt: z.string().datetime({ offset: true }),
    needsTransport: z.boolean(),
    pickup: z.string().trim().max(300).optional(),
    /** The pickup spot the customer set on the map (migration 44): [latitude, longitude]. */
    pickupPoint: z.tuple([z.number().min(PIN_BOUNDS.south).max(PIN_BOUNDS.north), z.number().min(PIN_BOUNDS.west).max(PIN_BOUNDS.east)]).optional(),
    /** None when the customer lets the database choose the cheapest type that fits. */
    transportTypeId: uuid.optional(),
    passengers: z.number().int().min(1).max(60).optional(),
    contactName: z.string().trim().min(2, "Enter your name").max(100),
    contactPhone: z
      .string()
      .trim()
      .min(7, "Enter a phone number")
      .max(20)
      .regex(/^[+0-9 ()-]+$/, "Use digits only"),
    idempotencyKey: uuid,
    /** Other homes in the same district for the same trip (migration 40). */
    extraHomeIds: homeIds.optional(),
    /** "Special request" for the assistant (migration 27). */
    note: z.string().trim().max(500, "Keep the note under 500 characters").optional(),
  })
  .refine((v) => !v.needsTransport || (v.pickup && v.pickup.length >= 3), {
    path: ["pickup"],
    message: "Tell us where to pick you up",
  });

export type HoldInput = z.input<typeof holdSchema>;

/** Holds the chosen time and sends the customer to their booking to pay. */
export async function holdInspection(input: HoldInput): Promise<{ ok: false; message: string; code?: string; fieldErrors?: Record<string, string> }> {
  const parsed = holdSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = Object.fromEntries(Object.entries(parsed.error.flatten().fieldErrors).map(([k, v]) => [k, v?.[0] ?? ""]));
    return { ok: false, message: "Please check the highlighted fields.", fieldErrors };
  }
  const v = parsed.data;
  const db = untyped(await createClient());
  const { data, error } = await db.rpc("hold_inspection", {
    p_property: v.propertyId,
    p_type: v.typeId,
    p_starts_at: v.startsAt,
    p_needs_transport: v.needsTransport,
    p_pickup: v.needsTransport ? (v.pickup ?? null) : null,
    p_contact_name: v.contactName,
    p_contact_phone: v.contactPhone,
    p_idempotency_key: v.idempotencyKey,
    p_transport_category: v.needsTransport ? (v.transportTypeId ?? null) : null,
    p_passengers: v.needsTransport ? (v.passengers ?? 1) : null,
    ...(v.extraHomeIds?.length && { p_extra_homes: v.extraHomeIds }),
  });
  if (error || !data) {
    if (error && !["slot_unavailable", "transport_unavailable"].includes(error.message)) console.error("holdInspection failed", error);
    return { ok: false, message: inspectionErrorMessage(error), code: error?.message };
  }
  if (v.note) {
    // The hold already succeeded: a failed note never undoes it.
    const { error: noteError } = await db.rpc("set_inspection_note", { p_booking: data, p_note: v.note });
    if (noteError) console.error("holdInspection: note not saved", noteError);
  }
  if (v.needsTransport && v.pickupPoint) {
    // Same here: the pickup in words is already saved.
    const [lat, lng] = v.pickupPoint;
    const { error: pickupError } = await db.rpc("set_inspection_pickup", { p_booking: data, p_lat: lat, p_lng: lng });
    if (pickupError) console.error("holdInspection: pickup spot not saved", pickupError.code);
  }
  revalidatePath("/dashboard/inspections");
  redirect(`/dashboard/inspections/${data as string}`);
}

/** Starts Paystack checkout for a held booking (or confirms a free one). */
export async function payForInspection(bookingId: string): Promise<{ ok: false; message: string }> {
  if (!uuid.safeParse(bookingId).success) return { ok: false, message: "Invalid booking." };
  const db = untyped(await createClient());

  const [{ data: booking }, { data: settings }] = await Promise.all([
    db.from("inspection_bookings").select("total_price").eq("id", bookingId).maybeSingle(),
    db.from("inspection_settings").select("online_payment_required").maybeSingle(),
  ]);
  const payLater = !(settings?.online_payment_required ?? false);
  if (booking && (booking.total_price === 0 || payLater)) {
    // Free, or "pay later" while online payment is switched off: confirm now.
    const { error } = await db.rpc(booking.total_price === 0 ? "confirm_free_inspection" : "confirm_inspection_pay_later", { p_booking: bookingId });
    if (error) return { ok: false, message: inspectionErrorMessage(error) };
    revalidatePath(`/dashboard/inspections/${bookingId}`);
    redirect(`/dashboard/inspections/${bookingId}`);
  }

  if (!paymentsConfigured()) {
    return { ok: false, message: "Online payment isn't switched on yet. Please contact OCHWORLD to complete your booking." };
  }
  const { data, error } = await db.rpc("begin_inspection_payment", { p_booking: bookingId });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return { ok: false, message: inspectionErrorMessage(error) };

  let url: string;
  try {
    url = await initializeTransaction({
      email: row.email,
      amountNaira: row.amount,
      reference: row.payment_reference,
      callbackUrl: `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/inspections/payment/callback`,
      metadata: { booking_id: bookingId },
    });
  } catch (e) {
    console.error("payForInspection: Paystack initialize failed", e);
    return { ok: false, message: "We couldn't open the payment page. Please try again in a moment." };
  }
  redirect(url);
}

export async function cancelInspection(bookingId: string, reason?: string): Promise<Result> {
  if (!uuid.safeParse(bookingId).success) return { ok: false, message: "Invalid booking." };
  const db = untyped(await createClient());
  const { error } = await db.rpc("cancel_inspection", { p_booking: bookingId, p_reason: reason?.slice(0, 300) ?? null });
  if (error) return { ok: false, message: inspectionErrorMessage(error) };
  revalidatePath("/dashboard/inspections");
  revalidatePath(`/dashboard/inspections/${bookingId}`);
  revalidatePath("/dashboard/operations");
  return { ok: true, data: undefined };
}

export async function rescheduleInspection(bookingId: string, newStart: string): Promise<Result> {
  if (!uuid.safeParse(bookingId).success || !z.string().datetime({ offset: true }).safeParse(newStart).success) {
    return { ok: false, message: "Invalid request." };
  }
  const db = untyped(await createClient());
  const { error } = await db.rpc("reschedule_inspection", { p_booking: bookingId, p_new_start: newStart });
  if (error) return { ok: false, message: inspectionErrorMessage(error) };
  revalidatePath("/dashboard/inspections");
  revalidatePath(`/dashboard/inspections/${bookingId}`);
  revalidatePath("/dashboard/operations");
  return { ok: true, data: undefined };
}

// ── The booking's agent, or the team ──

async function runInspection(fn: "start_inspection" | "end_inspection", bookingId: string): Promise<Result> {
  if (!uuid.safeParse(bookingId).success) return { ok: false, message: "Invalid booking." };
  const { error } = await untyped(await createClient()).rpc(fn, { p_booking: bookingId });
  if (error) return { ok: false, message: inspectionErrorMessage(error) };
  revalidatePath("/dashboard/assignments");
  revalidatePath("/dashboard/operations");
  revalidatePath(`/dashboard/inspections/${bookingId}`);
  return { ok: true, data: undefined };
}

export async function startInspection(bookingId: string): Promise<Result> {
  return runInspection("start_inspection", bookingId);
}

/** Ends and completes it; the customer is then asked to rate the agent. */
export async function endInspection(bookingId: string): Promise<Result> {
  return runInspection("end_inspection", bookingId);
}

const ratingSchema = z.object({ bookingId: uuid, stars: z.number().int().min(1).max(5), comment: z.string().trim().max(500) });

/** The customer rates the agent, once. Only the team can read it (RLS). */
export async function rateInspection(bookingId: string, stars: number, comment: string): Promise<Result> {
  const parsed = ratingSchema.safeParse({ bookingId, stars, comment });
  if (!parsed.success) return { ok: false, message: "Choose 1 to 5 stars and keep the comment under 500 characters." };
  const { error } = await untyped(await createClient()).rpc("rate_inspection", { p_booking: bookingId, p_stars: stars, p_comment: parsed.data.comment || null });
  if (error) return { ok: false, message: inspectionErrorMessage(error) };
  revalidatePath(`/dashboard/inspections/${bookingId}`);
  revalidatePath("/dashboard/operations/agent-ratings");
  return { ok: true, data: undefined };
}

// ── Operations team (the database rejects non-admins) ──

export async function assignInspection(bookingId: string, assistantId: string, vehicleId?: string): Promise<Result> {
  if (!uuid.safeParse(bookingId).success || !uuid.safeParse(assistantId).success || (vehicleId && !uuid.safeParse(vehicleId).success)) {
    return { ok: false, message: "Invalid request." };
  }
  const db = untyped(await createClient());
  const { error } = await db.rpc("assign_inspection_resources", {
    p_booking: bookingId,
    p_assistant: assistantId,
    p_vehicle: vehicleId || null,
  });
  if (error) return { ok: false, message: inspectionErrorMessage(error) };
  revalidatePath("/dashboard/operations");
  revalidatePath(`/dashboard/inspections/${bookingId}`);
  return { ok: true, data: undefined };
}

export async function setInspectionOutcome(bookingId: string, outcome: "completed" | "no_show"): Promise<Result> {
  if (!uuid.safeParse(bookingId).success || !["completed", "no_show"].includes(outcome)) return { ok: false, message: "Invalid request." };
  const db = untyped(await createClient());
  const { error } = await db.rpc("set_inspection_outcome", { p_booking: bookingId, p_status: outcome });
  if (error) return { ok: false, message: error.message === "cannot_change" ? "Only past, confirmed inspections can be marked." : inspectionErrorMessage(error) };
  revalidatePath("/dashboard/operations");
  return { ok: true, data: undefined };
}

const videoLinkSchema = z
  .string()
  .trim()
  .max(490)
  .refine((v) => v === "" || /^https:\/\/[^\s<>"]{4,}$/.test(v), "Paste the full call link, starting with https://");

/** Team or the booking's assistant: add, change or clear the video call link (emailed to the customer). */
export async function setInspectionVideoLink(bookingId: string, link: string): Promise<Result> {
  const parsed = videoLinkSchema.safeParse(link);
  if (!uuid.safeParse(bookingId).success) return { ok: false, message: "Invalid request." };
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid link." };
  const db = untyped(await createClient());
  const { error } = await db.rpc("set_inspection_video_link", { p_booking: bookingId, p_link: parsed.data || null });
  if (error) {
    const known: Record<string, string> = {
      not_allowed: "Only the OCHWORLD team or this booking's assistant can add the call link.",
      not_virtual: "Only virtual inspections have a call link.",
      cannot_change: "The link can only be set on a held or confirmed booking that hasn't ended.",
      bad_link: "Paste the full call link, starting with https://",
    };
    if (!known[error.message]) console.error("setInspectionVideoLink", error);
    return { ok: false, message: known[error.message] ?? "We couldn't save the link. Please try again." };
  }
  revalidatePath(`/dashboard/inspections/${bookingId}`);
  return { ok: true, data: undefined };
}

export async function markInspectionPaid(bookingId: string): Promise<Result> {
  if (!uuid.safeParse(bookingId).success) return { ok: false, message: "Invalid request." };
  const db = untyped(await createClient());
  const { error } = await db.rpc("mark_inspection_paid_offline", { p_booking: bookingId });
  if (error) return { ok: false, message: "Only confirmed, unpaid bookings can be marked paid." };
  revalidatePath("/dashboard/operations");
  revalidatePath(`/dashboard/inspections/${bookingId}`);
  return { ok: true, data: undefined };
}

export async function markInspectionRefunded(bookingId: string): Promise<Result> {
  if (!uuid.safeParse(bookingId).success) return { ok: false, message: "Invalid request." };
  const db = untyped(await createClient());
  const { error } = await db.rpc("mark_inspection_refunded", { p_booking: bookingId });
  if (error) return { ok: false, message: "Only bookings with a refund due can be marked refunded." };
  revalidatePath("/dashboard/operations");
  return { ok: true, data: undefined };
}
