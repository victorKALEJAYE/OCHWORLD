"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, Copy, ExternalLink, Heart, ImagePlus, Pencil, Trash2 } from "lucide-react";
import { FormAlert, type AlertState } from "@/frontend/components/auth/form-alert";
import { Badge } from "@/frontend/components/ui/badge";
import { Button } from "@/frontend/components/ui/button";
import { LISTING_STATUS_LABELS } from "@/shared/listings/status";
import { formatPrice } from "@/shared/format";
import { LISTING_PHOTO_RULES } from "@/shared/validation/listing";
import { bulkSetListingStatus, deleteListing, duplicateListing, setListingStatus } from "@/backend/listings/actions";
import type { ListingStatus, ManagedListing } from "@/backend/listings/queries";

const STATUS_BADGE: Record<ListingStatus, "success" | "neutral" | "outline"> = {
  published: "success",
  draft: "neutral",
  archived: "outline",
};

const updated = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" });

/** An organization's listings with quick actions. Works without JavaScript (plain forms). */
export function ManagedListingList({
  listings,
  organizationId,
  canDelete,
  backTo,
}: {
  listings: ManagedListing[];
  organizationId: string;
  canDelete: boolean;
  /** This page's address with its filter, so a status change comes back here. */
  backTo: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState<AlertState>(null);
  const allSelected = listings.length > 0 && selected.length === listings.length;

  useEffect(() => {
    setSelected((current) => current.filter((id) => listings.some((listing) => listing.id === id)));
  }, [listings]);

  async function applyStatus(status: ListingStatus) {
    setBusy(true);
    setAlert(null);
    const count = selected.length;
    try {
      const result = await bulkSetListingStatus(selected, status);
      if (!result.ok) setAlert({ type: "error", message: result.message });
      else {
        setSelected([]);
        setAlert({ type: "success", message: `${count} ${count === 1 ? "property" : "properties"} updated.` });
        router.refresh();
      }
    } catch {
      setAlert({ type: "error", message: "The selected properties couldn't be updated." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <ul className="divide-y rounded-lg border bg-background shadow-card">
      <li className="flex flex-wrap items-center gap-3 bg-muted/40 p-3 text-sm">
        <input
          type="checkbox"
          aria-label="Select all listings on this page"
          checked={allSelected}
          onChange={(event) => setSelected(event.target.checked ? listings.map((listing) => listing.id) : [])}
          className="size-4 accent-primary"
        />
        <span className="mr-auto">Select all {listings.length}</span>
        {selected.length > 0 && (
          <>
            <span className="font-semibold">{selected.length} selected</span>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void applyStatus("published")}>Publish</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void applyStatus("draft")}>Unpublish</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void applyStatus("archived")}>Archive</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setSelected([])}>Clear</Button>
          </>
        )}
      </li>
      {listings.map((l) => (
        <li key={l.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <input
              type="checkbox"
              aria-label={`Select ${l.title}`}
              checked={selected.includes(l.id)}
              onChange={(event) => setSelected((current) => event.target.checked ? [...current, l.id] : current.filter((id) => id !== l.id))}
              className="size-4 shrink-0 accent-primary"
            />
            <div className="relative aspect-[4/3] w-24 shrink-0 overflow-hidden rounded-md bg-muted">
              {l.imageUrl ? (
                <Image src={l.imageUrl} alt="" fill sizes="96px" className="object-cover" />
              ) : (
                <Building2 className="absolute inset-0 m-auto size-6 text-muted-foreground" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={STATUS_BADGE[l.status]}>{LISTING_STATUS_LABELS[l.status]}</Badge>
                {l.isFeatured && <Badge variant="brand">Featured</Badge>}
                {l.photoCount < LISTING_PHOTO_RULES.minPhotos && (
                  <span className="text-xs font-medium text-primary-ink">
                    {l.photoCount} of {LISTING_PHOTO_RULES.minPhotos} photos
                  </span>
                )}
              </div>
              <Link href={`/dashboard/listings/${l.id}/edit`} className="line-clamp-1 font-semibold hover:underline">
                {l.title}
              </Link>
              {l.viewCount !== undefined && l.enquiryCount !== undefined && (
                <p className="text-xs text-muted-foreground">
                  {l.viewCount.toLocaleString()} {l.viewCount === 1 ? "view" : "views"}
                  {l.enquiryCount > 0 && ` · ${l.enquiryCount.toLocaleString()} ${l.enquiryCount === 1 ? "enquiry" : "enquiries"}`}
                </p>
              )}
              {l.likeCount !== undefined && (
                <p className="flex items-center gap-1.5 text-xs font-medium">
                  <Heart className={l.likeCount > 0 ? "size-3.5 fill-primary text-primary" : "size-3.5 text-muted-foreground"} aria-hidden="true" />
                  {l.likeCount.toLocaleString()} {l.likeCount === 1 ? "like" : "likes"}
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                {formatPrice(l.price, l.rentPeriod)} · {l.district} · Updated {updated.format(new Date(l.updatedAt))}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <Button asChild variant="outline" size="sm">
              <Link href={`/dashboard/listings/${l.id}/edit`}>
                <Pencil /> Edit
              </Link>
            </Button>
            <form action={duplicateListing}>
              <input type="hidden" name="propertyId" value={l.id} />
              <input type="hidden" name="organizationId" value={organizationId} />
              <Button type="submit" variant="ghost" size="sm"><Copy /> Duplicate</Button>
            </form>
            {l.status === "published" ? (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/properties/${l.slug}`} target="_blank">
                    <ExternalLink /> View
                  </Link>
                </Button>
                <StatusButton id={l.id} status="draft" label="Unpublish" backTo={backTo} />
              </>
            ) : l.photoCount < LISTING_PHOTO_RULES.minPhotos ? (
              <Button asChild size="sm">
                <Link href={`/dashboard/listings/${l.id}/edit#photos-heading`}>
                  <ImagePlus /> Add photos
                </Link>
              </Button>
            ) : (
              <StatusButton id={l.id} status="published" label="Publish" primary backTo={backTo} />
            )}
            {l.status !== "archived" && <StatusButton id={l.id} status="archived" label="Archive" backTo={backTo} />}
            {canDelete && <DeleteListingButton id={l.id} organizationId={organizationId} title={l.title} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

function StatusButton({ id, status, label, primary, backTo }: { id: string; status: ListingStatus; label: string; primary?: boolean; backTo: string }) {
  return (
    <form action={setListingStatus}>
      <input type="hidden" name="propertyId" value={id} />
      <input type="hidden" name="status" value={status} />
      <input type="hidden" name="from" value={backTo} />
      <Button type="submit" size="sm" variant={primary ? "primary" : "ghost"}>
        {label}
      </Button>
    </form>
  );
}

/**
 * Two-step delete without a browser dialog: the first click opens a small
 * confirmation (native <details>), the second deletes.
 */
export function DeleteListingButton({ id, organizationId, title }: { id: string; organizationId: string; title: string }) {
  return (
    <details className="group relative">
      <summary className="inline-flex h-9 cursor-pointer list-none items-center gap-2 rounded-md px-3 text-sm font-semibold text-destructive hover:bg-destructive/10 [&::-webkit-details-marker]:hidden">
        <Trash2 className="size-4" aria-hidden="true" /> Delete
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-64 space-y-3 rounded-md border bg-background p-4 text-sm shadow-elevated">
        <p>
          Delete <strong className="font-semibold">{title}</strong> and its photos? This can&apos;t be undone.
        </p>
        <form action={deleteListing}>
          <input type="hidden" name="propertyId" value={id} />
          <input type="hidden" name="organizationId" value={organizationId} />
          <Button type="submit" variant="destructive" size="sm" className="w-full">
            Yes, delete it
          </Button>
        </form>
      </div>
    </details>
  );
}
