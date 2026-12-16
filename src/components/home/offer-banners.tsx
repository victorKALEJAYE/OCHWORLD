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
  ];
  return (
    <section aria-label="Offers" className="mx-auto mt-8 max-w-content px-4 sm:mt-12 sm:px-6">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
        {ads.map(({ href, icon: Icon, kicker, title, text, style, kickerStyle, iconStyle }, i) => (
          <li key={kicker} className={i === 0 ? "col-span-2 md:col-span-1" : undefined}>
            <Link href={href} className={cn("flex h-full items-center gap-3 rounded-2xl p-4 shadow-card sm:gap-4 sm:p-5", style)}>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[0.65rem] font-bold uppercase tracking-[0.14em]", kickerStyle)}>{kicker}</span>
                <span className="mt-1 block font-display text-base font-bold leading-snug">{title}</span>
                <span className="mt-0.5 hidden text-xs opacity-75 sm:block">{text}</span>
              </span>
              <span className={cn("hidden size-11 shrink-0 place-items-center rounded-full min-[400px]:grid", iconStyle)}>
                <Icon className="size-5" aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
