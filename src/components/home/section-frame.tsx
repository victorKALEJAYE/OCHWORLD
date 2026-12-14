import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/shared/utils";

/**
 * Homepage sections from the owner's 10 Dec 2026 mockups ("Buy Smart. Invest
 * Safely"): cream page, white rounded cards, black and gold strips, red for
 * hot deals. Data is fetched by the page and passed in; one file per section.
 *
 * Claims stay true: no "verified", "AGIS checked" or "0% agency fee" badges on
 * listings until OCHWORLD actually checks them; title checks are offered as a
 * service instead. Partner logos only for organizations the team has flagged.
 */

/** Page-width block with the small eyebrow, bold title and a "View all" link. */
export function HomeSection({
  eyebrow,
  title,
  href,
  linkLabel = "View all",
  children,
  className,
}: {
  eyebrow?: string;
  title: string;
  href?: string;
  linkLabel?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mx-auto mt-8 max-w-content px-4 sm:mt-12 sm:px-6", className)}>
      <div className="mb-3 flex items-end justify-between gap-3 sm:mb-4">
        <div className="min-w-0">
          {eyebrow && <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-primary-ink sm:text-xs">{eyebrow}</p>}
          <h2 className="text-lg font-bold sm:text-2xl">{title}</h2>
        </div>
        {href && (
          <Link
            href={href}
            className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-primary-ink hover:underline sm:text-sm"
          >
            {linkLabel} <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
