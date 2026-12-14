/**
 * Browser side of uploads (proposal §11.3, ADR-0006).
 *
 * - Photos are resized here, before upload, into a 1600 px gallery file and a
 *   480 px card file (WebP, or JPEG where the browser can't make WebP).
 *   Redrawing also drops the location data phones embed in photos.
 * - Each file is fingerprinted (SHA-256) so the same photo isn't stored twice.
 * - Files go straight to Storage with the signed tokens the server issued;
 *   nothing passes through our server. Failed sends are retried with backoff.
 *
 * Server actions are passed in (client/ must not import server code).
 */
import { createClient } from "@/client/supabase";
import {
  DOCUMENT_UPLOAD,
  PHOTO_SIZES,
  PHOTO_UPLOAD,
  UPLOAD_QUEUE,
  fitWithin,
  retryDelay,
  type MediaResult,
  type StartUploadInput,
  type StartUploadResult,
  type UploadTarget,
} from "@/shared/media";

export type UploadApi = {
  startUpload: (input: StartUploadInput) => Promise<StartUploadResult>;
  finishUpload: (id: string) => Promise<MediaResult>;
  cancelUpload: (id: string) => Promise<MediaResult>;
};

/** "added": stored now; "duplicate": this exact file was already there; "legacy": the database is older (see fallback). */
export type UploadOutcome = { status: "added" | "duplicate" } | { status: "legacy" } | { status: "error"; message: string };

export async function sha256Hex(blob: Blob): Promise<string | undefined> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined; // insecure context or very old browser: skip duplicate detection
  }
}

export type PhotoFiles = { gallery: Blob; card: Blob; mime: "image/webp" | "image/jpeg"; width: number; height: number };

/** Makes the gallery and card files. Throws with a person-readable message. */
export async function makePhotoFiles(file: File): Promise<PhotoFiles> {
  if (!(PHOTO_UPLOAD.inputTypes as readonly string[]).includes(file.type)) {
    throw new Error(`${file.name}: use a JPG, PNG or WebP photo.`);
  }
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const gallery = await render(bitmap, PHOTO_SIZES.gallery, "image/webp");
    const mime = gallery.blob.type === "image/webp" ? "image/webp" : "image/jpeg";
    const finalGallery = mime === "image/webp" ? gallery : await render(bitmap, PHOTO_SIZES.gallery, "image/jpeg");
    const card = await render(bitmap, PHOTO_SIZES.card, mime);
    if (finalGallery.blob.size > PHOTO_UPLOAD.maxBytes) throw new Error(`${file.name} is too large.`);
    return { gallery: finalGallery.blob, card: card.blob, mime, width: finalGallery.width, height: finalGallery.height };
  } finally {
    bitmap.close();
  }
}

async function render(bitmap: ImageBitmap, edge: number, type: string) {
  const { width, height } = fitWithin(bitmap.width, bitmap.height, edge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't process photos.");
  context.fillStyle = "#ffffff"; // transparent PNGs get a white background
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, PHOTO_UPLOAD.quality));
  if (!blob) throw new Error("The photo couldn't be processed.");
  return { blob, width, height };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Sends one file to its signed upload URL, retrying network failures. */
export async function sendFile(target: UploadTarget, blob: Blob, contentType: string): Promise<void> {
  const supabase = createClient();
  let lastError: unknown;
  for (let attempt = 1; attempt <= UPLOAD_QUEUE.attempts; attempt++) {
    const { error } = await supabase.storage
      .from(target.bucket)
      .uploadToSignedUrl(target.path, target.token, blob, { contentType, cacheControl: target.role === "file" ? "0" : "31536000" });
    if (!error) return;
    lastError = error;
    // "already exists" means an earlier attempt got through.
    if (/exists|duplicate/i.test(error.message)) return;
    if (attempt < UPLOAD_QUEUE.attempts) await wait(retryDelay(attempt));
  }
  throw lastError instanceof Error ? lastError : new Error("upload failed");
}

/** Runs `worker` over items, `limit` at a time, reporting each finished item. */
export async function runQueue<T, R>(
  items: T[],
  worker: (item: T, index: number) => Promise<R>,
  onDone?: (index: number, result: R) => void,
  limit: number = UPLOAD_QUEUE.concurrency
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
      onDone?.(index, results[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return results;
}

/** Start → send files → finish, cancelling on failure. */
async function upload(
  api: UploadApi,
  input: StartUploadInput,
  files: Partial<Record<UploadTarget["role"], Blob>>,
  contentType: string
): Promise<UploadOutcome> {
  const started = await api.startUpload(input);
  if (!started.ok) return started.legacy ? { status: "legacy" } : { status: "error", message: started.message };
  if (started.existing) return { status: "duplicate" };
  try {
    await Promise.all(
      started.targets.map((t) => {
        const blob = files[t.role];
        if (!blob) throw new Error(`missing ${t.role} file`);
        return sendFile(t, blob, contentType);
      })
    );
  } catch (error) {
    console.error("upload failed", error);
    await api.cancelUpload(started.uploadId).catch(() => undefined);
    return { status: "error", message: "The file couldn't be uploaded. Check your connection and try again." };
  }
  const finished = await api.finishUpload(started.uploadId);
  if (!finished.ok) {
    await api.cancelUpload(started.uploadId).catch(() => undefined);
    return { status: "error", message: finished.message };
  }
  return { status: "added" };
}

export async function uploadListingPhoto(api: UploadApi, propertyId: string, file: File, photo?: PhotoFiles): Promise<UploadOutcome> {
  const made = photo ?? (await makePhotoFiles(file));
  return upload(
    api,
    {
      kind: "property_photo",
      entityId: propertyId,
      mime: made.mime,
      size: made.gallery.size,
      name: file.name.slice(0, 200) || "photo",
      sha256: await sha256Hex(file),
      width: made.width,
      height: made.height,
    },
    { gallery: made.gallery, card: made.card },
    made.mime
  );
}

export async function uploadVerificationDocument(
  api: UploadApi,
  organizationId: string,
  documentKind: "id_document" | "ownership_proof" | "cac_certificate",
  file: File
): Promise<UploadOutcome> {
  const mime = file.type as (typeof DOCUMENT_UPLOAD.types)[number];
  if (!(DOCUMENT_UPLOAD.types as readonly string[]).includes(mime)) return { status: "error", message: "Use a PDF, JPG, PNG or WebP file." };
  if (file.size > DOCUMENT_UPLOAD.maxBytes) return { status: "error", message: "That file is over 10 MB. Try a smaller photo or PDF." };
  return upload(
    api,
    {
      kind: "verification_document",
      entityId: organizationId,
      documentKind,
      mime,
      size: file.size,
      name: file.name.slice(0, 200) || "document",
      sha256: await sha256Hex(file),
    },
    { file },
    mime
  );
}
