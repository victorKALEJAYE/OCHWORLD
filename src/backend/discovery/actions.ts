"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import { z } from "zod";
import { AREA_COOKIE, areaChoiceSchema, searchOutcomeSchema } from "@/shared/validation/discovery";
import { getAreas } from "./queries";

export type AreaChoiceResult = { status: "ok" } | { status: "error" };

/**
 * Remembers the visitor's area for discovery, or forgets it ("").
 * Only an area slug arrives here: "use my location" picks the nearest area in
 * the browser, so coordinates never reach the server (ADR-0001).
 */
export async function chooseArea(slug: string): Promise<AreaChoiceResult> {
  const parsed = areaChoiceSchema.safeParse(slug);
  if (!parsed.success) return { status: "error" };
  const store = await cookies();
  if (parsed.data === "") {
    store.delete(AREA_COOKIE);
  } else {
    const areas = await getAreas().catch(() => []);
    if (!areas.some((a) => a.slug === parsed.data)) return { status: "error" };
    store.set(AREA_COOKIE, parsed.data, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 180,
    });
  }
  revalidatePath("/");
  return { status: "ok" };
}

/**
 * Records that a search led to a click, save or enquiry: parsed filters,
 * position and ranking version only. No user, visitor or typed text.
 */
export async function recordSearchOutcome(input: unknown): Promise<void> {
  const parsed = searchOutcomeSchema.safeParse(input);
  if (!parsed.success) return;
  const o = parsed.data;
  const f = o.filters;
  const filters = {
    listing: f.listing, category: f.category, type: f.type, district: f.district, period: f.period,
    min_price: f.minPrice, max_price: f.maxPrice, beds: f.beds, has_text: f.hasText ?? false,
  };
  const db = untyped(await createClient());
  const { error } = await db.from("search_events").insert({
    action: o.action,
    position: o.position,
    sort: o.sort,
    filters: JSON.parse(JSON.stringify(filters)),
    property_id: o.propertyId,
    ranking_version: o.rankingVersion,
  });
  // 42P01: the table isn't in this database yet (migration 19). Analytics never break a page.
  if (error && error.code !== "42P01" && error.code !== "PGRST205") console.error("recordSearchOutcome failed", error.code);
}

/** "Reset my recommendations" for a signed-in account (the browser clears its own). */
export async function resetRecommendations(): Promise<AreaChoiceResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const { error } = await untyped(supabase).rpc("reset_my_preferences");
    if (error && error.code !== "PGRST202") {
      console.error("resetRecommendations failed", error.code);
      return { status: "error" };
    }
  }
  revalidatePath("/");
  return { status: "ok" };
}

export type AreaCentre = { slug: string; name: string; centre: [number, number] | null };

/**
 * Area names and centres, so the browser can turn the visitor's position into
 * the nearest area itself. The position never comes to the server.
 */
export async function getAreaCentres(): Promise<AreaCentre[]> {
  const areas = await getAreas().catch(() => []);
  return areas.map(({ slug, name, centre }) => ({ slug, name, centre }));
}

const locationChoiceSchema = z.enum(["enabled", "declined"]);

/**
 * Saves the signed-in user's answer to "Find properties closer to you" in
 * their own auth metadata (only they can change it), so the question isn't
 * asked again. Holds the choice only, never a location.
 */
export async function setLocationChoice(choice: unknown): Promise<AreaChoiceResult> {
  const parsed = locationChoiceSchema.safeParse(choice);
  if (!parsed.success) return { status: "error" };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "error" };
  const { error } = await supabase.auth.updateUser({ data: { location_choice: parsed.data } });
  if (error) {
    console.error("setLocationChoice failed", error.status);
    return { status: "error" };
  }
  revalidatePath("/", "layout");
  return { status: "ok" };
}
