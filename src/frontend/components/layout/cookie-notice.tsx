"use client";

import * as React from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";

const KEY = "ow_cookie_notice";

/**
 * Cookie notice (owner, 21 Dec 2026). The site sets only cookies it needs to
 * work (sign-in, chosen area, tastes, homes already shown): no advertising or
 * tracking cookies, so there is nothing to refuse and one "OK" closes it.
 * "OK" is remembered in this browser's storage (`ow_cookie_notice`, listed on
 * /privacy). If tracking or analytics cookies are ever added, this must become
 * a real choice (accept / decline) before they are set.
 */
export function CookieNotice() {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    try {
      if (window.localStorage.getItem(KEY) !== "ok") setOpen(true);
    } catch {
      setOpen(true);
    }
  }, []);

  if (!open) return null;

  function close() {
    try {
      window.localStorage.setItem(KEY, "ok");
    } catch {
      // Storage blocked: just hide it for this page.
    }
    setOpen(false);
  }

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-xl items-start gap-3 rounded-2xl border border-white/10 bg-black p-4 text-white shadow-elevated sm:items-center lg:bottom-5"
    >
      <Cookie className="mt-0.5 size-5 shrink-0 text-brand-gold sm:mt-0" aria-hidden="true" />
      <p className="flex-1 text-sm text-white/85">
        We use cookies to keep you signed in and remember your area and choices. No advertising cookies.{" "}
        <Link href="/privacy#section-8" className="font-semibold text-brand-gold underline">
          Cookie Notice
        </Link>
      </p>
      <button
        type="button"
        onClick={close}
        className="shrink-0 rounded-full bg-brand-gold px-4 py-2 text-sm font-bold text-black hover:opacity-90"
      >
        OK
      </button>
    </div>
  );
}
