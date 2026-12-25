import { CookieNotice } from "@/frontend/components/layout/cookie-notice";

/**
 * The map page on its own (owner, 25 Dec 2026): no header, footer or phone
 * bottom bar, so the map fills the screen. The other Explore pages stay in
 * the (site) group. The one-time cookie notice still shows until OK.
 */
export default function MapLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <CookieNotice />
    </>
  );
}
