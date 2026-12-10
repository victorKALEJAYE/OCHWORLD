import { Suspense } from "react";
import Link from "next/link";
import { Heart, Home, Search, ShieldCheck, UserRound } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { AccountMenu } from "@/components/layout/account-menu";
import { CategoryNav, CategoryNavFallback } from "@/components/layout/category-nav";
import { siteConfig, titleCheckHref } from "@/config/site";
import { getHeaderAccount, type HeaderAccount } from "@/lib/auth/account";
import { cn } from "@/lib/utils";

type SiteHeaderProps = {
  /** Kept for older call sites; the header is always light now. */
  tone?: "light" | "dark";
  className?: string;
  /** Hide the laptop menu row (dashboard). */
  showCategories?: boolean;
};

/** The one header for the whole site, public pages and dashboard alike. Knows who is signed in. */
export async function SiteHeader(props: SiteHeaderProps) {
  const account = await getHeaderAccount();
  return <SiteHeaderView {...props} account={account} />;
}

/**
 * Header from the owner's 10 Dec 2026 mockups:
 * - black top bar with the strapline, "AGIS Legal Check" and "List a Property";
 * - logo badge, a wide search box with a gold Search button, Account, and a
 *   black "List Property" button (phones: heart + "List", search underneath);
 * - laptops: the menu row (Buy Property … Explore Abuja).
 * On phones, pages with their own title bar (<MobilePageBar>) hide the logo
 * and search rows (see .hide-with-page-bar in globals.css).
 */
export function SiteHeaderView({
  className,
  account,
  showCategories = true,
}: SiteHeaderProps & { account: HeaderAccount | null }) {
  const isMember = Boolean(account?.organizations.length);
  const listHref = isMember ? `/dashboard/listings/new?org=${account!.organizations[0].id}` : "/list-property";
  const savedHref = account ? "/dashboard#favourites" : "/sign-in?next=%2Fdashboard";

  return (
    // Sticky on laptops only: on phones the three rows would take too much of the screen.
    <header className={cn("relative z-40 bg-card text-foreground shadow-card pt-[env(safe-area-inset-top)] lg:sticky lg:top-0", className)}>
      <TopBar />

      <div className="hide-with-page-bar mx-auto flex max-w-content items-center gap-3 px-4 py-3 sm:px-6 lg:gap-8 lg:py-4">
        <Logo
          variant="badge"
          className="lg:shrink-0"
          subtitle={
            <>
              <span className="lg:hidden">Abuja Property Hub</span>
              <span className="hidden lg:inline">{siteConfig.tagline}</span>
            </>
          }
        />

        <HeaderSearch className="hidden flex-1 lg:flex" id="header-q" />

        <div className="ml-auto flex shrink-0 items-center gap-2 lg:gap-4">
          {account ? (
            <AccountMenu account={account} />
          ) : (
            <Link
              href="/sign-in"
              className="hidden items-center gap-2 text-sm font-semibold hover:text-primary-ink lg:inline-flex"
            >
              <UserRound className="size-5" aria-hidden="true" /> Account
            </Link>
          )}
          <Link
            href={savedHref}
            aria-label="Saved properties"
            className="grid size-10 place-items-center rounded-full border bg-card transition-colors hover:border-primary lg:hidden"
          >
            <Heart className="size-5 text-primary-ink" aria-hidden="true" />
          </Link>
          {!account && (
            <Link
              href="/sign-in"
              aria-label="Sign in"
              className="grid size-10 place-items-center rounded-full border bg-card transition-colors hover:border-primary lg:hidden"
            >
              <UserRound className="size-5" aria-hidden="true" />
            </Link>
          )}
          <Link
            href={listHref}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-black px-4 text-sm font-semibold text-white transition-colors hover:bg-black/85 lg:h-11 lg:rounded-xl lg:px-5 lg:text-base"
          >
            <Home className="hidden size-5 text-brand-gold lg:block" aria-hidden="true" />
            <span className="lg:hidden">List</span>
            <span className="hidden lg:inline">{isMember ? "Add Listing" : "List Property"}</span>
          </Link>
        </div>
      </div>

      <div className="hide-with-page-bar px-4 pb-3 sm:px-6 lg:hidden">
        <HeaderSearch id="header-q-mobile" compact />
      </div>

      {showCategories && (
        <Suspense fallback={<CategoryNavFallback />}>
          <CategoryNav />
        </Suspense>
      )}
    </header>
  );
}

/** Black strip across the very top: strapline, legal check and list links. */
function TopBar() {
  return (
    <div className="bg-black text-white">
      <div className="mx-auto flex h-9 max-w-content items-center justify-center gap-4 px-4 text-xs font-semibold sm:px-6 lg:justify-between lg:text-sm">
        <p className="flex items-center gap-2 truncate tracking-wide lg:tracking-normal">
          <ShieldCheck className="hidden size-4 text-brand-gold lg:block" aria-hidden="true" />
          <span className="hidden font-normal text-white/90 lg:inline">
            {siteConfig.name} · {siteConfig.strapline} —{" "}
          </span>
          <span className="text-brand-gold lg:hidden">{siteConfig.name} · </span>
          <span className="uppercase text-brand-gold">{siteConfig.tagline}</span>
        </p>
        <nav aria-label="Quick links" className="hidden items-center gap-6 lg:flex">
          <Link href={titleCheckHref} className="text-brand-gold hover:underline">
            AGIS Legal Check
          </Link>
          <Link href="/list-property" className="hover:underline">
            List a Property
          </Link>
        </nav>
      </div>
    </div>
  );
}

/**
 * Site-wide search: a plain GET form to /properties?q=…, so it works without
 * JavaScript. The text matches district names, titles and addresses.
 */
export function HeaderSearch({ className, id, compact = false }: { className?: string; id: string; compact?: boolean }) {
  return (
    <form action="/properties" method="get" role="search" aria-label="Search properties" className={cn("w-full", className)}>
      <div
        className={cn(
          "flex w-full items-center overflow-hidden rounded-xl border border-input bg-card pl-3 focus-within:ring-2 focus-within:ring-primary",
          compact ? "h-11 rounded-full" : "h-12"
        )}
      >
        <Search className="mr-2 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <label htmlFor={id} className="sr-only">
          District, estate or street
        </label>
        <input
          id={id}
          name="q"
          autoComplete="off"
          placeholder={compact ? "Maitama, Jahi, Gwarinpa…" : "Search Maitama, Wuse II, Gwarinpa, Kubwa…"}
          className="h-full min-w-0 flex-1 bg-transparent text-[0.95rem] outline-none placeholder:text-muted-foreground"
        />
        <button
          type="submit"
          className={cn(
            "h-full shrink-0 bg-primary font-semibold text-primary-foreground transition-colors hover:bg-primary/90",
            compact ? "m-1 h-9 rounded-full px-5 text-sm" : "px-7"
          )}
        >
          {compact ? "Go" : "Search"}
        </button>
      </div>
    </form>
  );
}
