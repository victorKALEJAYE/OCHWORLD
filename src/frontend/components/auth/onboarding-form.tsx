"use client";

import { useActionState, useState } from "react";
import { Briefcase, Building, Home, KeyRound, Loader2 } from "lucide-react";
import { FormAlert } from "@/frontend/components/auth/form-alert";
import { FormField } from "@/frontend/components/auth/form-field";
import { Button } from "@/frontend/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/frontend/components/ui/card";
import { Input } from "@/frontend/components/ui/input";
import { completeOnboarding, type OnboardingState } from "@/backend/auth/actions";
import type { OnboardingAccountType } from "@/shared/validation/onboarding";
import { cn } from "@/shared/utils";

/**
 * Owner, 18 Dec 2026: people listing property choose "I own the properties"
 * (stored as a landlord account) or "I manage properties for owners" (a
 * Property Manager; stored as `agency`). Developer accounts still work but are
 * only offered when a link asks for one (`?type=developer`).
 */
const options: { value: OnboardingAccountType; label: string; text: string; Icon: typeof Home }[] = [
  { value: "seeker", label: "Looking for a property", text: "Buy, rent or save homes", Icon: Home },
  { value: "landlord", label: "I own the properties", text: "Rent out or sell property that is yours", Icon: KeyRound },
  { value: "agency", label: "I manage properties for owners", text: "Property Manager: list for owners, add your agents", Icon: Briefcase },
  { value: "developer", label: "Developer", text: "Market new developments", Icon: Building },
];

const nameLabel: Record<Exclude<OnboardingAccountType, "seeker">, string> = {
  agency: "Business name",
  landlord: "Your name or company name",
  developer: "Company name",
};

export function OnboardingForm({
  defaultType = "seeker",
  defaultName,
  next,
}: {
  defaultType?: OnboardingAccountType;
  defaultName?: string;
  /** The page to go back to afterwards, e.g. a booking just made. */
  next?: string;
}) {
  const [type, setType] = useState<OnboardingAccountType>(defaultType);
  const [state, formAction, pending] = useActionState<OnboardingState, FormData>(completeOnboarding, {
    status: "idle",
  });
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const professional = type !== "seeker";

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle as="h1">One last step</CardTitle>
        <CardDescription>Tell us how you&apos;ll use OCHWORLD so we can set up your account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-6">
          {next && <input type="hidden" name="next" value={next} />}
          {state.status === "error" && <FormAlert state={{ type: "error", message: state.message }} />}

          <fieldset className="grid gap-3">
            <legend className="sr-only">Account type</legend>
            {options.filter((o) => o.value !== "developer" || defaultType === "developer").map(({ value, label, text, Icon }) => (
              <label
                key={value}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors",
                  "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  type === value ? "border-primary bg-primary/10" : "border-input hover:bg-muted"
                )}
              >
                <input
                  type="radio"
                  name="accountType"
                  value={value}
                  checked={type === value}
                  onChange={() => setType(value)}
                  className="sr-only"
                />
                <Icon className={cn("mt-0.5 size-5 shrink-0", type === value ? "text-primary" : "text-muted-foreground")} />
                <span>
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block text-xs text-muted-foreground">{text}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {professional && (
            <div className="space-y-5">
              <FormField id="organizationName" label={nameLabel[type]} error={errors.organizationName}>
                <Input
                  id="organizationName"
                  name="organizationName"
                  defaultValue={type === "landlord" ? defaultName : undefined}
                  aria-invalid={!!errors.organizationName}
                  required
                />
              </FormField>
              <FormField
                id="organizationPhone"
                label="Business phone (optional)"
                error={errors.organizationPhone}
                hint={type === "landlord" ? "Never shown publicly. Tenants contact you through enquiries." : "Shown on your listings."}
              >
                <Input
                  id="organizationPhone"
                  name="organizationPhone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="0803 000 0000"
                  aria-invalid={!!errors.organizationPhone}
                />
              </FormField>
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {pending ? "Setting up…" : "Continue"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
