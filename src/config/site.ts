/**
 * Site-wide settings in one place, so copy and navigation aren't hard-coded
 * across components.
 */
export const siteConfig = {
  name: "OCHWORLD",
  tagline: "Buy Smart. Invest Safely",
  /** Line in the black bar at the top of every page. */
  strapline: "Legal Service, Property Acquisition & Management",
  description: "Find homes, short-lets, land and commercial spaces to buy or rent across Abuja, with legal help when you need it.",
  locale: "en-NG",
  /** Public contact line for calls and WhatsApp. */
  phone: "07050308648",
  phoneDisplay: "0705 030 8648",
  whatsapp: "2347050308648",
  currency: "NGN",
} as const;

export type NavItem = { label: string; href: string };

/**
 * The menu row under the header on laptops (owner's 10 Dec 2026 mockup).
 * Icons and the active state live in components/layout/category-nav.tsx.
 */
export const mainNav: NavItem[] = [
  { label: "Buy Property", href: "/properties?listing=sale" },
  { label: "Rent a Home", href: "/properties?listing=rent" },
  { label: "Book an Apartment", href: "/properties?listing=rent&period=day" },
  { label: "Commercial Space", href: "/properties?category=commercial" },
  { label: "Legal", href: "/legal-services" },
  { label: "Mortgage", href: "/legal-services/mortgage-assistance" },
  { label: "Explore Abuja", href: "/areas" },
];

/** Service page for the "AGIS Legal Check" link in the top bar and title-check buttons. */
export const titleCheckHref = "/legal-services/property-due-diligence";
