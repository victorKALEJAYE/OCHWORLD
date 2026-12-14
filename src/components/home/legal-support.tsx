import Link from "next/link";
import { FileText, ScanSearch, ShieldCheck } from "lucide-react";
import { titleCheckHref } from "@/config/site";
import { cn } from "@/shared/utils";
import { HomeSection } from "@/components/home/section-frame";

// Legal & property support (tablet and up)

const SUPPORT = [
  {
    href: titleCheckHref,
    icon: ShieldCheck,
    title: "C of O & AGIS Title Check",
    text: "A property lawyer checks the land registry records, survey and seller's right to sell before you pay.",
    cta: "Verify Title",
    dark: true,
  },
  {
    href: "/legal-services/documentation",
    icon: FileText,
    title: "Tenancy & Deed Drafting",
    text: "Deeds of assignment, tenancy agreements, powers of attorney and contracts of sale, drafted or reviewed.",
    cta: "Consult a Lawyer",
  },
  {
    href: "/legal-services/property-inspection",
    icon: ScanSearch,
    title: "Property Inspection",
    text: "Have the property inspected before you pay a deposit or move in.",
    cta: "How it works",
  },
];

export function LegalSupport() {
  return (
    <HomeSection eyebrow="Legal help" title="Legal & Property Support" href="/legal-services" linkLabel="All legal services" className="hidden md:block">
      <ul className="grid grid-cols-3 gap-5">
        {SUPPORT.map(({ href, icon: Icon, title, text, cta, dark }) => (
          <li key={title}>
            <Link
              href={href}
              className={cn(
                "flex h-full flex-col rounded-2xl p-5 shadow-card transition-colors",
                dark ? "bg-black text-white" : "panel hover:border-primary"
              )}
            >
              <Icon className={cn("size-6", dark ? "text-brand-gold" : "text-primary-ink")} aria-hidden="true" />
              <span className="mt-3 font-display text-lg font-bold">{title}</span>
              <span className={cn("mt-1 flex-1 text-sm", dark ? "text-white/75" : "text-muted-foreground")}>{text}</span>
              <span
                className={cn(
                  "mt-4 inline-flex w-fit rounded-full px-4 py-1.5 text-xs font-bold",
                  dark ? "bg-primary text-primary-foreground" : "border bg-card"
                )}
              >
                {cta}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}
