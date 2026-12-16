import Link from "next/link";
import { FileCheck2, Home, KeyRound, Megaphone } from "lucide-react";
import { propertiesHref } from "@/shared/properties/filters";
import { cn } from "@/shared/utils";

// Offer banners: "Find Your Dream Home" stays still; the smaller cards
// scroll past in a loop under it (owner, 16 Dec 2026), pausing under the
// pointer and standing still for people who turn motion off.

type Offer = {
  href: string;
  icon: typeof Home;
  kicker: string;
  title: string;
  text: string;
  style: string;
  kickerStyle: string;
  iconStyle: string;
};

export function OfferBanners() {
  const ads: Offer[] = [
    {
      href: "/properties?listing=sale&category=residential",
      icon: Home,
      kicker: "Zero stress",
      title: "Find Your Dream Home",
      text: "Houses and flats across Abuja, with clear naira prices",
      style: "bg-black text-white",
      kickerStyle: "text-brand-gold",
      iconStyle: "bg-white/10 text-brand-gold",
    },
    {
      href: "/list-property",
      icon: Megaphone,
      kicker: "Developer spotlight",
      title: "Ads for Real Estate Developers",
      text: "Put your new estate in front of Abuja buyers",
      style: "bg-card text-foreground border",
      kickerStyle: "text-muted-foreground",
      iconStyle: "bg-black text-brand-gold",
    },
    {
      href: propertiesHref({ owner: "landlord", listing: "rent" }),
      icon: KeyRound,
      kicker: "No agency fee",
      title: "Rent Straight from Landlords",
      text: "Homes listed by their owners",
      style: "bg-primary/25 text-foreground border border-primary/50",
      kickerStyle: "text-primary-ink",
      iconStyle: "bg-black text-brand-gold",
    },
    {
      href: "/legal-services/property-due-diligence",
      icon: FileCheck2,
      kicker: "Property lawyers",
      title: "Check the Title Before You Pay",
      text: "AGIS search and a written report",
      style: "bg-card text-foreground border",
      kickerStyle: "text-primary-ink",
      iconStyle: "bg-black text-brand-gold",
    },
  ];
  const [main, ...moving] = ads;
  const card = (offer: Offer, hidden = false) => <OfferCard key={offer.kicker} offer={offer} hidden={hidden} className="w-44 shrink-0 sm:w-64" />;
  return (
    <section aria-label="Offers" className="mx-auto mt-8 grid max-w-content gap-3 px-4 sm:mt-12 sm:px-6 md:grid-cols-3 md:gap-5">
      <OfferCard offer={main} />
      <div className="relative overflow-hidden md:col-span-2">
        <ul className="flex w-max animate-marquee gap-3 [--marquee-duration:30s] hover:[animation-play-state:paused] focus-within:[animation-play-state:paused] motion-reduce:hidden md:gap-5">
          {/* Two copies make a seamless loop; each half ends with the same gap so -50% lines up. */}
          {[false, true].map((hidden) => (
            <li key={String(hidden)} aria-hidden={hidden || undefined} className="flex gap-3 pr-3 md:gap-5 md:pr-5">
              {moving.map((offer) => card(offer, hidden))}
            </li>
          ))}
        </ul>
        <ul className="hidden snap-x gap-3 overflow-x-auto pb-1 motion-reduce:flex md:gap-5">
          {moving.map((offer) => (
            <li key={offer.kicker} className="snap-start">
              {card(offer)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function OfferCard({ offer, hidden = false, className }: { offer: Offer; hidden?: boolean; className?: string }) {
  const { href, icon: Icon, kicker, title, text, style, kickerStyle, iconStyle } = offer;
  return (
    <Link
      href={href}
      tabIndex={hidden ? -1 : undefined}
      className={cn("flex h-full items-center gap-3 rounded-2xl p-4 shadow-card sm:gap-4 sm:p-5", style, className)}
    >
      <span className="min-w-0 flex-1">
        <span className={cn("block text-[0.65rem] font-bold uppercase tracking-[0.14em]", kickerStyle)}>{kicker}</span>
        <span className="mt-1 block font-display text-base font-bold leading-snug">{title}</span>
        <span className="mt-0.5 hidden text-xs opacity-75 sm:block">{text}</span>
      </span>
      <span className={cn("hidden size-11 shrink-0 place-items-center rounded-full sm:grid", iconStyle)}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
    </Link>
  );
}
