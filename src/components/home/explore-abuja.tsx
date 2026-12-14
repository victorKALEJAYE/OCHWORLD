import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { explorePhoto } from "@/config/photos";
import { pluralize } from "@/shared/format";
import type { DistrictSummary } from "@/shared/properties/types";

// Explore Abuja: photo card + four busy districts (tablet and up)

export function ExploreAbuja({ districts }: { districts: DistrictSummary[] }) {
  const popular = [...districts]
    .filter((d) => d.listingCount > 0)
    .sort((a, b) => b.listingCount - a.listingCount)
    .slice(0, 4);
  return (
    <section className="mx-auto mt-12 hidden max-w-content px-4 sm:px-6 md:block">
      <div className="panel grid overflow-hidden md:grid-cols-[1.1fr_1fr]">
        <Link href="/areas" className="group relative isolate flex min-h-[260px] flex-col justify-end p-6 text-white">
          {explorePhoto && (
            <Image src={explorePhoto} alt="" fill sizes="50vw" className="-z-10 object-cover transition-transform duration-700 group-hover:scale-[1.03]" />
          )}
          <span aria-hidden="true" className="absolute inset-0 -z-10 bg-black/55" />
          <span className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-brand-gold">Popular areas</span>
          <span className="font-display text-2xl font-extrabold">Explore Abuja</span>
          <span className="text-sm text-white/80">Districts, the master plan and team location ratings</span>
        </Link>
        <ul className="grid grid-cols-2 gap-3 p-4">
          {popular.map((d) => (
            <li key={d.slug}>
              <Link
                href={`/areas/${d.slug}`}
                className="flex h-full items-center justify-between gap-2 rounded-xl border p-4 transition-colors hover:border-primary"
              >
                <span>
                  <span className="block font-bold">{d.name}</span>
                  <span className="text-xs text-muted-foreground">{pluralize(d.listingCount, "listing")}</span>
                </span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
