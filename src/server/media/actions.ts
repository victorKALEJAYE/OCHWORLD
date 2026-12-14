"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/server/db/server";
import { untyped } from "@/server/db/untyped";
import {
  startUploadSchema,
  type MediaResult,
  type StartUploadInput,
  type StartUploadResult,
  type UploadTarget,
} from "@/shared/media";
import { clearExpiredUploads, explainMediaError, MEDIA_NOT_YET, removeFiles } from "./service";

/**
 * Uploads (docs/plans/2026-12-architecture-proposal.md §11.3, ADR-0006):
 *   startUpload  → the database checks permission, type, size and limits and
 *                  names the files; we return a signed upload URL token for each
 *   (browser)    → sends the files straight to Storage, never through our server
 *   finishUpload → the database checks the files arrived and records them
 *   cancelUpload → a failed upload is dropped with any part that arrived
 */

type BeginRow = { upload_id: string | null; bucket: string; storage_path: string | null; card_path: string | null; existing_id: string | null };

const uploadId = z.string().uuid();
const OLD_DATABASE = "Uploads are being upgraded. Please try again in a few minutes.";

export async function startUpload(input: StartUploadInput): Promise<StartUploadResult> {
  const parsed = startUploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "That file can't be uploaded. Check its type and size." };
  const v = parsed.data;

  const supabase = await createClient();
  await clearExpiredUploads(supabase);

  const { data, error } = await untyped(supabase).rpc("begin_media_upload", {
    p_kind: v.kind,
    p_entity: v.entityId,
    p_mime: v.mime,
    p_size: v.size,
    p_original_name: v.name,
    p_sha256: v.sha256 ?? null,
    p_width: v.kind === "property_photo" ? (v.width ?? null) : null,
    p_height: v.kind === "property_photo" ? (v.height ?? null) : null,
    p_document_kind: v.kind === "verification_document" ? v.documentKind : null,
  });
  if (error) {
    if (MEDIA_NOT_YET.has(error.code)) return { ok: false, message: OLD_DATABASE, legacy: true };
    console.error("startUpload failed", error);
    return { ok: false, message: explainMediaError(error) };
  }
  const row = (data as BeginRow[])[0];
  if (!row) return { ok: false, message: explainMediaError(null) };
  if (row.existing_id) return { ok: true, existing: true };
  if (!row.upload_id || !row.storage_path) return { ok: false, message: explainMediaError(null) };

  const wanted: Omit<UploadTarget, "token">[] = row.card_path
    ? [
        { role: "gallery", bucket: row.bucket, path: row.storage_path },
        { role: "card", bucket: row.bucket, path: row.card_path },
      ]
    : [{ role: "file", bucket: row.bucket, path: row.storage_path }];

  const targets: UploadTarget[] = [];
  for (const t of wanted) {
    const { data: signed, error: signError } = await supabase.storage.from(t.bucket).createSignedUploadUrl(t.path);
    if (signError || !signed) {
      console.error("startUpload: signing failed", signError);
      await cancelUpload(row.upload_id);
      return { ok: false, message: explainMediaError(null) };
    }
    targets.push({ ...t, token: signed.token });
  }
  return { ok: true, existing: false, uploadId: row.upload_id, targets };
}

export async function finishUpload(id: string): Promise<MediaResult> {
  if (!uploadId.safeParse(id).success) return { ok: false, message: explainMediaError(null) };
  const supabase = await createClient();
  const db = untyped(supabase);

  const { data: upload, error: readError } = await db
    .from("media_uploads")
    .select("kind, bucket, storage_path, card_path")
    .eq("id", id)
    .maybeSingle();
  if (readError || !upload) {
    if (readError) console.error("finishUpload: intent not read", readError);
    return { ok: false, message: explainMediaError(null) };
  }
  const u = upload as { kind: string; bucket: string; storage_path: string; card_path: string | null };
  const publicUrl = (path: string | null) => (path ? supabase.storage.from(u.bucket).getPublicUrl(path).data.publicUrl : null);

  const { data, error } = await db.rpc("finish_media_upload", {
    p_upload: id,
    p_url: u.kind === "property_photo" ? publicUrl(u.storage_path) : null,
    p_card_url: u.kind === "property_photo" ? publicUrl(u.card_path) : null,
  });
  if (error) {
    console.error("finishUpload failed", error);
    return { ok: false, message: explainMediaError(error) };
  }

  if (u.kind === "property_photo") {
    const propertyId = (data as { property_id: string | null }[])[0]?.property_id;
    const { data: property } = propertyId
      ? await supabase.from("properties").select("slug").eq("id", propertyId).maybeSingle()
      : { data: null };
    revalidatePath("/");
    revalidatePath("/properties");
    if (property?.slug) revalidatePath(`/properties/${property.slug}`);
    revalidatePath("/dashboard", "layout");
  } else {
    revalidatePath("/dashboard/setup");
  }
  return { ok: true };
}

export async function cancelUpload(id: string): Promise<MediaResult> {
  if (!uploadId.safeParse(id).success) return { ok: true };
  const supabase = await createClient();
  const { data, error } = await untyped(supabase).rpc("cancel_media_upload", { p_upload: id });
  if (error) {
    console.error("cancelUpload failed", error);
    return { ok: true };
  }
  const files = (data ?? []) as { bucket: string; path: string }[];
  if (files.length) await removeFiles(supabase, files);
  return { ok: true };
}
