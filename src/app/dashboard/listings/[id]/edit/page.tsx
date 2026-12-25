import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { FormAlert } from "@/frontend/components/auth/form-alert";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { ListingForm } from "@/frontend/components/listings/listing-form";
import { DeleteListingButton } from "@/frontend/components/listings/managed-listing-list";
import { PhotoManager } from "@/frontend/components/listings/photo-manager";
import { Badge } from "@/frontend/components/ui/badge";
import { Button } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { geocodingConfigured } from "@/backend/integrations/geocoding";
import { setListingAgent, setListingStatus } from "@/backend/listings/actions";
import { canDeleteListings, canManageTeam } from "@/backend/auth/permissions";
import { canWorkOnListing, getDistrictOptions, getEditableListing, getListingAgents, type ListingAgent } from "@/backend/listings/queries";
import { getAgentRestriction } from "@/backend/team/queries";
import { LISTING_STATUS_LABELS, STATUS_RESULTS } from "@/shared/listings/status";
import { LISTING_PHOTO_RULES } from "@/shared/validation/listing";

export const metadata: Metadata = { title: "Edit listing" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; duplicated?: string; agents?: string; result?: string; pin?: string }>;
};

export default async function EditListingPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { created, duplicated, agents: agentsResult, result, pin } = await searchParams;
  const account = await requireOnboardedAccount(`/dashboard/listings/${id}/edit`);
  const [listing, districts] = await Promise.all([getEditableListing(id), getDistrictOptions()]);

  // Published listings are publicly readable, so also check the user is on this listing's team.
  const membership = listing && account.memberships.find((m) => m.id === listing.organizationId);
  if (!listing || (!membership && !account.isPlatformAdmin)) notFound();
  // Agents limited to their own listings can still open a published one's public page, but not edit it (migration 26).
  if (membership?.role === "agent" && !(await canWorkOnListing(listing.organizationId, listing.id))) notFound();

  const managesAgents = membership ? canManageTeam(membership) : account.isPlatformAdmin;
  let agents: ListingAgent[] | null = null;
  let restricted = false;
  if (managesAgents) {
    try {
      [agents, restricted] = await Promise.all([getListingAgents(listing.organizationId, listing.id), getAgentRestriction(listing.organizationId)]);
    } catch (error) {
      console.error(error);
    }
  }

  const isPublished = listing.status === "published";

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <Link href={`/dashboard/listings?org=${listing.organizationId}`} className="link inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="size-4" aria-hidden="true" /> All listings
      </Link>

      <DashboardPageHeader
        eyebrow={membership?.name ?? "Platform admin"}
        title={listing.title}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isPublished ? "success" : "neutral"} className="px-2.5 py-1 text-sm">
              {LISTING_STATUS_LABELS[listing.status]}
            </Badge>
            {isPublished && (
              <Button asChild variant="ghost" size="sm">
                <Link href={`/properties/${listing.slug}`} target="_blank">
                  <ExternalLink /> View live
                </Link>
              </Button>
            )}
          </div>
        }
      />

      {/* The welcome note is only true until it is published. */}
      {created && listing.status === "draft" && !result && (
        <FormAlert
          state={{
            type: "success",
            message: duplicated
              ? "Draft duplicated. Add at least 5 photos below, then publish when you're ready."
              : "Draft saved. Add at least 5 photos below, then publish when you're ready.",
          }}
        />
      )}

      {result && STATUS_RESULTS[result] && <FormAlert state={STATUS_RESULTS[result]} />}
      {pin === "error" && !listing.pin && (
        <FormAlert state={{ type: "error", message: "The map pin couldn't be saved. Place it again below and save." }} />
      )}
      {isPublished && listing.photos.length < LISTING_PHOTO_RULES.minPhotos && (
        <FormAlert
          state={{
            type: "error",
            message: `This listing is live with fewer than ${LISTING_PHOTO_RULES.minPhotos} photos. Add more before you unpublish it: it can't be published again until it has ${LISTING_PHOTO_RULES.minPhotos}.`,
          }}
        />
      )}

      <PhotoManager organizationId={listing.organizationId} propertyId={listing.id} photos={listing.photos} />

      <ListingForm organizationId={listing.organizationId} districts={districts} listing={listing} canSuggestPin={geocodingConfigured()} />

      {managesAgents && (
        <section className="space-y-3 rounded-lg border bg-background p-4 shadow-card sm:p-6" aria-labelledby="listing-agents">
          <div className="space-y-1">
            <h2 id="listing-agents" className="text-base font-bold">
              Agents on this listing
            </h2>
            <p className="text-sm text-muted-foreground">
              {restricted
                ? "Only the agents ticked here (and whoever added the listing) can edit it and read its enquiries."
                : "Every agent can work on this listing at the moment. Assignments take effect when you limit agents to their listings on the Team page."}
            </p>
          </div>
          {agentsResult === "error" && <FormAlert state={{ type: "error", message: "That change couldn't be saved. Please try again." }} />}
          {!agents ? (
            <p className="text-sm text-muted-foreground">The team list couldn't be loaded. Please refresh the page.</p>
          ) : agents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              There are no agents in this organization yet.{" "}
              <Link href={`/dashboard/team?org=${listing.organizationId}`} className="link">
                Invite one
              </Link>
              .
            </p>
          ) : (
            <ul className="divide-y rounded-md border">
              {agents.map((a) => (
                <li key={a.userId} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-sm">
                    {a.name}
                    {a.assigned && <span className="text-muted-foreground"> · assigned</span>}
                  </span>
                  <form action={setListingAgent}>
                    <input type="hidden" name="propertyId" value={listing.id} />
                    <input type="hidden" name="userId" value={a.userId} />
                    <input type="hidden" name="assign" value={a.assigned ? "0" : "1"} />
                    <Button type="submit" size="sm" variant={a.assigned ? "ghost" : "outline"}>
                      {a.assigned ? "Remove" : "Assign"}
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-dashed p-4 sm:p-6">
        <div>
          <h2 className="text-base font-bold">{isPublished ? "Take it off the marketplace" : "Status"}</h2>
          <p className="text-sm text-muted-foreground">
            {isPublished
              ? "Unpublishing hides it from search straight away. You can publish it again any time."
              : listing.status === "archived"
                ? "This listing is archived. Restore it to drafts to work on it, or publish it again above."
                : "Archive listings that are sold or let, to keep your list tidy."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <form action={setListingStatus}>
            <input type="hidden" name="propertyId" value={listing.id} />
            <input type="hidden" name="status" value={listing.status === "draft" ? "archived" : "draft"} />
            <input type="hidden" name="from" value={`/dashboard/listings/${listing.id}/edit`} />
            <Button type="submit" variant="outline" size="sm">
              {isPublished ? "Unpublish" : listing.status === "draft" ? "Archive" : "Restore to drafts"}
            </Button>
          </form>
          {(membership ? canDeleteListings(membership) : account.isPlatformAdmin) && (
            <DeleteListingButton id={listing.id} organizationId={listing.organizationId} title={listing.title} />
          )}
        </div>
      </section>
    </div>
  );
}
