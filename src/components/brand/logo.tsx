import Image from "next/image";
import Link from "next/link";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

type LogoProps = {
  href?: string;
  className?: string;
  /** Hide the wordmark and show only the mark (e.g. on narrow headers). */
  markOnly?: boolean;
};

/**
 * The brand lock-up: gold mark + gold wordmark, as in the original artwork.
 */
export function Logo({ href = "/", className, markOnly = false }: LogoProps) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5", className)} aria-label={`${siteConfig.name} home`}>
      <Image src="/brand/ochworld-mark-gold.png" alt="" width={36} height={28} priority className="h-7 w-auto" />
      {!markOnly && (
        <span className="font-display text-lg font-bold tracking-[0.08em] text-brand-gold">{siteConfig.name}</span>
      )}
    </Link>
  );
}

/** The gold mark on a black tile. `round` for the circle used in phone title bars. Kept for MobilePageBar (not used by the current layout). */
export function LogoMark({ round = false, className }: { round?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "grid size-11 shrink-0 place-items-center bg-black ring-1 ring-primary/40",
        round ? "rounded-full" : "rounded-xl",
        className
      )}
    >
      <Image src="/brand/ochworld-mark-gold.png" alt="" width={36} height={28} priority className="h-5 w-auto" />
    </span>
  );
}
