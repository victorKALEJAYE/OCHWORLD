import { AppNav } from "@/components/layout/app-nav";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { getHeaderAccount } from "@/lib/auth/account";

/**
 * Public marketplace pages share one header, footer and app navigation (bottom
 * bar on phones, left rail on laptops). Because they live in the layout, they
 * stay on screen while a page's content loads (see loading.tsx).
 */
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const account = await getHeaderAccount();
  const isMember = Boolean(account?.organizations.length);
  const listHref = isMember ? `/dashboard/listings/new?org=${account!.organizations[0].id}` : "/list-property";

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <div className="flex flex-1 lg:items-start">
        <AppNav signedIn={Boolean(account)} listHref={listHref} />
        {/* Room at the bottom on phones so the bar never covers the footer. */}
        <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
          <div className="flex-1">{children}</div>
          <SiteFooter />
        </div>
      </div>
    </div>
  );
}
