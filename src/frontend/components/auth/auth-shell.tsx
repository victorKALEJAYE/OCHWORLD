import Link from "next/link";
import { ArrowLeft, MessageCircle, Scale, ShieldCheck } from "lucide-react";
import { HeroSlideshow } from "@/frontend/components/brand/hero-slideshow";
import { Logo } from "@/frontend/components/brand/logo";
import { heroSlides } from "@/shared/config/photos";
import { siteConfig } from "@/shared/config/site";

/**
 * Sign-in / sign-up frame from the owner's mockup (29 Nov 2026): a dark photo
 * band with the logo and a big two-tone welcome, a white card overlapping it,
 * and three reassurance points underneath. The photo is the same
 * Mosque / National Church slideshow as the homepage.
 *
 * The reassurance points only say what is true today (no "verified listings"
 * or "24/7" claims until those exist).
 */
export function AuthShell({
  lead,
  accent,
  subtitle,
  children,
}: {
  lead: string;
  accent: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-primary/[0.08] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="relative isolate overflow-hidden bg-black pb-20 pt-[env(safe-area-inset-top)] text-white sm:pb-24">
        <HeroSlideshow slides={heroSlides} tint="bg-black/55" />
        <div className="mx-auto max-w-[520px] px-5 pt-5 sm:pt-8">
          <div className="flex items-center justify-between">
            <Logo />
            <Link href="/" className="inline-flex items-center gap-1 text-sm font-medium text-white/80 hover:text-white">
              <ArrowLeft className="size-4" aria-hidden="true" /> Home
            </Link>
          </div>
          <h1 className="mt-8 font-display text-[2.1rem] font-extrabold leading-tight tracking-tight sm:mt-10 sm:text-5xl">
            {lead} <span className="text-brand-gold">{accent}</span>
          </h1>
          <p className="mt-2 max-w-xs text-base text-white/85 sm:max-w-sm sm:text-lg">{subtitle}</p>
          <span aria-hidden="true" className="mt-4 block h-1 w-16 rounded-full bg-primary" />
        </div>
      </div>

      <main className="relative mx-auto -mt-14 max-w-[520px] px-4 sm:-mt-16">
        <div className="rounded-2xl bg-card p-5 shadow-elevated sm:p-7">{children}</div>

        <ul className="mt-6 grid grid-cols-3 divide-x text-center text-xs font-medium sm:text-sm">
          <li className="flex flex-col items-center gap-1.5 px-2">
            <ShieldCheck className="size-6 text-primary" aria-hidden="true" />
            Secure sign-in
          </li>
          <li className="flex flex-col items-center gap-1.5 px-2">
            <Scale className="size-6 text-primary" aria-hidden="true" />
            Title checks with lawyers
          </li>
          <li className="flex flex-col items-center gap-1.5 px-2">
            <MessageCircle className="size-6 text-primary" aria-hidden="true" />
            <a href={`https://wa.me/${siteConfig.whatsapp}`} className="hover:underline">
              Call or WhatsApp us
            </a>
          </li>
        </ul>
      </main>
    </div>
  );
}

/** A text input with an icon on the left, as in the mockup. */
export function IconField({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="relative [&_input]:h-12 [&_input]:rounded-xl [&_input]:pl-11">
      <span className="pointer-events-none absolute inset-y-0 left-0 z-10 grid w-11 place-items-center text-muted-foreground">
        {icon}
      </span>
      {children}
    </div>
  );
}
