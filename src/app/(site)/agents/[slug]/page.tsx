import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, Building2, Phone } from "lucide-react";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { PropertyGrid } from "@/frontend/components/property/property-grid";
import { Badge } from "@/frontend/components/ui/badge";
import { Button } from "@/frontend/components/ui/button";
import { getFavouriteIds, getOrganizationProfile, getOrganizationProperties } from "@/backend/properties/queries";
import { ORGANIZATION_TYPE_LABELS } from "@/shared/properties/constants";
import type { OrganizationProfile, PropertyCardData } from "@/shared/properties/types";

type Props = { params: Promise<{ slug: string }> };

function safeWebsite(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const profile = await getOrganizationProfile(slug).catch(() => null);
  if (!profile) return { title: "Profile not found" };
  return {
    title: `${profile.name} | ${ORGANIZATION_TYPE_LABELS[profile.type]}`,
    description: profile.about ?? `Browse properties listed by ${profile.name} on OCHWORLD.`,
  };
}

/** Public organization profile for landlords, agencies and developers. */
export default async function OrganizationProfilePage({ params }: Props) {
  const { slug } = await params;
  let profile: OrganizationProfile | null = null;
  try {
    profile = await getOrganizationProfile(slug);
  } catch (error) {
    console.error(error);
    return <main className="mx-auto max-w-content px-4 py-10 sm:px-6"><ErrorState /></main>;
  }
  if (!profile) notFound();

  let properties: PropertyCardData[] | null = null;
  try {
    properties = await getOrganizationProperties(profile.id);
  } catch (error) {
    console.error(error);
  }
  const favouriteIds = properties ? await getFavouriteIds(properties.map((property) => property.id)) : new Set<string>();
  const website = safeWebsite(profile.website);
  const initials = profile.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <main className="mx-auto max-w-content space-y-10 px-4 py-8 sm:px-6 sm:py-12">
      <header className="rounded-lg border bg-background p-6 shadow-card sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-foreground font-display text-lg font-bold text-background">
              {initials || <Building2 />}
            </span>
            <div className="min-w-0">
              <p className="eyebrow">Property provider</p>
              <h1 className="mt-1 break-words text-3xl font-bold sm:text-4xl">{profile.name}</h1>
              <Badge variant="outline" className="mt-3">{ORGANIZATION_TYPE_LABELS[profile.type]}</Badge>
              {profile.about && <p className="mt-4 max-w-2xl whitespace-pre-line leading-relaxed text-muted-foreground">{profile.about}</p>}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {profile.phone && (
              <Button asChild variant="outline">
                <a href={`tel:${profile.phone.replace(/\s/g, "")}`}><Phone /> Call</a>
              </Button>
            )}
            {website && (
              <Button asChild variant="outline">
                <a href={website} target="_blank" rel="noreferrer"><ArrowUpRight /> Website</a>
              </Button>
            )}
          </div>
        </div>
      </header>

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Abuja property</p>
            <h2 className="mt-1 text-2xl font-bold">Available properties</h2>
          </div>
          {properties && <p className="text-sm text-muted-foreground">Showing {properties.length} {properties.length === 1 ? "property" : "properties"}</p>}
        </div>

        {properties === null ? (
          <ErrorState className="bg-background" />
        ) : properties.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No properties available right now"
            description="Check back later or browse all properties across Abuja."
            className="bg-background"
            action={<Button asChild variant="outline"><Link href="/properties">Browse properties</Link></Button>}
          />
        ) : (
          <PropertyGrid properties={properties} favouriteIds={favouriteIds} />
        )}
      </section>
    </main>
  );
}
