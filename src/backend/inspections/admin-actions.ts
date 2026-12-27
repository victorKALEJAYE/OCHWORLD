"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";

/**
 * Operations settings (platform admins). RLS on the inspection tables only
 * lets platform admins write, so a non-admin calling these gets an error.
 */

export type AdminFormState = { status: "idle" } | { status: "success"; message: string } | { status: "error"; message: string };

const SETTINGS_PATH = "/dashboard/operations/settings";
const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
const time = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");
const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};

function fail(error: unknown, what: string): AdminFormState {
  console.error(`${what} failed`, error);
  const code = (error as { code?: string } | null)?.code;
  if (code === "42501") return { status: "error", message: "Only the OCHWORLD team can change this." };
  return { status: "error", message: `We couldn't save ${what}. Please check the values and try again.` };
}

const settingsSchema = z.object({
  slot_step_minutes: int(5, 240),
  hold_minutes: int(2, 120),
  min_notice_hours: int(0, 336),
  max_advance_days: int(1, 365),
  travel_buffer_minutes: int(0, 480),
  same_district_travel_minutes: int(0, 480),
  // transport_price is no longer used: each vehicle type has its own price (migration 22, Transport page).
  transport_lead_minutes: int(0, 480),
  transport_return_minutes: int(0, 480),
  cancellation_cutoff_hours: int(0, 336),
  allow_group_inspections: z.boolean(),
  online_payment_required: z.boolean(),
});

export async function saveInspectionSettings(_p: AdminFormState, f: FormData): Promise<AdminFormState> {
  const parsed = settingsSchema.safeParse({
    ...Object.fromEntries([...f.entries()].filter(([k]) => k !== "allow_group_inspections" && k !== "online_payment_required")),
    allow_group_inspections: f.get("allow_group_inspections") === "on",
    online_payment_required: f.get("online_payment_required") === "on",
  });
  if (!parsed.success) return { status: "error", message: "Please check the numbers: one of them is outside the allowed range." };
  const db = untyped(await createClient());
  const { error } = await db.from("inspection_settings").update({ ...parsed.data, updated_at: new Date().toISOString() }).eq("id", true);
  if (error) return fail(error, "the settings");
  revalidatePath(SETTINGS_PATH);
  return { status: "success", message: "Settings saved." };
}

const extraHomesSchema = z
  .object({ extra_homes_pricing: z.enum(["off", "extra_fee", "full_fee", "one_fee"]), extra_home_price: int(0, 100_000_000), max_homes: int(2, 5) })
  .refine((v) => v.extra_homes_pricing !== "extra_fee" || v.extra_home_price > 0);

/** Several homes in one trip: whether it is offered and what it costs (super admin; RLS and a check enforce it). */
export async function saveExtraHomes(_p: AdminFormState, f: FormData): Promise<AdminFormState> {
  const parsed = extraHomesSchema.safeParse({
    extra_homes_pricing: text(f, "extra_homes_pricing"),
    extra_home_price: text(f, "extra_home_price") || "0",
    max_homes: text(f, "max_homes"),
  });
  if (!parsed.success) return { status: "error", message: "Enter the amount for each extra home, and 2 to 5 homes per trip." };
  const db = untyped(await createClient());
  const { data, error } = await db.from("inspection_settings").update({ ...parsed.data, updated_at: new Date().toISOString() }).eq("id", true).select("id");
  if (error || !data?.length) return fail(error, "the homes per trip");
  revalidatePath(SETTINGS_PATH);
  return { status: "success", message: "Saved. It applies to new bookings." };
}

export async function saveOperatingHours(_p: AdminFormState, f: FormData): Promise<AdminFormState> {
  const rows = [];
  for (let d = 0; d < 7; d++) {
    const open = f.get(`open_${d}`) === "on";
    const opens = text(f, `opens_${d}`);
    const closes = text(f, `closes_${d}`);
    if (open && (!time.safeParse(opens).success || !time.safeParse(closes).success || opens >= closes)) {
      return { status: "error", message: "Each open day needs an opening time before its closing time." };
    }
    rows.push({ weekday: d, opens_at: open ? opens : null, closes_at: open ? closes : null });
  }
  const db = untyped(await createClient());
  const { error } = await db.from("inspection_operating_hours").upsert(rows);
  if (error) return fail(error, "opening hours");
  revalidatePath(SETTINGS_PATH);
  return { status: "success", message: "Opening hours saved." };
}

const typeSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  duration_minutes: int(10, 480),
  prep_minutes: int(0, 240),
  price: int(0, 100_000_000),
  sort_order: int(0, 999),
  is_active: z.boolean(),
  mode: z.enum(["physical", "virtual"]),
});

export async function saveInspectionType(_p: AdminFormState, f: FormData): Promise<AdminFormState> {
  const parsed = typeSchema.safeParse({
    id: text(f, "id") || undefined,
    name: text(f, "name"),
    description: text(f, "description") || undefined,
    duration_minutes: text(f, "duration_minutes"),
    prep_minutes: text(f, "prep_minutes"),
    price: text(f, "price"),
    sort_order: text(f, "sort_order") || "0",
    is_active: f.get("is_active") === "on",
    mode: text(f, "mode") || "physical",
  });
  if (!parsed.success) return { status: "error", message: "Check the name, minutes and price." };
  const { id, ...row } = parsed.data;
  const db = untyped(await createClient());
  const { error } = id
    ? await db.from("inspection_types").update(row).eq("id", id)
    : await db.from("inspection_types").insert({
        ...row,
        slug: row.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now().toString(36),
      });
  if (error) return fail(error, "the inspection type");
  revalidatePath(SETTINGS_PATH);
  return { status: "success", message: id ? "Inspection type saved." : "Inspection type added." };
}

const assistantSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(20).optional(),
  base_district_id: z.coerce.number().int().positive().optional(),
  area_ids: z.array(z.number().int().positive()).max(100),
  work_days: z.array(z.number().int().min(0).max(6)).min(1),
  starts_at: time,
  ends_at: time,
  is_active: z.boolean(),
});

export async function saveAssistant(_p: AdminFormState, f: FormData): Promise<AdminFormState> {
  const parsed = assistantSchema.safeParse({
    id: text(f, "id") || undefined,
    name: text(f, "name"),
    phone: text(f, "phone") || undefined,
    base_district_id: text(f, "base_district_id") || undefined,
    area_ids: f.getAll("area_ids").map(Number),
    work_days: f.getAll("work_days").map(Number),
    starts_at: text(f, "starts_at"),
    ends_at: text(f, "ends_at"),
    is_active: f.get("is_active") === "on",
  });
  if (!parsed.success || parsed.data.starts_at >= parsed.data.ends_at) {
    return { status: "error", message: "Check the name, at least one working day, and start before finish." };
  }
  const { id, ...row } = parsed.data;
  const db = untyped(await createClient());
  const payload = { ...row, phone: row.phone ?? null, base_district_id: row.base_district_id ?? null };
  const { error } = id
    ? await db.from("inspection_assistants").update(payload).eq("id", id)
    : await db.from("inspection_assistants").insert(payload);
  if (error) return fail(error, "the assistant");
  revalidatePath(SETTINGS_PATH);
  return { status: "success", message: id ? "Assistant saved." : "Assistant added." };
}

export async function saveVehicle(_p: AdminFormState, f: FormData): Promise<AdminFormState> {
  const parsed = z
    .object({ id: z.string().uuid().optional(), name: z.string().trim().min(2).max(80), seats: int(1, 60), is_active: z.boolean() })
    .safeParse({ id: text(f, "id") || undefined, name: text(f, "name"), seats: text(f, "seats") || "4", is_active: f.get("is_active") === "on" });
  if (!parsed.success) return { status: "error", message: "Check the vehicle name and seats." };
  const { id, ...row } = parsed.data;
  const db = untyped(await createClient());
  const { error } = id ? await db.from("inspection_vehicles").update(row).eq("id", id) : await db.from("inspection_vehicles").insert(row);
  if (error) return fail(error, "the vehicle");
  revalidatePath(SETTINGS_PATH);
  return { status: "success", message: id ? "Vehicle saved." : "Vehicle added." };
}

/** Leave or servicing, entered in Abuja time (WAT, UTC+1). */
export async function addTimeOff(_p: AdminFormState, f: FormData): Promise<AdminFormState> {
  const [resource, resourceId] = text(f, "resource").split(":");
  const from = text(f, "from");
  const to = text(f, "to");
  if (!["assistant", "vehicle"].includes(resource) || !z.string().uuid().safeParse(resourceId).success || !from || !to || from >= to) {
    return { status: "error", message: "Choose who it's for and a start before the end." };
  }
  const db = untyped(await createClient());
  const { error } = await db.from("inspection_time_off").insert({
    resource,
    resource_id: resourceId,
    period: `[${from}:00+01:00,${to}:00+01:00)`,
    reason: text(f, "reason").slice(0, 120) || null,
  });
  if (error) return fail(error, "the time off");
  revalidatePath(SETTINGS_PATH);
  revalidatePath("/dashboard/operations");
  return { status: "success", message: "Time off added. Check the conflicts list for bookings it overlaps." };
}

export async function deleteTimeOff(id: string): Promise<void> {
  if (!z.string().uuid().safeParse(id).success) return;
  const db = untyped(await createClient());
  const { error } = await db.from("inspection_time_off").delete().eq("id", id);
  if (error) console.error("deleteTimeOff failed", error);
  revalidatePath(SETTINGS_PATH);
}

export async function addClosure(_p: AdminFormState, f: FormData): Promise<AdminFormState> {
  const day = text(f, "day");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { status: "error", message: "Pick a date." };
  const db = untyped(await createClient());
  const { error } = await db.from("inspection_closures").upsert({ day, reason: text(f, "reason").slice(0, 120) || null });
  if (error) return fail(error, "the closed day");
  revalidatePath(SETTINGS_PATH);
  return { status: "success", message: "Closed day added." };
}

export async function deleteClosure(day: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
  const db = untyped(await createClient());
  const { error } = await db.from("inspection_closures").delete().eq("day", day);
  if (error) console.error("deleteClosure failed", error);
  revalidatePath(SETTINGS_PATH);
}
