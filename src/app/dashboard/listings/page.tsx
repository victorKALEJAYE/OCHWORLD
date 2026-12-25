import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Plus } from "lucide-react";
import { FormAlert } from "@/frontend/components/auth/form-alert";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { ManagedListingList } from "@/frontend/components/listings/managed-listing-list";
import { Button } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { activeMembership, canDeleteListings } from "@/backend/auth/permissions";
import { getManagedListings, type ListingStatus, type ManagedListing } from "@/backend/listings/queries";
import { LISTING_STATUS_LABELS, STATUS_RESULTS } from "@/shared/listings/status";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Your listings" };

type Props = { searchParams: Promise<{ org?: string; status?: string; deleted?: string; error?: string; result?: string }> };

const FILTERS: (ListingStatus | undefined)[] = [undefined, "published", "draft", "archived"];

export default async function ListingsPage({ searchParams }: Props) {
  const params = await searchParams;
  const account = await requireOnboardedAccount("/dashboard/listings");
  const membership = activeMembership(account, params.org);
  const isLandlord = membership.type === "landlord";
  const status = FILTERS.find((f) => f && f === params.status);

  let listings: ManagedListing[] | null = null;
  try {
    listings = await getManagedListings(membership.id, status);
  } catch (error) {
    console.error(error);
  }

  const href = (s?: ListingStatus) => `/dashboard/listings?org=${membership.id}${s ? `&status=${s}` : ""}`;

  return (
    <>
      <DashboardPageHeader
        eyebrow={membership.name}
        title={isLandlord ? "Your properties" : "Listings"}
        description={
          isLandlord
            ? "Manage your sale and rental properties. Drafts stay private until you publish them."
            : "Drafts are only visible to your team. Publish a listing to put it on the marketplace."
        }
        memberships={account.memberships}
        activeId={membership.id}
        basePath="/dashboard/listings"
        action={
          <Button asChild>
            <Link href={`/dashboard/listings/new?org=${membership.id}`}>
              <Plus /> {isLandlord ? "Add a property" : "Add a listing"}
            </Link>
          </Button>
        }
      />

      {params.deleted && <FormAlert state={{ type: "success", message: "Listing deleted." }} />}
      {params.error === "delete" && (
        <FormAlert state={{ type: "error", message: "That listing couldn't be deleted. Only owners and admins can delete listings." }} />
      )}
      {params.error === "in-use" && (
        <FormAlert
          state={{
            type: "error",
            message: "That listing can't be deleted because it has an inspection coming up, or payments on record. Archive it instead: it disappears from the marketplace and the records stay safe.",
          }}
        />
      )}
      {params.result && STATUS_RESULTS[params.result] && <FormAlert state={STATUS_RESULTS[params.result]} />}
      {params.error === "duplicate" && (
        <FormAlert state={{ type: "error", message: "That property couldn't be duplicated. Check that it still belongs to this organization and try again." }} />
      )}

      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f ?? "all"}
            href={href(f)}
            aria-current={f === status ? "page" : undefined}
            className={cn(
              "rounded-full border bg-background px-3 py-1 text-sm font-medium transition-colors hover:border-foreground",
              f === status && "border-foreground bg-foreground text-background"
            )}
          >
            {f ? LISTING_STATUS_LABELS[f] : "All"}
          </Link>
        ))}
      </nav>

      {!listings ? (
        <ErrorState className="bg-background" />
      ) : listings.length === 0 ? (
        <EmptyState
          icon={Building2}
          className="bg-background"
          title={status ? `No ${LISTING_STATUS_LABELS[status].toLowerCase()} listings` : "No listings yet"}
          description={isLandlord ? "Add your property details, upload photos, then publish it for people across Abuja." : "Add your first property: details first, then photos, then publish."}
          action={
            <Button asChild>
              <Link href={`/dashboard/listings/new?org=${membership.id}`}>
                <Plus /> {isLandlord ? "Add a property" : "Add a listing"}
              </Link>
            </Button>
          }
        />
      ) : (
        <ManagedListingList listings={listings} organizationId={membership.id} canDelete={canDeleteListings(membership)} backTo={href(status)} />
      )}
    </>
  );
}
