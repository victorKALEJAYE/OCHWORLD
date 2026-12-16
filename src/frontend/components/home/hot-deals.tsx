import Link from "next/link";
import { ChevronRight, Flame } from "lucide-react";
import { PropertyGrid } from "@/frontend/components/property/property-grid";
import { AutoSlider } from "@/frontend/components/ui/auto-slider";
import type { PropertyCardData } from "@/shared/properties/types";

// Hot deals: red strip

export function HotDeals({ deals, favouriteIds }: { deals: PropertyCardData[]; favouriteIds?: ReadonlySet<string> }) {
  if (deals.length === 0) return null;
  return (
    <section className="mx-auto mt-8 max-w-content px-4 sm:mt-12 sm:px-6">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-destructive px-4 py-3 text-destructive-foreground shadow-card sm:px-5">
        <h2 className="flex items-center gap-2 text-base font-bold sm:text-lg">
          <Flame className="hidden size-5 sm:block" aria-hidden="true" />
          Hot Deals <span className="hidden sm:inline">· Limited-Time Offers</span>
        </h2>
        <Link href="/properties" className="inline-flex items-center gap-0.5 text-xs font-semibold hover:underline sm:text-sm">
          <span className="sm:hidden">Limited offers</span>
          <span className="hidden sm:inline">View all offers</span>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <div className="mt-3 sm:mt-4">
        {/* The one moving row on the page (owner, 11 Dec): steps card by card, pauses on hover/touch. */}
        <AutoSlider label="Hot deals" interval={3000}>
          <PropertyGrid properties={deals} favouriteIds={favouriteIds} layout="slider" compact />
        </AutoSlider>
      </div>
    </section>
  );
}
