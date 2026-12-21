"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import { arrangeTripSchema, transportTypeSchema, tripStatusSchema } from "@/shared/transport";
import { z } from "zod";

/**
 * Transport: the team manages vehicle types; the team or the booking's
 * assistant arranges trips. Migration 22's functions and RLS decide who may.
 */

export type TransportFormState = { status: "idle" } | { status: "success"; message: string } | { status: "error"; message: string };

const TRANSPORT_PATH = "/dashboard/transport";

function refresh() {
  revalidatePath(TRANSPORT_PATH);
  revalidatePath("/dashboard/inspections", "layout");
}

function failed(what: string, error: { code?: string; message?: string }): TransportFormState {
  console.error(`${what} failed`, error);
  if (error.code === "42501") return { status: "error", message: "You can't change this trip." };
  if (error.code === "23505") return { status: "error", message: "A vehicle type with that name already exists." };
  if (error.message === "cannot_change") return { status: "error", message: "This trip can't be changed now (the booking may not be confirmed yet)." };
  if (error.message === "invalid_details") return { status: "error", message: "Enter the driver's name and phone number." };
  if (error.message === "driver_busy") return { status: "error", message: "That driver already has a trip at this time. Choose another driver." };
  return { status: "error", message: "Something went wrong. Please try again." };
}

export async function saveTransportType(_prev: TransportFormState, formData: FormData): Promise<TransportFormState> {
  const parsed = transportTypeSchema.safeParse({
    id: formData.get("id") || undefined,
    name: formData.get("name"),
    description: formData.get("description") ?? undefined,
    seats: formData.get("seats"),
    priceNaira: formData.get("priceNaira") || 0,
    vehicle: formData.get("vehicle") || undefined,
    sortOrder: formData.get("sortOrder") || 0,
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the details." };
  const v = parsed.data;
  // The ride's price is added to the inspection fee (migration 36). RLS lets only the team save it.
  const row = { name: v.name, description: v.description, seats: v.seats, vehicle: v.vehicle, price_naira: v.priceNaira, sort_order: v.sortOrder, is_active: v.isActive };
  const db = untyped(await createClient());
  const { error } = v.id ? await db.from("transport_categories").update(row).eq("id", v.id) : await db.from("transport_categories").insert(row);
  if (error) return failed("saveTransportType", error);
  refresh();
  revalidatePath("/properties/[slug]", "page");
  return { status: "success", message: v.id ? "Vehicle type saved." : "Vehicle type added." };
}

export async function arrangeTrip(_prev: TransportFormState, formData: FormData): Promise<TransportFormState> {
  const parsed = arrangeTripSchema.safeParse({
    requestId: formData.get("requestId"),
    driverName: formData.get("driverName"),
    driverPhone: formData.get("driverPhone"),
    vehicle: formData.get("vehicle") ?? undefined,
    note: formData.get("note") ?? undefined,
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the details." };
  const v = parsed.data;
  const { error } = await untyped(await createClient()).rpc("arrange_transport", {
    p_request: v.requestId,
    p_driver_name: v.driverName,
    p_driver_phone: v.driverPhone,
    p_vehicle: v.vehicle || null,
    p_note: v.note || null,
  });
  if (error) return failed("arrangeTrip", error);
  refresh();
  return { status: "success", message: "Saved. The customer now sees the driver's details." };
}

export async function setTripStatus(formData: FormData): Promise<void> {
  const parsed = tripStatusSchema.safeParse({ requestId: formData.get("requestId"), status: formData.get("status") });
  if (!parsed.success) return;
  const { error } = await untyped(await createClient()).rpc("set_transport_status", {
    p_request: parsed.data.requestId,
    p_status: parsed.data.status,
  });
  if (error) console.error("setTripStatus failed", error);
  refresh();
}

export async function markTripRefunded(formData: FormData): Promise<void> {
  const id = z.string().uuid().safeParse(formData.get("requestId"));
  if (!id.success) return;
  const { error } = await untyped(await createClient()).rpc("mark_transport_refunded", { p_request: id.data });
  if (error) console.error("markTripRefunded failed", error);
  refresh();
}
