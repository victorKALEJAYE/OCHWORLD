/**
 * Site-wide settings in one place, so copy and navigation aren't hard-coded
 * across components.
 */
export const siteConfig = {
  name: "OCHWORLD",
  /** Registered company, shown in the footer (owner, 21 Dec 2026). */
  companyName: "OCHWORLD NIG Limited",
  tagline: "Buy Smart. Invest Safely",
  /** Line in the black bar at the top of every page. */
  strapline: "Legal Service, Property Acquisition & Management",
  description: "Find homes and commercial spaces for sale and rent across Abuja.",
  locale: "en-NG",
  /** Public contact line for calls and WhatsApp. */
  phone: "07050308648",
  phoneDisplay: "0705 030 8648",
  whatsapp: "2347050308648",
  currency: "NGN",
} as const;

export type NavItem = { label: string; href: string };

/**
 * Public navigation: the icon menu row under the header on laptops
 * (components/layout/category-nav.tsx). Phones use the bottom bar (app-nav.tsx).
 */
export const mainNav: NavItem[] = [
  { label: "Rent a Home", href: "/properties?listing=rent" },
  { label: "Buy Property", href: "/properties?listing=sale" },
  { label: "Book an Apartment", href: "/properties?listing=rent&period=day" },
  { label: "Commercial Space", href: "/properties?category=commercial" },
  { label: "Legal", href: "/legal-services" },
  { label: "Mortgage", href: "/legal-services/mortgage-assistance" },
  { label: "Explore Abuja", href: "/areas" },
];

/** Service page for the "AGIS Legal Check" link in the top bar. */
export const titleCheckHref = "/legal-services/property-due-diligence";
