"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, Star, Trash2 } from "lucide-react";
import { FormAlert, type AlertState } from "@/components/auth/form-alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { addListingPhoto, removeListingPhoto, savePhotoOrder, setCoverPhoto } from "@/server/listings/actions";
import type { ListingPhoto } from "@/server/listings/queries";
import { createClient } from "@/client/supabase";
import { makePhotoFiles, runQueue, uploadListingPhoto, type PhotoFiles, type UploadApi } from "@/client/media";
import { cancelUpload, finishUpload, startUpload } from "@/server/media/actions";
import { LISTING_PHOTO_RULES } from "@/shared/validation/listing";
import { cardUrlFor } from "@/shared/media";

const UPLOAD_API: UploadApi = { startUpload, finishUpload, cancelUpload };

type PhotoManagerProps = {
  organizationId: string;
  propertyId: string;
  photos: ListingPhoto[];
};

/**
 * Photos are resized in the browser (1600 px gallery and 480 px card files)
 * and sent straight to Supabase Storage with signed upload URLs, never through
 * our server. The database decides who may upload, where, and how many
 * (server/media, migration 20).
 */
export function PhotoManager({ organizationId, propertyId, photos }: PhotoManagerProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [alert, setAlert] = useState<AlertState>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [orderedPhotos, setOrderedPhotos] = useState(photos);
  const draggedPhoto = useRef<string | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => setOrderedPhotos(photos), [photos]);

  const remaining = LISTING_PHOTO_RULES.maxPhotos - photos.length;

  async function upload(files: File[]) {
    setAlert(null);
    const batch = files.slice(0, Math.max(remaining, 0));
    if (batch.length === 0) {
      setAlert({ type: "error", message: `A listing can have up to ${LISTING_PHOTO_RULES.maxPhotos} photos.` });
      return;
    }

    const failures: string[] = [];
    let duplicates = 0;
    let done = 0;
    setProgress({ done: 0, total: batch.length });

    // Three at a time; each photo is resized in the browser, then sent straight to Storage.
    await runQueue(batch, async (file) => {
      try {
        const photo = await makePhotoFiles(file);
        const outcome = await uploadListingPhoto(UPLOAD_API, propertyId, file, photo);
        if (outcome.status === "duplicate") duplicates++;
        else if (outcome.status === "legacy") await legacyUpload(photo);
        else if (outcome.status === "error") throw new Error(outcome.message);
      } catch (error) {
        console.error(error);
        failures.push(file.name);
      } finally {
        setProgress({ done: ++done, total: batch.length });
      }
    });

    setProgress(null);
    if (inputRef.current) inputRef.current.value = "";
    if (failures.length) {
      setAlert({
        type: "error",
        message: `${failures.length} photo${failures.length > 1 ? "s" : ""} couldn't be uploaded (${failures.join(", ")}). Use JPG, PNG or WebP files and try again.`,
      });
    } else if (files.length > batch.length) {
      setAlert({ type: "error", message: `Only the first ${batch.length} were added: the limit is ${LISTING_PHOTO_RULES.maxPhotos} photos.` });
    } else if (duplicates) {
      setAlert({ type: "success", message: `${duplicates} photo${duplicates > 1 ? "s were" : " was"} already on this listing, so ${duplicates > 1 ? "they weren't" : "it wasn't"} added again.` });
    }
    startTransition(() => router.refresh());
  }

  /** Databases without migration 20: the old direct upload of one file. */
  async function legacyUpload(photo: PhotoFiles) {
    const supabase = createClient();
    const path = `${organizationId}/${propertyId}/${crypto.randomUUID()}.${photo.mime === "image/webp" ? "webp" : "jpg"}`;
    const { error } = await supabase.storage
      .from("property-images")
      .upload(path, photo.gallery, { contentType: photo.mime, cacheControl: "31536000", upsert: false });
    if (error) throw new Error(error.message);
    const result = await addListingPhoto(propertyId, path);
    if (!result.ok) {
      await supabase.storage.from("property-images").remove([path]);
      throw new Error(result.message);
    }
  }

  async function run(id: string, action: () => Promise<{ ok: boolean; message?: string }>) {
    setBusyId(id);
    setAlert(null);
    try {
      const result = await action();
      if (!result.ok) setAlert({ type: "error", message: result.message ?? "Something went wrong." });
    } catch {
      setAlert({ type: "error", message: "The photo change couldn't be saved. Please try again." });
    } finally {
      startTransition(() => router.refresh());
      setBusyId(null);
    }
  }

  function reorder(fromId: string, toId: string) {
    const from = orderedPhotos.findIndex((photo) => photo.id === fromId);
    const to = orderedPhotos.findIndex((photo) => photo.id === toId);
    if (from < 0 || to < 0 || from === to || busyId !== null) return;
    const next = [...orderedPhotos];
    const [moving] = next.splice(from, 1);
    next.splice(to, 0, moving);
    setOrderedPhotos(next);
    void run("reorder", () => savePhotoOrder(propertyId, next.map((photo) => photo.id)));
  }

  function movePhoto(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= orderedPhotos.length) return;
    reorder(orderedPhotos[index].id, orderedPhotos[target].id);
  }

  return (
    <section className="space-y-4 rounded-lg border bg-background p-4 shadow-card sm:p-6" aria-labelledby="photos-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="photos-heading" className="text-base font-bold">
            Photos
          </h2>
          <p className="text-sm text-muted-foreground">
            Drag photos to reorder them; the first photo is the cover. Up to {LISTING_PHOTO_RULES.maxPhotos}; photos are resized on your device before upload, and location data is removed.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => inputRef.current?.click()} disabled={!!progress || remaining <= 0}>
          {progress ? <Loader2 className="animate-spin" /> : <ImagePlus />}
          {progress ? `Uploading ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : "Add photos"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => e.target.files && upload(Array.from(e.target.files))}
        />
      </div>

      <FormAlert state={alert} />

      {photos.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex w-full flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
        >
          <ImagePlus className="size-6" aria-hidden="true" />
          <span className="font-semibold text-foreground">Add photos</span>
          Listings with good photos get far more enquiries.
        </button>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {orderedPhotos.map((photo, index) => (
            <li
              key={photo.id}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                if (draggedPhoto.current) reorder(draggedPhoto.current, photo.id);
                draggedPhoto.current = null;
              }}
              className="group relative overflow-hidden rounded-md border bg-muted"
            >
              <div
                className="relative aspect-[4/3] cursor-grab active:cursor-grabbing"
                draggable={busyId === null}
                onDragStart={(event) => {
                  draggedPhoto.current = photo.id;
                  event.dataTransfer.setData("text/plain", photo.id);
                  event.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => { draggedPhoto.current = null; }}
                title="Drag to change photo order"
              >
                <Image src={cardUrlFor(photo.url)} alt={`Photo ${index + 1}`} fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover" />
              </div>
              {index === 0 && (
                <Badge variant="brand" className="absolute left-2 top-2">
                  Cover
                </Badge>
              )}
              <div className="flex items-center justify-between gap-1 border-t bg-background p-1.5">
                <div className="flex items-center gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Move photo ${index + 1} earlier`}
                    disabled={busyId !== null || index === 0}
                    onClick={() => movePhoto(index, -1)}
                  >
                    <ChevronLeft />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Move photo ${index + 1} later`}
                    disabled={busyId !== null || index === orderedPhotos.length - 1}
                    onClick={() => movePhoto(index, 1)}
                  >
                    <ChevronRight />
                  </Button>
                  {index === 0 ? <span className="px-1 text-xs text-muted-foreground">Cover</span> : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Make photo ${index + 1} the cover`}
                      title="Make cover"
                      disabled={busyId !== null}
                      onClick={() => run(photo.id, () => setCoverPhoto(propertyId, photo.id))}
                    >
                      <Star />
                    </Button>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete photo ${index + 1}`}
                  disabled={busyId !== null}
                  onClick={() => run(photo.id, () => removeListingPhoto(photo.id))}
                >
                  {busyId === photo.id ? <Loader2 className="animate-spin" /> : <Trash2 />}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
