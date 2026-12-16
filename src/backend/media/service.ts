import type { TypedSupabaseClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";

/** Database error → what to tell the person. Technical detail goes to the server log. */
export function explainMediaError(error: { code?: string; message?: string } | null | undefined): string {
  const message = error?.message ?? "";
  if (error?.code === "42501") return "You don't have permission to upload here.";
  if (message === "too_many_photos") return "A listing can have up to 20 photos. Remove one first.";
  if (message === "too_many_documents") return "You've added the most documents allowed. Remove one first.";
  if (message === "too_many_uploads") return "Too many uploads are in progress. Wait for them to finish and try again.";
  if (message === "file_too_large") return "That file is too large.";
  if (message === "unsupported_type") return "That file type isn't supported.";
  if (message === "under_review") return "Your documents are being reviewed. You can change them after we reply.";
  if (message === "wrong_document_kind") return "That document isn't needed for this type of account.";
  if (message === "file_not_uploaded" || message === "upload_expired") return "The file didn't finish uploading. Please try again.";
  return "The upload couldn't be saved. Please try again.";
}

/** Error codes meaning "migration 20 isn't applied to this database yet". */
export const MEDIA_NOT_YET = new Set(["42P01", "42883", "PGRST202", "PGRST205"]);

/** Removes files (best effort, logged); groups paths by bucket. */
export async function removeFiles(supabase: TypedSupabaseClient, files: { bucket: string; path: string }[]) {
  const byBucket = new Map<string, string[]>();
  for (const f of files) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.path]);
  for (const [bucket, paths] of byBucket) {
    const { error } = await supabase.storage.from(bucket).remove(paths);
    if (error) console.error("media: files not removed", bucket, error);
  }
}

/** Clears the caller's expired upload intents and their files. Never fails the caller. */
export async function clearExpiredUploads(supabase: TypedSupabaseClient) {
  const { data, error } = await untyped(supabase).rpc("clear_my_expired_uploads");
  if (error) {
    if (!MEDIA_NOT_YET.has(error.code)) console.error("media: clearing expired uploads failed", error);
    return;
  }
  const files = (data ?? []) as { bucket: string; path: string }[];
  if (files.length) await removeFiles(supabase, files);
}
