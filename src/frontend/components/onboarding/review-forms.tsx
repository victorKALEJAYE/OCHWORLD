"use client";

import { useActionState, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { FormAlert } from "@/frontend/components/auth/form-alert";
import { FormField } from "@/frontend/components/auth/form-field";
import { Button } from "@/frontend/components/ui/button";
import { fieldClasses, Input } from "@/frontend/components/ui/input";
import { reviewVerification, saveOnboardingSettings, type StepState } from "@/backend/onboarding/actions";
import type { OnboardingSettings } from "@/shared/onboarding/types";
import { cn } from "@/shared/utils";

/** Approve, or reject with a reason the account will see. */
export function ReviewDecision({ requestId, name }: { requestId: string; name: string }) {
  const [state, action, pending] = useActionState<StepState, FormData>(reviewVerification, { status: "idle" });
  const [rejecting, setRejecting] = useState(false);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};

  if (state.status === "saved") return <FormAlert state={{ type: "success", message: state.message }} />;

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      {state.status === "error" && <FormAlert state={{ type: "error", message: state.message }} />}
      {rejecting && (
        <FormField id={`reason-${requestId}`} label="Reason (the account sees this)" error={errors.reason}>
          <textarea
            id={`reason-${requestId}`}
            name="reason"
            rows={2}
            maxLength={500}
            required
            placeholder="e.g. The ID photo is too blurry to read. Please upload a clearer photo."
            className={cn(fieldClasses, "h-auto py-2.5")}
          />
        </FormField>
      )}
      <div className="flex flex-wrap gap-2">
        {!rejecting ? (
          <>
            <Button type="submit" name="decision" value="approve" size="sm" disabled={pending} aria-label={`Approve ${name}`}>
              {pending ? <Loader2 className="animate-spin" /> : <Check />} Approve
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setRejecting(true)}>
              <X /> Reject…
            </Button>
          </>
        ) : (
          <>
            <Button type="submit" name="decision" value="reject" variant="destructive" size="sm" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <X />} Reject with this reason
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

/** The two onboarding settings: unverified publish limit and approval length. */
export function OnboardingSettingsForm({ settings }: { settings: OnboardingSettings }) {
  const [state, action, pending] = useActionState<StepState, FormData>(saveOnboardingSettings, { status: "idle" });
  return (
    <form action={action} className="space-y-4">
      {state.status !== "idle" && (
        <FormAlert state={{ type: state.status === "saved" ? "success" : "error", message: state.message }} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="unverified_listing_limit" label="Published listings before verification" hint="0 means unverified accounts can only save drafts.">
          <Input id="unverified_listing_limit" name="unverified_listing_limit" type="number" min={0} max={1000} defaultValue={settings.unverifiedListingLimit} required />
        </FormField>
        <FormField id="verification_valid_months" label="Approval lasts (months)" hint="After this, accounts send current documents again.">
          <Input id="verification_valid_months" name="verification_valid_months" type="number" min={1} max={120} defaultValue={settings.verificationValidMonths} required />
        </FormField>
      </div>
      <Button type="submit" size="sm" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />} Save settings
      </Button>
    </form>
  );
}
