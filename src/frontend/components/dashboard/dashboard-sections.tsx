import Link from "next/link";
import { ExternalLink, Heart, MessageSquare, Plus } from "lucide-react";
import { EnquiryStatusSelect } from "@/frontend/components/dashboard/enquiry-status-select";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { PropertyGrid } from "@/frontend/components/property/property-grid";
import { Badge } from "@/frontend/components/ui/badge";
import { Button } from "@/frontend/components/ui/button";
import type { Membership } from "@/backend/auth/account";
import type { OrganizationStats } from "@/backend/dashboard/queries";
import type { EnquirySummary } from "@/backend/enquiries/queries";
import { LEGAL_STATUS_LABELS } from "@/shared/legal/constants";
import type { LegalRequestSummary } from "@/backend/legal/queries";
import { formatListedDate } from "@/shared/format";
import { ORGANIZATION_TYPE_LABELS } from "@/shared/properties/constants";
import { cn } from "@/shared/utils";
import type { PropertyCardData } from "@/shared/properties/types";

/**
 * Presentational dashboard sections. The page loads the data; these only
 * render it, so each panel can be previewed and tested on its own.
 */

const ROLE_LABELS: Record<Membership["role"], string> = { owner: "Owner", admin: "Admin", agent: "Agent" };
const STATUS_LABELS: Record<EnquirySummary["status"], string> = { new: "New", responded: "Responded", closed: "Closed" };

export function DashboardSection({
  id,
  title,
  action,
  children,
}: {
  id?: string;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 space-y-4 lg:scroll-mt-48">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function OrganizationPanel({
  membership,
  stats,
  enquiries,
  upcomingInspections,
}: {
  membership: Membership;
  stats: OrganizationStats;
  enquiries: EnquirySummary[];
  /** Confirmed inspections still to come; null when they can't be loaded. */
  upcomingInspections: number | null;
}) {
  const isLandlord = membership.type === "landlord";

  return (
    <div className="rounded-lg border bg-background shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b p-6">
        <div>
          <p className="eyebrow">{isLandlord ? "Landlord account" : ORGANIZATION_TYPE_LABELS[membership.type]}</p>
          <h2 className="mt-1 text-2xl font-bold">{isLandlord ? "Your properties" : membership.name}</h2>
          {isLandlord && <p className="mt-1 text-sm text-muted-foreground">{membership.name}</p>}
        </div>
        <Badge variant="outline">Your role: {ROLE_LABELS[membership.role]}</Badge>
      </div>

      <dl className="grid grid-cols-2 gap-px border-b bg-border sm:grid-cols-4 [&>*]:bg-background">
        <Stat label={isLandlord ? "Live properties" : "Published listings"} value={stats.published} />
        <Stat label={isLandlord ? "Property drafts" : "Drafts"} value={stats.drafts} />
        <Stat label="Upcoming inspections" value={upcomingInspections ?? "–"} highlight={Boolean(upcomingInspections)} />
        <Stat label="Likes" value={stats.likes?.toLocaleString() ?? "–"} highlight={Boolean(stats.likes)} />
      </dl>

      <div className="flex flex-wrap gap-2 border-b p-4 sm:px-6">
        <Button asChild size="sm">
          <Link href={`/dashboard/listings/new?org=${membership.id}`}>
            <Plus /> {isLandlord ? "Add a property" : "Add a listing"}
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link href={`/dashboard/listings?org=${membership.id}`}>{isLandlord ? "Manage properties" : "Manage listings"}</Link>
        </Button>
        {isLandlord && (
          <Button asChild size="sm" variant="ghost">
            <Link href={`/agents/${membership.slug}`} target="_blank" rel="noreferrer"><ExternalLink /> Preview profile</Link>
          </Button>
        )}
        {/* Owner, 18 Dec 2026: Team left the dashboard menu; property managers reach their agents here. */}
        {!isLandlord && (
          <Button asChild size="sm" variant="ghost">
            <Link href={`/dashboard/team?org=${membership.id}`}>Your agents</Link>
          </Button>
        )}
      </div>

      {/* People now book an inspection instead of sending an enquiry (owner, 19 Dec 2026); past enquiries still show. */}
      {enquiries.length > 0 && (
        <div className="space-y-3 p-6">
          <div className="flex items-center justify-between gap-4">
            <h3 className="text-base font-bold">
              Latest enquiries
              {stats.newEnquiries > 0 && <span className="ml-2 text-sm font-semibold text-primary-ink">{stats.newEnquiries} new</span>}
            </h3>
            <Link href={`/dashboard/enquiries?org=${membership.id}`} className="link text-sm">
              Open inbox
            </Link>
          </div>
          <EnquiryList enquiries={enquiries} showSender />
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, highlight = false }: { label: string; value: number | string; highlight?: boolean }) {
  return (
    <div className="p-4 sm:p-6">
      <dt className="text-xs text-muted-foreground sm:text-sm">{label}</dt>
      <dd className="mt-1 flex items-center gap-2 font-display text-2xl font-bold">
        {value}
        {highlight && <span className="size-2 rounded-full bg-primary" aria-hidden="true" />}
      </dd>
    </div>
  );
}

export function EnquiryList({
  enquiries,
  showSender = false,
  manage = false,
  clamp = true,
}: {
  enquiries: EnquirySummary[];
  showSender?: boolean;
  /** Show a status picker instead of a badge (organization inbox). */
  manage?: boolean;
  clamp?: boolean;
}) {
  return (
    <ul className="divide-y rounded-md border">
      {enquiries.map((e) => (
        <li key={e.id} className="space-y-1 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              {showSender ? e.name : (e.property?.title ?? "Listing no longer available")}
            </p>
            {manage ? (
              <EnquiryStatusSelect enquiryId={e.id} status={e.status} />
            ) : (
              <Badge variant={e.status === "new" ? "brand" : "neutral"}>{STATUS_LABELS[e.status]}</Badge>
            )}
          </div>
          {showSender && e.property && (
            <p className="text-xs text-muted-foreground">
              About{" "}
              <Link href={`/properties/${e.property.slug}`} className="link">
                {e.property.title}
              </Link>
            </p>
          )}
          <p className={cn("whitespace-pre-line text-sm text-muted-foreground", clamp && "line-clamp-2")}>{e.message}</p>
          <p className="text-xs text-muted-foreground">
            {formatListedDate(e.createdAt).replace("Listed", "Sent")}
            {showSender && (
              <>
                {" · "}
                <a href={`mailto:${e.email}`} className="link">
                  {e.email}
                </a>
                {e.phone && (
                  <>
                    {" · "}
                    <a href={`tel:${e.phone.replace(/\s/g, "")}`} className="link">
                      {e.phone}
                    </a>
                  </>
                )}
              </>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function SavedHomesPanel({ properties }: { properties: PropertyCardData[] }) {
  return (
    <DashboardSection
      id="favourites"
      title="Wishlist"
      action={
        <Link href="/properties" className="link text-sm">
          Browse properties
        </Link>
      }
    >
      {properties.length > 0 ? (
        <PropertyGrid properties={properties} favouriteIds={new Set(properties.map((p) => p.id))} />
      ) : (
        <EmptyState
          icon={Heart}
          title="Your wishlist is empty"
          description="Tap the heart on any property to keep it here."
          className="bg-background"
          action={
            <Button asChild variant="outline">
              <Link href="/properties">Start browsing</Link>
            </Button>
          }
        />
      )}
    </DashboardSection>
  );
}

export function SentEnquiriesPanel({ enquiries }: { enquiries: EnquirySummary[] }) {
  return (
    <DashboardSection id="enquiries" title="Enquiries you sent">
      {enquiries.length > 0 ? (
        <div className="bg-background">
          <EnquiryList enquiries={enquiries} />
        </div>
      ) : (
        <EmptyState
          icon={MessageSquare}
          title="No enquiries sent"
          description="Messages you send to agents from a listing page appear here."
          className="bg-background"
        />
      )}
    </DashboardSection>
  );
}

const legalDate = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" });

/** The user's own property legal requests, with their progress. Hidden until they've sent one. */
export function LegalRequestsPanel({ requests }: { requests: LegalRequestSummary[] }) {
  if (requests.length === 0) return null;
  return (
    <DashboardSection
      id="legal"
      title="Legal requests"
      action={
        <Link href="/legal-services#request" className="link text-sm">
          New request
        </Link>
      }
    >
      <ul className="divide-y rounded-md border bg-background">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold">{r.serviceTitle}</p>
              <p className="truncate text-xs text-muted-foreground">
                {r.property ? (
                  <Link href={`/properties/${r.property.slug}`} className="link">
                    {r.property.title}
                  </Link>
                ) : (
                  r.propertyDetails
                )}
                {" · "}Sent {legalDate.format(new Date(r.createdAt))}
              </p>
            </div>
            <Badge variant={r.status === "completed" ? "success" : r.status === "new" ? "brand" : "neutral"}>
              {LEGAL_STATUS_LABELS[r.status]}
            </Badge>
          </li>
        ))}
      </ul>
    </DashboardSection>
  );
}
