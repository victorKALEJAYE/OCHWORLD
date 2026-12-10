/**
 * Which part of the site a URL belongs to, for highlighting the menu row
 * (laptops) and the bottom bar (phones). Plain function so it can be unit tested.
 */
export type NavSection = "home" | "buy" | "rent" | "shortlet" | "commercial" | "legal" | "mortgage" | "explore" | null;

export function navSection(pathname: string, params: URLSearchParams | null): NavSection {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/areas")) return "explore";
  if (pathname.startsWith("/legal-services/mortgage-assistance")) return "mortgage";
  if (pathname.startsWith("/legal-services")) return "legal";
  if (pathname === "/properties") {
    if (params?.get("period") === "day") return "shortlet";
    if (params?.get("category") === "commercial") return "commercial";
    const listing = params?.get("listing") ?? params?.get("tab");
    if (listing === "rent") return "rent";
    if (listing === "sale") return "buy";
  }
  return null;
}
