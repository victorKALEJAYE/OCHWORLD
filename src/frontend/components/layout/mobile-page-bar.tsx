import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LogoMark } from "@/frontend/components/brand/logo";

/**
 * Phone and tablet title bar from the owner's mockups: back arrow, a centred
 * title with a gold subtitle, and the round logo. While it is on a page, the
 * header's logo and search rows step aside (globals.css). Laptops never see it.
 */
export function MobilePageBar({ title, subtitle, backHref = "/" }: { title: string; subtitle?: string; backHref?: string }) {
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 border-b bg-card lg:hidden">
      <div className="mx-auto grid h-16 max-w-content grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2 px-4 sm:px-6">
        <Link href={backHref} aria-label="Back" className="grid size-10 place-items-center rounded-full hover:bg-muted">
          <ArrowLeft className="size-6" aria-hidden="true" />
        </Link>
        <div className="min-w-0 text-center leading-tight">
          <p className="truncate font-display text-lg font-bold">{title}</p>
          {subtitle && <p className="truncate text-xs font-semibold text-primary-ink">{subtitle}</p>}
        </div>
        <Link href="/" aria-label="OCHWORLD home" className="justify-self-end">
          <LogoMark round className="size-10" />
        </Link>
      </div>
    </div>
  );
}
