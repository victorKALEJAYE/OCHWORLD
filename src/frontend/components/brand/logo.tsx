import Image from "next/image";
import Link from "next/link";
import { siteConfig } from "@/shared/config/site";
import { cn } from "@/shared/utils";

type LogoProps = {
  href?: string;
  className?: string;
  /** Hide the wordmark and show only the mark (e.g. on narrow headers). */
  markOnly?: boolean;
  /**
   * "plain": gold mark + gold wordmark, as in the original artwork (dark surfaces).
   * "badge": the mark in a black circle, black name and a gold tagline
   *          underneath (light header, owner's 10 Dec 2026 mockup).
   */
  variant?: "plain" | "badge";
  /** Line under the name in the badge variant. */
  subtitle?: React.ReactNode;
};

export function Logo({ href = "/", className, markOnly = false, variant = "plain", subtitle = siteConfig.tagline }: LogoProps) {
  if (variant === "badge") {
    return (
      <Link href={href} className={cn("inline-flex min-w-0 items-center gap-2.5", className)} aria-label={`${siteConfig.name} home`}>
        <LogoMark />
        {!markOnly && (
          <span className="min-w-0 leading-tight">
            <span className="block font-display text-lg font-extrabold tracking-wide text-foreground">{siteConfig.name}</span>
            <span className="block truncate text-xs font-semibold text-primary-ink">{subtitle}</span>
          </span>
        )}
      </Link>
    );
  }
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5", className)} aria-label={`${siteConfig.name} home`}>
      <LogoMark className="size-10" />
      {!markOnly && (
        <span className="font-display text-lg font-bold tracking-[0.08em] text-brand-gold">{siteConfig.name}</span>
      )}
    </Link>
  );
}

/**
 * The gold mark in a black circle (owner, 18 Dec 2026: the logo is always
 * round). The artwork keeps its own proportions inside the circle.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-11 shrink-0 place-items-center rounded-full bg-black ring-1 ring-primary/40", className)}>
      <Image src="/brand/ochworld-mark-gold.png" alt="" width={36} height={28} priority className="h-5 w-auto" />
    </span>
  );
}
