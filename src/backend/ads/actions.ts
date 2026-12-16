"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import { initializeTransaction, paymentsConfigured } from "@/backend/integrations/paystack";
import { adEventsSchema, campaignRequestSchema } from "@/shared/ads";
import { adErrorMessage } from "./errors";
import { ADS_NOT_YET } from "./queries";

/**
 * Sponsored listings: members request (agents for listings they work on,
 * migration 26), owners and admins cancel and pay; visitors' views and clicks
 * are counted. Every rule lives in the database functions of migrations 21
 * and 26; these validate input and turn error codes into plain words.
 */

export type AdFormState = { status: "idle" } | { status: "success"; message: string } | { status: "error"; message: string };

const ADS_PATH = "/dashboard/ads";
const uuid = z.string().uuid();

export async function requestCampaign(_prev: AdFormState, formData: FormData): Promise<AdFormState> {
  const parsed = campaignRequestSchema.safeParse({ propertyId: formData.get("propertyId"), packageId: formData.get("packageId") });
  if (!parsed.success) return { status: "error", message: "Choose a listing and a package." };
  const { error } = await untyped(await createClient()).rpc("create_ad_campaign", {
    p_property: parsed.data.propertyId,
    p_package: parsed.data.packageId,
  });
  if (error) {
    console.error("requestCampaign failed", error);
    return { status: "error", message: adErrorMessage(error) };
  }
  revalidatePath(ADS_PATH);
  return { status: "success", message: "Sent for review. We'll check the listing, then you can pay and the ad goes live." };
}

export async function cancelCampaign(formData: FormData): Promise<void> {
  const id = uuid.safeParse(formData.get("campaignId"));
  if (!id.success) return;
  const { error } = await untyped(await createClient()).rpc("cancel_ad_campaign", { p_campaign: id.data });
  if (error) console.error("cancelCampaign failed", error);
  revalidatePath(ADS_PATH);
}

/** Opens Paystack checkout for an approved ad. */
export async function payForCampaign(formData: FormData): Promise<void> {
  const id = uuid.safeParse(formData.get("campaignId"));
  const org = formData.get("organizationId");
  const back = `${ADS_PATH}?org=${typeof org === "string" ? encodeURIComponent(org) : ""}`;
  if (!id.success) redirect(back);
  if (!paymentsConfigured()) redirect(`${back}&payment=unavailable`);

  const { data, error } = await untyped(await createClient()).rpc("begin_ad_payment", { p_campaign: id.data });
  const row = (Array.isArray(data) ? data[0] : data) as { payment_reference: string; amount: number; email: string } | null;
  if (error || !row) {
    if (error) console.error("payForCampaign failed", error);
    redirect(`${back}&payment=not_payable`);
  }
  let url: string;
  try {
    url = await initializeTransaction({
      email: row.email,
      amountNaira: row.amount,
      reference: row.payment_reference,
      callbackUrl: `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/dashboard/ads/payment/callback`,
      metadata: { campaign_id: id.data },
    });
  } catch (e) {
    console.error("payForCampaign: Paystack initialize failed", e);
    redirect(`${back}&payment=error`);
  }
  redirect(url);
}

/** Counts sponsored views, clicks and enquiries. Never fails the page. */
export async function recordAdEvents(input: { visitor: string; events: { c: string; k: "impression" | "click" | "enquiry" }[] }): Promise<void> {
  const parsed = adEventsSchema.safeParse(input);
  if (!parsed.success) return;
  const { error } = await untyped(await createClient()).rpc("record_ad_events", {
    p_visitor: parsed.data.visitor,
    p_events: parsed.data.events,
  });
  if (error && !ADS_NOT_YET.has(error.code)) console.error("recordAdEvents failed", error);
}
