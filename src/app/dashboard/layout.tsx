import { DashboardNav, type DashboardNavItem } from "@/frontend/components/dashboard/dashboard-nav";
import { SiteHeader } from "@/frontend/components/layout/site-header";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { isInspectionAssistant } from "@/backend/transport/queries";

/**
 * The dashboard is part of the site: same header (with the account menu),
 * plus tabs for the sections this user's roles allow.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const account = await requireOnboardedAccount("/dashboard");
  const isMember = account.memberships.length > 0;
  // OCHWORLD assistants arrange transport for their own bookings.
  const isAssistant = await isInspectionAssistant(account.userId);
  const handlesTransport = account.isPlatformAdmin || isAssistant;

  const items: DashboardNavItem[] = [
    { href: "/dashboard", label: "Overview" },
    { href: "/dashboard/inspections", label: "Inspections" },
    ...(isMember
      ? [
          { href: "/dashboard/listings", label: "Listings" },
          { href: "/dashboard/enquiries", label: "Enquiries" },
          { href: "/dashboard/ads", label: "Ads" },
          { href: "/dashboard/setup", label: "Setup" },
        ]
      : []),
    ...(account.isPlatformAdmin
      ? [
          { href: "/dashboard/operations", label: "Operations" },
          { href: "/dashboard/operations/verifications", label: "Verifications" },
          { href: "/dashboard/operations/ads", label: "Ads review" },
          { href: "/dashboard/operations/ranking", label: "Ranking" },
          { href: "/dashboard/operations/ratings", label: "District ratings" },
          { href: "/dashboard/operations/agent-ratings", label: "Agent ratings" },
        ]
      : []),
    ...(isAssistant ? [{ href: "/dashboard/assignments", label: "My assignments" }] : []),
    ...(handlesTransport ? [{ href: "/dashboard/transport", label: "Transport" }] : []),
    { href: "/dashboard/account", label: "Account" },
  ];

  return (
    <>
      <SiteHeader />
      <div className="dashboard min-h-dvh bg-surface text-foreground">
        {items.length > 1 && (
          <div className="dark border-b bg-background text-foreground">
            <div className="mx-auto max-w-content px-4 sm:px-6">
              <DashboardNav items={items} />
            </div>
          </div>
        )}
        <main className="mx-auto max-w-content space-y-10 px-4 py-10 sm:px-6">{children}</main>
      </div>
    </>
  );
}
