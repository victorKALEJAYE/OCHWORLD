import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { districtPhoto, explorePhoto } from "@/shared/config/photos";

/**
 * The last homepage row from the owner's 15 Dec 2026 design: a landmarks photo
 * card that opens SnapMap, and the black "protect every naira" card (legal desk
 * and list a property). Claims stay true: no "verified KYC" or escrow promises.
 */
export function ClosingCards() {
  const photo = districtPhoto("asokoro") ?? explorePhoto;
  return (
    <section className="mx-auto mt-8 grid max-w-content gap-4 px-4 sm:mt-12 sm:px-6 lg:grid-cols-[1.6fr_1fr] lg:gap-5">
      <Link href="/areas" className="group relative isolate flex min-h-[200px] flex-col justify-end overflow-hidden rounded-3xl bg-black p-5 text-white shadow-card sm:min-h-[260px] sm:p-7">
        {photo && (
          <Image src={photo} alt="" fill sizes="(min-width: 1024px) 60vw, 100vw" className="-z-10 object-cover transition-transform duration-700 group-hover:scale-[1.03] motion-reduce:transition-none" />
        )}
        <span aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
        <span className="pill w-fit">Landmark features</span>
        <span className="mt-2 block font-display text-xl font-extrabold sm:text-3xl">Aso Rock, Millennium Park &amp; Jabi Lake</span>
        <span className="mt-1 flex items-center gap-1 text-sm text-white/80">
          Explore Abuja&apos;s landmarks and master-plan zones on SnapMap <ChevronRight className="size-4" aria-hidden="true" />
        </span>
      </Link>

      <div className="flex flex-col justify-between gap-5 rounded-3xl bg-black p-5 text-white shadow-card sm:p-7">
        <div>
          <span className="pill">OCHWORLD legal &amp; listings</span>
          <h2 className="mt-3 font-display text-xl font-extrabold sm:text-2xl">Protect Every Naira Before You Pay</h2>
          <p className="mt-2 text-sm text-white/75">
            AGIS title checks and Deed of Assignment drafting by property lawyers, or list your own Abuja property for buyers and tenants.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/legal-services" className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90">
            Legal Desk
          </Link>
          <Link href="/list-property" className="rounded-full border border-white/40 px-5 py-2.5 text-sm font-bold hover:bg-white/10">
            List Property
          </Link>
        </div>
      </div>
    </section>
  );
}
