import { Suspense } from "react";
import { AppNav } from "@/frontend/components/layout/app-nav";
import { CookieNotice } from "@/frontend/components/layout/cookie-notice";
import { PropertiesButton } from "@/frontend/components/layout/properties-button";
import { SiteFooter } from "@/frontend/components/layout/site-footer";
import { SiteHeader } from "@/frontend/components/layout/site-header";

/**
 * Public marketplace pages share one header (with the laptop menu row),
 * footer and the phone bottom bar. Because they live in the layout, they stay
 * on screen while a page's content loads (see loading.tsx).
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      {/* Room at the bottom on phones so the bar never covers the footer. */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <div className="flex-1">{children}</div>
        <SiteFooter />
      </div>
      <PropertiesButton />
      <CookieNotice />
      <Suspense fallback={null}>
        <AppNav />
      </Suspense>
    </div>
  );
}
