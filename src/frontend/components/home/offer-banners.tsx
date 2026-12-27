import { BannerCarousel, type Banner } from "@/frontend/components/home/banner-carousel";
import { districtPhoto } from "@/shared/config/photos";
import { propertiesHref } from "@/shared/properties/filters";

/**
 * The homepage's large sliding banners (owner, 28 Dec 2026, sized like Jumia's:
 * the old cards were too small for ads). Photos are the site's own Abuja
 * pictures; a banner without one is plain colour.
 */
export function OfferBanners() {
  const banners: Banner[] = [
    {
      href: "/properties?listing=sale&category=residential",
      kicker: "Zero stress",
      title: "Find Your Dream Home",
      text: "Houses and flats across Abuja, with clear naira prices",
      action: "See homes",
      image: districtPhoto("gwarinpa"),
      tone: "dark",
    },
    {
      href: "/list-property",
      kicker: "Developer spotlight",
      title: "Ads for Real Estate Developers",
      text: "Put your new estate in front of Abuja buyers",
      action: "Get started",
      image: districtPhoto("utako"),
      tone: "gold",
    },
    {
      href: propertiesHref({ owner: "landlord", listing: "rent" }),
      kicker: "No agency fee",
      title: "Rent Straight from Landlords",
      text: "Homes listed by their owners",
      action: "See rentals",
      image: districtPhoto("lokogoma"),
      tone: "green",
    },
    {
      href: "/legal-services/property-due-diligence",
      kicker: "Property lawyers",
      title: "Check the Title Before You Pay",
      text: "AGIS search and a written report",
      action: "Ask a lawyer",
      image: districtPhoto("maitama"),
      tone: "dark",
    },
  ];
  return <BannerCarousel banners={banners} />;
}
