"use client";

import { useActionState } from "react";
import { Loader2, Send } from "lucide-react";
import { FormAlert } from "@/frontend/components/auth/form-alert";
import { Button } from "@/frontend/components/ui/button";
import { submitVerification, type StepState } from "@/backend/onboarding/actions";

/** "Send for review": one write that sends the profile and every unsent document. */
export function SubmitVerification({ organizationId, ready }: { organizationId: string; ready: boolean }) {
  const [state, action, pending] = useActionState<StepState, FormData>(submitVerification, { status: "idle" });
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="organizationId" value={organizationId} />
      {state.status !== "idle" && (
        <FormAlert state={{ type: state.status === "saved" ? "success" : "error", message: state.message }} />
      )}
      <Button type="submit" disabled={!ready || pending}>
        {pending ? <Loader2 className="animate-spin" /> : <Send />}
        Send for review
      </Button>
      {!ready && <p className="text-xs text-muted-foreground">Finish your profile and add every document above first.</p>}
    </form>
  );
}
