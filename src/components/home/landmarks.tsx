import Image from "next/image";
import Link from "next/link";
import { districtPhoto } from "@/config/photos";
import { ATTRACTIONS } from "@/content/explore/attractions";
import { pluralize } from "@/shared/format";
import { propertiesHref } from "@/shared/properties/filters";
import type { DistrictSummary } from "@/shared/properties/types";
import { HomeSection } from "@/components/home/section-frame";

// Landmark features (tablet and up)

const LANDMARK_NAMES = ["National Mosque", "Aso Rock", "Jabi Lake", "Millennium Park"];

export function Landmarks({ districts }: { districts: DistrictSummary[] }) {
  const counts = new Map(districts.map((d) => [d.slug, d]));
  const landmarks = LANDMARK_NAMES.map((n) => ATTRACTIONS.find((a) => a.name === n)).filter(
    (a): a is (typeof ATTRACTIONS)[number] & { districtSlug: string } => Boolean(a?.districtSlug)
  );
  return (
    <HomeSection title="Landmark Features" href="/areas/attractions" linkLabel="All attractions" className="hidden md:block">
      <ul className="grid grid-cols-4 gap-5">
        {landmarks.map((a) => {
          const photo = districtPhoto(a.districtSlug);
          const district = counts.get(a.districtSlug);
          return (
            <li key={a.name}>
              <Link href={propertiesHref({ district: a.districtSlug })} className="panel group block overflow-hidden">
                <span className="relative block aspect-[16/10] bg-muted">
                  {photo && <Image src={photo} alt="" fill sizes="25vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.04]" />}
                </span>
                <span className="block p-3">
                  <span className="block text-sm font-bold">Near {a.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {district ? `${district.name} · ${pluralize(district.listingCount, "home")}` : a.area}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </HomeSection>
  );
}
