"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ListingStatus } from "@/backend/listings/queries";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import { LISTING_PHOTO_RULES, PROPERTY_TYPE_CATEGORY, listingPinSchema, listingSchema } from "@/shared/validation/listing";
import { geocodeAbujaAddress, geocodingConfigured } from "@/backend/integrations/geocoding";
import { photoFilePaths } from "@/shared/media";
import { getOrganizationInspections } from "@/backend/inspections/queries";

/**
 * Listing management for organization members. Every write runs as the
 * signed-in user, so RLS decides what is allowed:
 *   - members create and edit their organization's listings and photos
 *   - only owners/admins delete listings
 *   - only platform admins can feature (database trigger)
 * The checks here exist to give clear messages, not for security.
 */

const BUCKET = "property-images";
const uuid = z.string().uuid();

export type ListingFormState =
  | { status: "idle" }
  | { status: "saved"; message: string }
  | { status: "error"; message: string; fieldErrors?: Partial<Record<string, string>> };

export type ActionResult = { ok: true } | { ok: false; message: string };

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}

/** Readable and unique: "4-bedroom-terrace-duplex-k3x9q2". Never changes after creation, so shared links keep working. */
function newSlug(title: string) {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 6);
  return `${slugify(title) || "listing"}-${suffix}`;
}

function refreshPublicPages(slug?: string) {
  revalidatePath("/");
  revalidatePath("/properties");
  revalidatePath("/areas");
  if (slug) revalidatePath(`/properties/${slug}`);
  revalidatePath("/dashboard", "layout");
}

/** The database says how many listings an unverified account may publish: "unverified_publish_limit: 3". */
function publishLimitMessage(message?: string) {
  const limit = /(\d+)/.exec(message ?? "")?.[1] ?? "a few";
  return `Until your account is verified you can have ${limit} published listings. Save this as a draft, or verify your account (Dashboard → Setup) to publish more.`;
}

/** The database's photo rule (migration 38): "min_photos: 5" when publishing, "live_min_photos: 5" when removing. */
function photoRuleMessage(message?: string) {
  const min = /(\d+)/.exec(message ?? "")?.[1] ?? LISTING_PHOTO_RULES.minPhotos;
  return message?.includes("live_min_photos")
    ? `A live listing needs at least ${min} photos. Add a new photo first, then remove this one.`
    : `Add at least ${min} photos before you publish. Your other changes weren't saved: press Save changes to keep them.`;
}

function friendlyError(error: { code?: string; message?: string }) {
  console.error("listing action failed", error);
  if (error.code === "42501") return "You don't have permission to do that for this organization.";
  if (error.code === "23514") return "Some details don't meet the listing rules. Check the form and try again.";
  if (error.code === "OCH01") return publishLimitMessage(error.message);
  if (error.code === "OCH04") return photoRuleMessage(error.message);
  return "Something went wrong saving your changes. Please try again.";
}

/**
 * Saves the listing's exact pin (migration 29), or removes it when the form
 * has none. RLS limits this to people who may manage the listing; the database
 * then sets the approximate public point. A failure here doesn't lose the
 * listing, so it is logged and reported, not thrown.
 */
async function savePin(
  supabase: Awaited<ReturnType<typeof createClient>>,
  propertyId: string,
  pin: { lat: number; lng: number } | null
): Promise<boolean> {
  const locations = untyped(supabase).from("property_locations");
  const { error } = pin
    ? await locations.upsert({ property_id: propertyId, lat: pin.lat, lng: pin.lng }, { onConflict: "property_id" })
    : await locations.delete().eq("property_id", propertyId);
  if (error) console.error("listing pin not saved", error);
  return !error;
}

/** Create (no `propertyId`) or update a listing. The submit button's `intent` decides draft vs publish. */
export async function saveListing(_prev: ListingFormState, formData: FormData): Promise<ListingFormState> {
  const rawId = formData.get("propertyId");
  const propertyId = typeof rawId === "string" && rawId ? rawId : undefined;
  const intent = formData.get("intent");

  const parsed = listingSchema.safeParse({
    organizationId: formData.get("organizationId"),
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    listingType: formData.get("listingType"),
    propertyType: formData.get("propertyType"),
    districtId: formData.get("districtId"),
    price: formData.get("price"),
    rentPeriod: formData.get("rentPeriod") || undefined,
    address: formData.get("address") || undefined,
    bedrooms: formData.get("bedrooms"),
    bathrooms: formData.get("bathrooms"),
    areaSqm: formData.get("areaSqm"),
    isFurnished: formData.get("isFurnished") === "on",
    landSizeSqm: formData.get("landSizeSqm"),
    titleDocument: formData.get("titleDocument"),
    completionPercent: formData.get("completionPercent"),
    developmentNote: formData.get("developmentNote") || undefined,
    features: formData.get("features") || undefined,
  });

  if (!parsed.success) {
    const fieldErrors = Object.fromEntries(
      Object.entries(parsed.error.flatten().fieldErrors).map(([k, v]) => [k, v?.[0]])
    );
    return { status: "error", message: "Please check the highlighted fields.", fieldErrors };
  }
  const pin = listingPinSchema.safeParse({ lat: formData.get("pinLat"), lng: formData.get("pinLng") });
  if (!pin.success) {
    return { status: "error", message: "Please check the highlighted fields.", fieldErrors: { pin: pin.error.issues[0]?.message } };
  }
  if (propertyId !== undefined && !uuid.safeParse(propertyId).success) {
    return { status: "error", message: "This listing can't be found." };
  }

  const v = parsed.data;
  const fields = {
    title: v.title,
    description: v.description || null,
    listing_type: v.listingType,
    category: PROPERTY_TYPE_CATEGORY[v.propertyType],
    property_type: v.propertyType,
    district_id: v.districtId,
    price: v.price,
    rent_period: v.listingType === "rent" ? (v.rentPeriod ?? "year") : null,
    address: v.address || null,
    bedrooms: v.bedrooms ?? null,
    bathrooms: v.bathrooms ?? null,
    area_sqm: v.areaSqm ?? null,
    is_furnished: v.isFurnished,
    features: v.features,
    land_size_sqm: v.landSizeSqm ?? null,
    title_document: v.titleDocument ?? null,
    completion_percent: v.completionPercent ?? null,
    development_note: v.completionPercent !== undefined ? v.developmentNote || null : null,
  };

  const supabase = await createClient();

  if (!propertyId) {
    const { data, error } = await supabase
      .from("properties")
      .insert({
        ...fields,
        organization_id: v.organizationId,
        slug: newSlug(v.title),
        status: intent === "publish" ? "published" : "draft",
      })
      .select("id, slug")
      .single();
    if (error) return { status: "error", message: friendlyError(error) };
    const pinSaved = pin.data ? await savePin(supabase, data.id, pin.data) : true;
    refreshPublicPages(data.slug);
    // Straight on to photos.
    redirect(`/dashboard/listings/${data.id}/edit?created=1${pinSaved ? "" : "&pin=error"}`);
  }

  const update = intent === "publish" ? { ...fields, status: "published" as const } : fields;
  const { data, error } = await supabase
    .from("properties")
    .update(update)
    .eq("id", propertyId)
    .select("slug, status")
    .maybeSingle();
  if (error) return { status: "error", message: friendlyError(error) };
  if (!data) return { status: "error", message: "You can't edit this listing." };

  // Remove the pin only when the form had one to remove: if the saved pin
  // couldn't be loaded, the form is empty and must not wipe it.
  const pinSaved = pin.data || formData.get("hadPin") === "1" ? await savePin(supabase, propertyId, pin.data) : true;
  refreshPublicPages(data.slug);
  const saved = intent === "publish" ? "Published. The listing is now live." : "Changes saved.";
  return { status: "saved", message: pinSaved ? saved : `${saved} The map pin couldn't be saved; please try again.` };
}

export type PinSuggestion = { ok: true; lat: number; lng: number; rough: boolean } | { ok: false; message: string };

/**
 * Suggests a pin from the listing's address with Google (only when the key is
 * set). Signed-in members of the organization only, so the key can't be used
 * by anyone else. The agent still checks and drags the pin before saving.
 */
export async function suggestListingPin(input: { organizationId: string; districtId: string; address: string }): Promise<PinSuggestion> {
  if (!geocodingConfigured()) return { ok: false, message: "Address suggestions aren't switched on yet. Drag the pin instead." };
  const parsed = z
    .object({ organizationId: uuid, districtId: z.coerce.number().int().positive().optional(), address: z.string().trim().max(200) })
    .safeParse({ ...input, districtId: input.districtId || undefined });
  if (!parsed.success) return { ok: false, message: "Choose a district or type the street first." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Please sign in again." };
  const { data: member } = await supabase
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", parsed.data.organizationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!member) return { ok: false, message: "You can't place pins for this organization." };

  const district = parsed.data.districtId
    ? (await supabase.from("districts").select("name").eq("id", parsed.data.districtId).maybeSingle()).data?.name
    : undefined;
  const parts = [parsed.data.address, district, "Abuja", "Nigeria"].filter(Boolean);
  if (parts.length <= 2) return { ok: false, message: "Choose a district or type the street first." };

  try {
    const point = await geocodeAbujaAddress(parts.join(", "));
    if (!point) return { ok: false, message: "Google couldn't find that address in Abuja. Drag the pin to the home instead." };
    return { ok: true, ...point };
  } catch (error) {
    console.error("suggestListingPin failed", error);
    return { ok: false, message: "The suggestion didn't work just now. Drag the pin to the home instead." };
  }
}

const STATUSES = ["draft", "published", "archived"] as const;

/**
 * Publish, unpublish (back to draft) or archive. Used by plain form buttons,
 * so the result goes back in the URL and the page says what happened.
 */
export async function setListingStatus(formData: FormData): Promise<void> {
  const id = uuid.safeParse(formData.get("propertyId"));
  const status = z.enum(STATUSES).safeParse(formData.get("status"));
  if (!id.success || !status.success) return;
  const from = formData.get("from");
  // Only ever back to a listings page of ours.
  const back = typeof from === "string" && /^\/dashboard\/listings(\/[0-9a-f-]{36}\/edit)?(\?[\w=&-]*)?$/i.test(from) ? from : "/dashboard/listings";
  const done = (result: string) => redirect(`${back}${back.includes("?") ? "&" : "?"}result=${result}`);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .update({ status: status.data })
    .eq("id", id.data)
    .select("slug, organization_id")
    .maybeSingle();
  if (error) {
    console.error("setListingStatus failed", error);
    if (error.code === "OCH01") {
      const { data: row } = await supabase.from("properties").select("organization_id").eq("id", id.data).maybeSingle();
      redirect(`/dashboard/setup?org=${row?.organization_id ?? ""}&limit=reached`);
    }
    if (error.code === "OCH04") return done("photos");
  }
  if (error || !data) return done("error");

  refreshPublicPages(data.slug);
  if (status.data === "published") return done("published");
  // Customers may still be booked to view it: the database has told the team (migration 37).
  const booked = await getOrganizationInspections(data.organization_id)
    .then((list) => list?.some((i) => i.propertySlug === data.slug && i.status === "confirmed" && new Date(i.startsAt).getTime() > Date.now()))
    .catch(() => false);
  return done(booked ? "hidden-booked" : "hidden");
}

/** Change several listings together; the database checks membership for every id atomically. */
export async function bulkSetListingStatus(propertyIds: string[], status: ListingStatus): Promise<ActionResult> {
  const ids = z.array(uuid).min(1).max(200).safeParse(propertyIds);
  const nextStatus = z.enum(STATUSES).safeParse(status);
  if (!ids.success || new Set(ids.data).size !== ids.data.length || !nextStatus.success) {
    return { ok: false, message: "Select valid listings and try again." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("bulk_set_listing_status", {
    property_ids: ids.data,
    next_status: nextStatus.data,
  });
  if (error) {
    console.error("bulkSetListingStatus failed", error);
    return {
      ok: false,
      message:
        error.code === "42501"
          ? "You don't have access to every selected listing."
          : error.code === "OCH01"
            ? publishLimitMessage(error.message)
            : error.code === "OCH04"
              ? `Nothing was changed: at least one of these has fewer than ${LISTING_PHOTO_RULES.minPhotos} photos. Add photos to it, or leave it out.`
              : "The selected listings couldn't be updated.",
    };
  }

  refreshPublicPages();
  return { ok: true };
}

/** Clone listing details into a new private draft. Photos and admin-only merchandising are not copied. */
export async function duplicateListing(formData: FormData): Promise<void> {
  const id = uuid.safeParse(formData.get("propertyId"));
  const organizationId = formData.get("organizationId");
  if (!id.success || typeof organizationId !== "string" || !uuid.safeParse(organizationId).success) return;

  const supabase = await createClient();
  const { data: source, error: sourceError } = await supabase
    .from("properties")
    .select("organization_id, district_id, title, description, listing_type, category, property_type, price, rent_period, address, bedrooms, bathrooms, area_sqm, is_furnished, features, land_size_sqm, title_document, completion_percent, development_note")
    .eq("id", id.data)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (sourceError || !source) {
    if (sourceError) console.error("duplicateListing source failed", sourceError);
    redirect(`/dashboard/listings?org=${encodeURIComponent(organizationId)}&error=duplicate`);
  }

  const title = `${source.title.slice(0, 112).trimEnd()} (copy)`;
  const { data: duplicate, error } = await supabase
    .from("properties")
    .insert({
      ...source,
      title,
      slug: newSlug(title),
      status: "draft",
      is_featured: false,
      deal_label: null,
      published_at: null,
    })
    .select("id")
    .single();
  if (error || !duplicate) {
    if (error) console.error("duplicateListing failed", error);
    redirect(`/dashboard/listings?org=${encodeURIComponent(organizationId)}&error=duplicate`);
  }

  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/listings/${duplicate.id}/edit?created=1&duplicated=1`);
}

/** Deletes a listing and its photo files. Owners and admins only (RLS). */
export async function deleteListing(formData: FormData): Promise<void> {
  const id = uuid.safeParse(formData.get("propertyId"));
  const org = formData.get("organizationId");
  if (!id.success) return;

  const supabase = await createClient();
  const { data: photos } = await supabase.from("property_images").select("storage_path").eq("property_id", id.data);

  const { data: deleted, error } = await supabase
    .from("properties")
    .delete()
    .eq("id", id.data)
    .select("slug")
    .maybeSingle();
  if (error) console.error("deleteListing failed", error);

  if (deleted) {
    const paths = (photos ?? []).flatMap((p) => (p.storage_path ? photoFilePaths(p.storage_path) : []));
    if (paths.length) {
      const { error: storageError } = await supabase.storage.from(BUCKET).remove(paths);
      if (storageError) console.error("deleteListing: photo files not removed", storageError);
    }
    refreshPublicPages(deleted.slug);
  }
  // OCH03: it has inspections to come or payments on record (migration 37).
  const outcome = deleted ? "deleted=1" : error?.code === "OCH03" ? "error=in-use" : "error=delete";
  redirect(`/dashboard/listings?org=${typeof org === "string" ? encodeURIComponent(org) : ""}&${outcome}`);
}

export async function removeListingPhoto(imageId: string): Promise<ActionResult> {
  if (!uuid.safeParse(imageId).success) return { ok: false, message: "Photo not found." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("property_images")
    .delete()
    .eq("id", imageId)
    .select("storage_path, property:properties(slug)")
    .maybeSingle();
  if (error) return { ok: false, message: friendlyError(error) };
  if (!data) return { ok: false, message: "Photo not found." };

  if (data.storage_path) {
    const { error: storageError } = await supabase.storage.from(BUCKET).remove(photoFilePaths(data.storage_path));
    if (storageError) console.error("removeListingPhoto: file not removed", storageError);
  }
  refreshPublicPages((data as unknown as { property: { slug: string } | null }).property?.slug);
  return { ok: true };
}

/** Moves a photo to the front. The first photo is the one shown on cards. */
export async function setCoverPhoto(propertyId: string, imageId: string): Promise<ActionResult> {
  if (!uuid.safeParse(propertyId).success || !uuid.safeParse(imageId).success) {
    return { ok: false, message: "Photo not found." };
  }
  const supabase = await createClient();
  const { data: photos, error } = await supabase
    .from("property_images")
    .select("id, position")
    .eq("property_id", propertyId)
    .order("position");
  if (error) return { ok: false, message: friendlyError(error) };
  if (!photos.some((p) => p.id === imageId)) return { ok: false, message: "Photo not found." };

  const ordered = [imageId, ...photos.map((p) => p.id).filter((id) => id !== imageId)];
  const results = await Promise.all(
    ordered.map((id, position) => supabase.from("property_images").update({ position }).eq("id", id))
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return { ok: false, message: friendlyError(failed.error) };

  const { data: property } = await supabase.from("properties").select("slug").eq("id", propertyId).maybeSingle();
  refreshPublicPages(property?.slug);
  return { ok: true };
}

/** Persist the full order in one database transaction. */
export async function savePhotoOrder(propertyId: string, imageIds: string[]): Promise<ActionResult> {
  if (!uuid.safeParse(propertyId).success) return { ok: false, message: "Listing not found." };
  const parsedIds = z.array(uuid).max(LISTING_PHOTO_RULES.maxPhotos).safeParse(imageIds);
  if (!parsedIds.success || new Set(parsedIds.data).size !== parsedIds.data.length) {
    return { ok: false, message: "That photo order is invalid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("reorder_property_images", {
    property_uuid: propertyId,
    image_ids: parsedIds.data,
  });
  if (error) return { ok: false, message: friendlyError(error) };

  const { data: property } = await supabase.from("properties").select("slug").eq("id", propertyId).maybeSingle();
  refreshPublicPages(property?.slug);
  return { ok: true };
}

/** Owners and admins put an agent on a listing, or take them off (RLS: migration 26). */
export async function setListingAgent(formData: FormData): Promise<void> {
  const propertyId = uuid.safeParse(formData.get("propertyId"));
  const userId = uuid.safeParse(formData.get("userId"));
  const assign = formData.get("assign") === "1";
  if (!propertyId.success || !userId.success) return;
  const back = `/dashboard/listings/${propertyId.data}/edit`;

  const table = untyped(await createClient()).from("property_agents");
  const { error } = assign
    ? await table.upsert({ property_id: propertyId.data, user_id: userId.data }, { onConflict: "property_id,user_id", ignoreDuplicates: true })
    : await table.delete().eq("property_id", propertyId.data).eq("user_id", userId.data);
  if (error) {
    console.error("setListingAgent failed", error);
    redirect(`${back}?agents=error`);
  }
  revalidatePath(back);
  redirect(`${back}?agents=saved`);
}
