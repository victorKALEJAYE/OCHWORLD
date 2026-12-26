import Link from "next/link";
import { siteConfig } from "@/shared/config/site";

/**
 * Placeholder for a policy page whose text the owner hasn't supplied yet
 * (owner, 21 Dec 2026: Terms and the Dispute Resolution Policy are coming).
 * It says so plainly and points people to the team; replace it with the
 * owner's text, word for word, when it arrives.
 */
export function PolicyPending({ title, about, children }: { title: string; about: string; children?: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <p className="eyebrow">{siteConfig.name}</p>
      <h1 className="mt-2 text-3xl font-bold sm:text-4xl">{title}</h1>
      <p className="mt-4 text-muted-foreground">
        This page is being finalised: our {about} will be published here soon. Until then, if you have a question, call or WhatsApp the OCHWORLD
        team on{" "}
        <a href={`tel:${siteConfig.phone}`} className="font-semibold text-primary-ink underline">
          {siteConfig.phoneDisplay}
        </a>
        .
      </p>
      <p className="mt-4 text-sm text-muted-foreground">
        How we handle your information is set out in our{" "}
        <Link href="/privacy" className="font-semibold text-primary-ink underline">
          Privacy Notice
        </Link>
        , and common questions are answered in the{" "}
        <Link href="/help" className="font-semibold text-primary-ink underline">
          Help Center
        </Link>
        .
      </p>
      {children}
    </main>
  );
}
