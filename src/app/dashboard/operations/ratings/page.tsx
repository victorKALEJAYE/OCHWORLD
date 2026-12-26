import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { RatingsEditor } from "@/frontend/components/explore/ratings-editor";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { getDistrict, getDistrictRatings } from "@/backend/explore/queries";
import { getDistricts } from "@/backend/properties/queries";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "District ratings" };

type Props = { searchParams: Promise<{ district?: string }> };

/** The team scores districts here (moved from the public district pages, 26 Dec 2026). RLS allows platform admins only. */
export default async function DistrictRatingsPage({ searchParams }: Props) {
  const { district: slug } = await searchParams;
  const account = await requireOnboardedAccount("/dashboard/operations/ratings");
  if (!account.isPlatformAdmin) notFound();

  const districts = await getDistricts().catch((error) => {
    console.error(error);
    return null;
  });
  const listed = districts?.find((d) => d.slug === slug);
  const district = listed
    ? await getDistrict(listed.slug).catch((error) => {
        console.error(error);
        return null;
      })
    : null;
  const ratings = district ? await getDistrictRatings(district.id) : {};

  return (
    <>
      <DashboardPageHeader
        eyebrow="Operations"
        title="District ratings"
        description="Score each district from 1 to 5. Scores and notes are public: they show on the map, the homepage and listings."
      />
      {!districts || (listed && !district) ? (
        <ErrorState className="bg-background" />
      ) : (
        <div className="space-y-6">
          <nav aria-label="Choose a district" className="flex flex-wrap gap-2">
            {districts.map((d) => (
              <Link
                key={d.slug}
                href={`/dashboard/operations/ratings?district=${d.slug}`}
                aria-current={d.slug === district?.slug ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-sm font-semibold hover:border-primary",
                  d.slug === district?.slug && "border-black bg-black text-brand-gold"
                )}
              >
                {d.name}
              </Link>
            ))}
          </nav>
          {district ? (
            <RatingsEditor key={district.slug} districtId={district.id} name={district.name} ratings={ratings} />
          ) : (
            <p className="text-sm text-muted-foreground">Choose a district to see or change its scores.</p>
          )}
        </div>
      )}
    </>
  );
}
