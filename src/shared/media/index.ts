/**
 * Upload rules shared by the browser (feedback, resizing) and the server
 * (validation). The database repeats the limits in begin_media_upload() and is
 * the one that decides (migration 20261216000020, ADR-0006).
 */
import { z } from "zod";

/** Listing photo files made in the browser: the gallery file and the card file (longest edge, px). */
export const PHOTO_SIZES = { gallery: 1600, card: 480 } as const;

export const PHOTO_UPLOAD = {
  /** What people may pick. */
  inputTypes: ["image/jpeg", "image/png", "image/webp"] as const,
  /** What is stored: WebP, or JPEG where the browser can't encode WebP (older Safari). */
  outputTypes: ["image/webp", "image/jpeg"] as const,
  maxBytes: 5 * 1024 * 1024,
  maxPhotos: 20,
  quality: 0.82,
} as const;

export const DOCUMENT_UPLOAD = {
  types: ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const,
  maxBytes: 10 * 1024 * 1024,
} as const;

/** Uploads run a few at a time, and each file is tried a few times. */
export const UPLOAD_QUEUE = { concurrency: 3, attempts: 3, baseDelayMs: 600 } as const;

/** Wait before retry number `attempt` (1, 2…): 600 ms, 1.2 s, 2.4 s… */
export function retryDelay(attempt: number, base: number = UPLOAD_QUEUE.baseDelayMs): number {
  return base * 2 ** Math.max(0, attempt - 1);
}

/** Scales (width, height) down so the longest edge is at most `edge`. Never scales up. */
export function fitWithin(width: number, height: number, edge: number): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The card-sized file for a listing photo. Photos uploaded since migration 20
 * are stored as <id>-1600 with a <id>-480 twin; older photos have one file.
 */
export function cardUrlFor(url: string): string {
  return url.replace(/-1600\.(webp|jpg)$/, "-480.$1");
}

/** Every stored file of a listing photo, from its storage path (one or two files). */
export function photoFilePaths(storagePath: string): string[] {
  const card = cardUrlFor(storagePath);
  return card === storagePath ? [storagePath] : [storagePath, card];
}

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const dimension = z.number().int().min(1).max(10000);

export const startUploadSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("property_photo"),
    entityId: z.string().uuid(),
    mime: z.enum(PHOTO_UPLOAD.outputTypes),
    size: z.number().int().min(1).max(PHOTO_UPLOAD.maxBytes),
    name: z.string().trim().min(1).max(200),
    sha256: sha256.optional(),
    width: dimension.optional(),
    height: dimension.optional(),
  }),
  z.object({
    kind: z.literal("verification_document"),
    entityId: z.string().uuid(),
    documentKind: z.enum(["id_document", "ownership_proof", "cac_certificate"]),
    mime: z.enum(DOCUMENT_UPLOAD.types),
    size: z.number().int().min(1).max(DOCUMENT_UPLOAD.maxBytes),
    name: z.string().trim().min(1).max(200),
    sha256: sha256.optional(),
  }),
]);
export type StartUploadInput = z.infer<typeof startUploadSchema>;

/** One file the browser should send, with its signed upload token. */
export type UploadTarget = { role: "gallery" | "card" | "file"; bucket: string; path: string; token: string };

export type StartUploadResult =
  | { ok: true; existing: true }
  | { ok: true; existing: false; uploadId: string; targets: UploadTarget[] }
  /** legacy: the database predates migration 20; the browser falls back to the old direct upload. */
  | { ok: false; message: string; legacy?: true };

export type MediaResult = { ok: true } | { ok: false; message: string };
