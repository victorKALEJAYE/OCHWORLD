"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import { adPackageSchema } from "@/shared/ads";
import type { AdFormState } from "./actions";

/**
 * OCHWORLD team: packages and prices, review, pause, placements. The database
 * refuses everyone who isn't a platform admin (RLS and function checks).
 */

const ADMIN_PATH = "/dashboard/operations/ads";
const uuid = z.string().uuid();

function refresh() {
  revalidatePath(ADMIN_PATH);
  revalidatePath("/dashboard/ads");
}

function failed(what: string, error: { code?: string; message?: string }): AdFormState {
  console.error(`${what} failed`, error);
  if (error.code === "42501") return { status: "error", message: "Only the OCHWORLD team can do that." };
  if (error.code === "23503") return { status: "error", message: "This package has ads and can't be deleted. Switch it off instead." };
  if (error.message === "reason_required") return { status: "error", message: "Please give a reason (at least 5 characters). The account will see it." };
  if (error.message === "already_reviewed") return { status: "error", message: "This ad has already been reviewed." };
  return { status: "error", message: "Something went wrong. Please try again." };
}

export async function savePackage(_prev: AdFormState, formData: FormData): Promise<AdFormState> {
  const parsed = adPackageSchema.safeParse({
    id: formData.get("id") || undefined,
    placement: formData.get("placement"),
    name: formData.get("name"),
    description: formData.get("description") ?? undefined,
    days: formData.get("days"),
    priceNaira: formData.get("priceNaira"),
    impressionsCap: formData.get("impressionsCap") ?? "",
    organizationTypes: formData.getAll("organizationTypes"),
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the package details." };
  const v = parsed.data;
  const row = {
    name: v.name,
    description: v.description,
    days: v.days,
    price_naira: v.priceNaira,
    impressions_cap: v.impressionsCap,
    organization_types: v.organizationTypes,
    is_active: v.isActive,
  };
  const db = untyped(await createClient());
  const { error } = v.id
    ? await db.from("ad_packages").update(row).eq("id", v.id)
    : await db.from("ad_packages").insert({ ...row, placement: v.placement });
  if (error) return failed("savePackage", error);
  refresh();
  return { status: "success", message: v.id ? "Package saved." : v.isActive ? "Package added and on sale." : "Package added (switched off)." };
}

export async function deletePackage(formData: FormData): Promise<void> {
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return;
  const { error } = await untyped(await createClient()).from("ad_packages").delete().eq("id", id.data);
  if (error) console.error("deletePackage failed", error);
  refresh();
}

export async function reviewCampaign(_prev: AdFormState, formData: FormData): Promise<AdFormState> {
  const id = uuid.safeParse(formData.get("campaignId"));
  const decision = formData.get("decision");
  if (!id.success || (decision !== "approve" && decision !== "reject")) return { status: "error", message: "Please reload the page." };
  const reason = String(formData.get("reason") ?? "").trim();
  const { error } = await untyped(await createClient()).rpc("review_ad_campaign", {
    p_campaign: id.data,
    p_approve: decision === "approve",
    p_reason: decision === "reject" ? reason : null,
  });
  if (error) return failed("reviewCampaign", error);
  refresh();
  return { status: "success", message: decision === "approve" ? "Approved. The account can now pay." : "Rejected. The account sees your reason." };
}

export async function setCampaignPaused(formData: FormData): Promise<void> {
  const id = uuid.safeParse(formData.get("campaignId"));
  if (!id.success) return;
  const { error } = await untyped(await createClient()).rpc("set_ad_campaign_paused", {
    p_campaign: id.data,
    p_paused: formData.get("paused") === "true",
  });
  if (error) console.error("setCampaignPaused failed", error);
  refresh();
}

export async function setPlacementActive(formData: FormData): Promise<void> {
  const key = z.enum(["search_results", "home_featured"]).safeParse(formData.get("key"));
  if (!key.success) return;
  const { error } = await untyped(await createClient())
    .from("ad_placements")
    .update({ is_active: formData.get("active") === "true" })
    .eq("key", key.data);
  if (error) console.error("setPlacementActive failed", error);
  refresh();
  revalidatePath("/");
  revalidatePath("/properties");
}
