import { Suspense } from "react";
import Link from "next/link";
import { Bell, Heart, Home, ShieldCheck, UserRound } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { AccountMenu } from "@/components/layout/account-menu";
import { HeaderSearch } from "@/components/search/header-search";
import { CategoryNav, CategoryNavFallback } from "@/components/layout/category-nav";
import { siteConfig } from "@/config/site";
import { getHeaderAccount, type HeaderAccount } from "@/server/auth/account";
import { scheduleEmailDelivery } from "@/server/notifications/delivery";
import { getUnreadCount } from "@/server/notifications/queries";
import { cn } from "@/shared/utils";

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
  const unread = account ? await getUnreadCount() : 0;
  // Emails waiting in the outbox go out after this response (throttled).
  scheduleEmailDelivery();
  return <SiteHeaderView {...props} account={account} unread={unread} />;
}

/**
 * Header from the owner's 10 Dec 2026 mockups:
 * - black top bar with the strapline only;
 * - logo badge, a wide search box with a gold Search button, Account, and a
 *   black "List Property" button (phones: heart + "List", search underneath);
 * - laptops: the menu row (Buy Property … Explore Abuja).
 * On phones, pages with their own title bar (<MobilePageBar>) hide the logo
 * and search rows (see .hide-with-page-bar in globals.css).
 */
export function SiteHeaderView({
  className,
  account,
  unread = 0,
  showCategories = true,
}: SiteHeaderProps & { account: HeaderAccount | null; unread?: number }) {
  const isMember = Boolean(account?.organizations.length);
  const listHref = isMember ? `/dashboard/listings/new?org=${account!.organizations[0].id}` : "/list-property";
  const savedHref = account ? "/dashboard#favourites" : "/sign-in?next=%2Fdashboard";

  return (
    // Sticky on laptops only: on phones the three rows would take too much of the screen.
    <header className={cn("glass relative z-40 text-foreground shadow-card pt-[env(safe-area-inset-top)] lg:sticky lg:top-0", className)}>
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
          {account && (
            <Link
              href="/dashboard/notifications"
              aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
              className="relative grid size-10 place-items-center rounded-full border bg-card transition-colors hover:border-primary"
            >
              <Bell className="size-5 text-primary-ink" aria-hidden="true" />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-destructive px-1 text-[0.65rem] font-bold leading-5 text-destructive-foreground">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
          )}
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

/** Black strip across the very top: the strapline only (owner, 11 Dec). */
/** The owner's wording for the moving strip (16 Dec 2026), shown in capitals. */
const TOP_MESSAGE = "All properties are duly verified to help you buy smart and invest safely";

/**
 * Black strip above the header: the message scrolls right to left on every
 * screen size and pauses under the pointer. Two identical halves make the loop
 * seamless (the marquee animation moves by half). With reduced motion it
 * stands still. Screen readers hear the message once.
 */
function TopBar() {
  const half = (hidden: boolean) => (
    <span aria-hidden={hidden || undefined} className="flex shrink-0">
      {[0, 1, 2].map((i) => (
        <span key={i} aria-hidden={i > 0 || undefined} className="flex shrink-0 items-center gap-3 pr-16">
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
          {TOP_MESSAGE}
        </span>
      ))}
    </span>
  );
  return (
    <div className="overflow-hidden bg-black text-brand-gold">
      <div className="flex h-9 items-center text-xs font-semibold uppercase tracking-wide lg:text-sm">
        <p className="flex w-max animate-marquee [--marquee-duration:45s] hover:[animation-play-state:paused] motion-reduce:hidden">
          {half(false)}
          {half(true)}
        </p>
        <p className="hidden w-full truncate px-4 text-center motion-reduce:block">{TOP_MESSAGE}</p>
      </div>
    </div>
  );
}
