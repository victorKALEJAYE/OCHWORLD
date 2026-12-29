import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { Membership } from "@/backend/auth/account";
import { cn } from "@/shared/utils";

/** The dark band at the top of a dashboard page. Must come first on the page: it joins up with the tabs above it. */
export function DashboardBand({ children }: { children: React.ReactNode }) {
  return <div className="dark dashboard-band -mt-10 pb-8 pt-7 sm:pb-9 sm:pt-8">{children}</div>;
}

/** Title row for dashboard pages, with an organization switcher for people in several. */
export function DashboardPageHeader({
  eyebrow,
  title,
  description,
  action,
  memberships,
  activeId,
  basePath,
  back,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  memberships?: Membership[];
  activeId?: string;
  basePath?: string;
  /** A link back to the page above, shown first in the band. */
  back?: { href: string; label: string };
}) {
  return (
    <DashboardBand>
      {back && (
        <Link href={back.href} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" /> {back.label}
        </Link>
      )}
      {memberships && memberships.length > 1 && basePath && (
        <nav aria-label="Organization" className="mb-4 flex flex-wrap gap-2">
          {memberships.map((m) => (
            <Link
              key={m.id}
              href={`${basePath}?org=${m.id}`}
              aria-current={m.id === activeId ? "true" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 text-sm font-medium transition-colors hover:border-primary",
                m.id === activeId && "border-primary bg-primary text-primary-foreground"
              )}
            >
              {m.name}
            </Link>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1 className={cn("text-3xl font-bold", eyebrow && "mt-2")}>{title}</h1>
          {description && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
    </DashboardBand>
  );
}
