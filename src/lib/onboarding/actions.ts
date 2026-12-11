"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { untyped } from "@/lib/inspections/db";
import { DOCUMENT_RULES, type DocumentKind } from "@/lib/onboarding/types";
import { createClient } from "@/lib/supabase/server";

/**
 * Onboarding and verification actions (Phase 6). Every rule is checked again
 * in the database functions (migration 15); the checks here are only for
 * friendly messages.
 */

export type StepState =
  | { status: "idle" }
  | { status: "saved"; message: string }
  | { status: "error"; message: string; fieldErrors?: Partial<Record<string, string>> };

export type ActionResult = { ok: true; message?: string } | { ok: false; message: string };

const SETUP_PATH = "/dashboard/setup";
const REVIEW_PATH = "/dashboard/operations/verifications";
const uuid = z.string().uuid();
const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};

/** Database error code/message → what to tell the person. */
function explain(error: { code?: string; message?: string } | null | undefined): string {
  const message = error?.message ?? "";
  if (error?.code === "42501") return "You don't have permission to do that. Only owners and admins can manage verification.";
  if (message.startsWith("missing_documents")) return "Please add every required document before sending.";
  if (message === "profile_incomplete") return "Please finish your profile first.";
  if (message === "under_review") return "Your documents are being reviewed. You can change them after we reply.";
  if (message === "already_sent") return "That document has been sent for review and can't be removed.";
  if (message === "wrong_document_kind") return "That document isn't needed for this type of account.";
  if (message === "file_not_uploaded") return "The file didn't finish uploading. Please try again.";
  if (message === "too_many_documents") return "You've added the most documents allowed. Remove one first.";
  if (message === "already_reviewed") return "This request has already been decided.";
  if (message === "reason_required") return "Please give a reason (at least 5 characters). The account will see it.";
  return "Something went wrong. Please try again.";
}

// ---------------------------------------------------------------------------
// Stage 2: profile
// ---------------------------------------------------------------------------

const FIELD_FOR: Record<string, [string, string]> = {
  invalid_phone: ["phone", "Enter a valid Nigerian phone number, e.g. 0803 123 4567."],
  invalid_address: ["address", "Enter the full address (at least 5 characters)."],
  invalid_relationship: ["landlordRelationship", "Tell us how you hold the property."],
  invalid_email: ["email", "Enter a valid business email address."],
  invalid_cac: ["cacNumber", "Enter the CAC number as shown on the certificate, e.g. RC123456."],
  invalid_about: ["about", "Keep this under 2,000 characters."],
};

/** Saves the profile step in one write. */
export async function saveOrganizationProfile(_prev: StepState, formData: FormData): Promise<StepState> {
  const organizationId = uuid.safeParse(formData.get("organizationId"));
  if (!organizationId.success) return { status: "error", message: "Something went wrong. Please reload the page." };
  const relationship = text(formData, "landlordRelationship");

  const db = untyped(await createClient());
  const { error } = await db.rpc("save_organization_profile", {
    p_organization: organizationId.data,
    p_phone: text(formData, "phone"),
    p_address: text(formData, "address"),
    p_email: text(formData, "email") || null,
    p_about: text(formData, "about") || null,
    p_cac_number: text(formData, "cacNumber") || null,
    p_landlord_relationship: relationship || null,
  });

  if (error) {
    const field = FIELD_FOR[error.message ?? ""];
    if (field) return { status: "error", message: "Please check the highlighted field.", fieldErrors: { [field[0]]: field[1] } };
    console.error("saveOrganizationProfile failed", error);
    return { status: "error", message: explain(error) };
  }

  revalidatePath(SETUP_PATH);
  revalidatePath("/dashboard");
  return { status: "saved", message: "Profile saved." };
}

// ---------------------------------------------------------------------------
// Stage 3: documents
// ---------------------------------------------------------------------------

const documentSchema = z.object({
  organizationId: uuid,
  kind: z.enum(["id_document", "ownership_proof", "cac_certificate"]),
  storagePath: z.string().regex(/^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,120}$/),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(DOCUMENT_RULES.types),
  sizeBytes: z.number().int().min(1).max(DOCUMENT_RULES.maxBytes),
});

/**
 * Records a file the browser has just uploaded to the private bucket. If the
 * database refuses it, the file is removed again so nothing is left behind.
 */
export async function recordVerificationDocument(input: {
  organizationId: string;
  kind: DocumentKind;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}): Promise<ActionResult> {
  const parsed = documentSchema.safeParse(input);
  const supabase = await createClient();
  if (!parsed.success) {
    await supabase.storage.from("verification-documents").remove([input.storagePath]);
    return { ok: false, message: "Use a PDF, JPG, PNG or WebP file up to 10 MB." };
  }
  const v = parsed.data;
  const { error } = await untyped(supabase).rpc("add_verification_document", {
    p_organization: v.organizationId,
    p_kind: v.kind,
    p_storage_path: v.storagePath,
    p_file_name: v.fileName,
    p_mime_type: v.mimeType,
    p_size_bytes: v.sizeBytes,
  });
  if (error) {
    console.error("recordVerificationDocument failed", error);
    await supabase.storage.from("verification-documents").remove([v.storagePath]);
    return { ok: false, message: explain(error) };
  }
  revalidatePath(SETUP_PATH);
  return { ok: true };
}

/** Removes a document that hasn't been sent yet, and its file. */
export async function removeVerificationDocument(formData: FormData): Promise<void> {
  const id = uuid.safeParse(formData.get("documentId"));
  if (!id.success) return;
  const supabase = await createClient();
  const { data: path, error } = await untyped(supabase).rpc("remove_verification_document", { p_document: id.data });
  if (error) {
    console.error("removeVerificationDocument failed", error);
    return;
  }
  if (typeof path === "string") {
    const { error: storageError } = await supabase.storage.from("verification-documents").remove([path]);
    if (storageError) console.error("removing the document file failed", storageError);
  }
  revalidatePath(SETUP_PATH);
}

/** Sends the profile and documents for review. */
export async function submitVerification(_prev: StepState, formData: FormData): Promise<StepState> {
  const organizationId = uuid.safeParse(formData.get("organizationId"));
  if (!organizationId.success) return { status: "error", message: "Something went wrong. Please reload the page." };
  const { error } = await untyped(await createClient()).rpc("submit_verification", { p_organization: organizationId.data });
  if (error) {
    console.error("submitVerification failed", error);
    return { status: "error", message: explain(error) };
  }
  revalidatePath(SETUP_PATH);
  revalidatePath("/dashboard");
  revalidatePath(REVIEW_PATH);
  return { status: "saved", message: "Sent. We'll review your documents and let you know." };
}

// ---------------------------------------------------------------------------
// OCHWORLD review (platform admins; the database refuses everyone else)
// ---------------------------------------------------------------------------

export async function reviewVerification(_prev: StepState, formData: FormData): Promise<StepState> {
  const requestId = uuid.safeParse(formData.get("requestId"));
  const decision = formData.get("decision");
  if (!requestId.success || (decision !== "approve" && decision !== "reject")) {
    return { status: "error", message: "Something went wrong. Please reload the page." };
  }
  const reason = text(formData, "reason");
  if (decision === "reject" && reason.length < 5) {
    return { status: "error", message: "Please give a reason the account will see.", fieldErrors: { reason: "At least 5 characters." } };
  }
  const { error } = await untyped(await createClient()).rpc("review_verification", {
    p_request: requestId.data,
    p_approve: decision === "approve",
    p_reason: decision === "reject" ? reason : null,
  });
  if (error) {
    console.error("reviewVerification failed", error);
    return { status: "error", message: explain(error) };
  }
  revalidatePath(REVIEW_PATH);
  revalidatePath("/agents", "layout");
  return { status: "saved", message: decision === "approve" ? "Approved." : "Rejected. The account can see your reason." };
}

export async function setPublishLimitExempt(formData: FormData): Promise<void> {
  const organizationId = uuid.safeParse(formData.get("organizationId"));
  if (!organizationId.success) return;
  const { error } = await untyped(await createClient()).rpc("set_publish_limit_exempt", {
    p_organization: organizationId.data,
    p_exempt: formData.get("exempt") === "true",
  });
  if (error) console.error("setPublishLimitExempt failed", error);
  revalidatePath(REVIEW_PATH);
}

const settingsSchema = z.object({
  unverified_listing_limit: z.coerce.number().int().min(0).max(1000),
  verification_valid_months: z.coerce.number().int().min(1).max(120),
});

export async function saveOnboardingSettings(_prev: StepState, formData: FormData): Promise<StepState> {
  const parsed = settingsSchema.safeParse({
    unverified_listing_limit: formData.get("unverified_listing_limit"),
    verification_valid_months: formData.get("verification_valid_months"),
  });
  if (!parsed.success) return { status: "error", message: "Use whole numbers: limit 0–1000, months 1–120." };
  const { data, error } = await untyped(await createClient())
    .from("onboarding_settings")
    .update(parsed.data)
    .eq("id", true)
    .select("id");
  if (error || !data?.length) {
    console.error("saveOnboardingSettings failed", error);
    return { status: "error", message: "Only the OCHWORLD team can change these settings." };
  }
  revalidatePath(REVIEW_PATH);
  return { status: "saved", message: "Settings saved." };
}
