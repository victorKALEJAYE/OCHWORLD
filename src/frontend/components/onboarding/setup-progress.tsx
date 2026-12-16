import { Check } from "lucide-react";
import { Badge } from "@/frontend/components/ui/badge";
import { verificationState, type OrgOnboarding } from "@/shared/onboarding/types";
import { cn } from "@/shared/utils";

export type SetupStep = { key: string; label: string; done: boolean; href: string };

/** Account → Profile → Verification → Team: where this organization is. */
export function setupSteps(org: OrgOnboarding): SetupStep[] {
  const state = verificationState(org);
  const steps: SetupStep[] = [
    { key: "account", label: "Account", done: true, href: "#profile" },
    { key: "profile", label: "Profile", done: Boolean(org.profileCompletedAt), href: "#profile" },
    { key: "verification", label: "Verification", done: state === "approved" || state === "submitted", href: "#verification" },
  ];
  if (org.type !== "landlord") steps.push({ key: "team", label: "Team", done: false, href: "#team" });
  return steps;
}

export function SetupProgress({ steps }: { steps: SetupStep[] }) {
  const current = steps.findIndex((s) => !s.done);
  return (
    <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Setup progress">
      {steps.map((s, i) => (
        <li key={s.key}>
          <a href={s.href} className="group block" aria-current={i === current ? "step" : undefined}>
            <span
              aria-hidden="true"
              className={cn("block h-1.5 rounded-full", s.done ? "bg-primary" : i === current ? "bg-black" : "bg-muted")}
            />
            <span className="mt-2 flex items-center gap-1.5 text-xs font-semibold sm:text-sm">
              {s.done ? (
                <Check className="size-4 text-primary-ink" aria-hidden="true" />
              ) : (
                <span className="grid size-4 place-items-center rounded-full border text-[10px]">{i + 1}</span>
              )}
              <span className={cn(!s.done && i !== current && "text-muted-foreground")}>{s.label}</span>
              <span className="sr-only">{s.done ? " (done)" : i === current ? " (current step)" : ""}</span>
            </span>
          </a>
        </li>
      ))}
    </ol>
  );
}

const STATE_BADGE = {
  not_started: { label: "Not verified", variant: "neutral" },
  submitted: { label: "Under review", variant: "outline" },
  approved: { label: "Verified", variant: "success" },
  rejected: { label: "Changes needed", variant: "neutral" },
  expired: { label: "Verification expired", variant: "neutral" },
} as const;

export function VerificationBadge({ org, className }: { org: Pick<OrgOnboarding, "verificationStatus" | "expired">; className?: string }) {
  const s = STATE_BADGE[verificationState(org)];
  return (
    <Badge variant={s.variant} className={className}>
      {s.label}
    </Badge>
  );
}
