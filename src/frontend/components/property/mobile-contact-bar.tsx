"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { cn } from "@/shared/utils";

/**
 * Phones and tablets: the price and "Book an inspection" pinned to the bottom
 * of the screen (owner, 19 Dec 2026: replaces "Contact agent", the enquiry
 * form was removed). Hides itself while the inspection card or the footer is
 * on screen.
 */
export function MobileContactBar({ price, href, watchId, label = "Book an inspection" }: { price: string; href: string; watchId: string; label?: string }) {
  const [hidden, setHidden] = React.useState(false);

  React.useEffect(() => {
    const targets = [document.getElementById(watchId), document.querySelector("footer")].filter(Boolean) as Element[];
    if (targets.length === 0) return;
    const onScreen = new Set<Element>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) onScreen.add(e.target);
        else onScreen.delete(e.target);
      }
      setHidden(onScreen.size > 0);
    });
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [watchId]);

  return (
    <div
      aria-hidden={hidden || undefined}
      className={cn(
        // Owner, 19 Dec 2026: a floating frosted-glass bar.
        "fixed inset-x-3 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-40 rounded-2xl border border-white/60 bg-background/95 shadow-elevated supports-[backdrop-filter:blur(1px)]:bg-background/65 backdrop-blur-xl backdrop-saturate-150 transition-transform duration-200 lg:hidden",
        hidden && "translate-y-[calc(100%+1.5rem)]"
      )}
    >
      <div className="mx-auto flex max-w-content items-center justify-between gap-3 py-2.5 pl-4 pr-2.5">
        <p className="min-w-0 truncate font-display text-lg font-bold">{price}</p>
        <Link
          href={href}
          tabIndex={hidden ? -1 : undefined}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <CalendarCheck className="size-4" aria-hidden="true" />
          {label}
        </Link>
      </div>
    </div>
  );
}
