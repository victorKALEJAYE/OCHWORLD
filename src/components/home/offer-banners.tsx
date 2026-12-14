import Link from "next/link";
import { Home, KeyRound, Megaphone } from "lucide-react";
import { propertiesHref } from "@/shared/properties/filters";
import { cn } from "@/shared/utils";

// Offer banners

export function OfferBanners() {
  const ads = [
    {
      href: "/properties?listing=sale&category=residential",
      icon: Home,
      kicker: "Curated homes",
      title: "Find Your Dream Home",
      text: "Houses and flats across Abuja",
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
      style: "bg-primary text-black",
      kickerStyle: "text-black/70",
      iconStyle: "bg-black/10 text-black",
    },
    {
      href: propertiesHref({ owner: "landlord", listing: "rent" }),
      icon: KeyRound,
      kicker: "No agency fee",
      title: "Rent Straight from Landlords",
      text: "Homes listed by their owners",
      style: "bg-card text-foreground border",
      kickerStyle: "text-destructive",
      iconStyle: "bg-primary text-primary-foreground",
    },
  ];
  return (
    <section aria-label="Offers" className="mx-auto mt-5 hidden max-w-content px-4 sm:mt-6 sm:px-6 md:block">
      <ul className="grid grid-cols-3 gap-5">
        {ads.map(({ href, icon: Icon, kicker, title, text, style, kickerStyle, iconStyle }) => (
          <li key={kicker}>
            <Link href={href} className={cn("flex h-full items-center gap-4 rounded-2xl p-5 shadow-card", style)}>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[0.65rem] font-bold uppercase tracking-[0.14em]", kickerStyle)}>{kicker}</span>
                <span className="mt-1 block font-display text-base font-bold leading-snug">{title}</span>
                <span className="mt-0.5 block text-xs opacity-75">{text}</span>
              </span>
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", iconStyle)}>
                <Icon className="size-5" aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
