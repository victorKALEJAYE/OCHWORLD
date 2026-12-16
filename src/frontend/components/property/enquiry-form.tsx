"use client";

import { useActionState, useEffect } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { FormAlert } from "@/frontend/components/auth/form-alert";
import { FormField } from "@/frontend/components/auth/form-field";
import { Button } from "@/frontend/components/ui/button";
import { Input, fieldClasses } from "@/frontend/components/ui/input";
import { sendEnquiry, type EnquiryState } from "@/backend/properties/actions";
import { noteAction, searchOutcomeFor } from "@/frontend/client/preferences";
import { recordSearchOutcome } from "@/backend/discovery/actions";
import { reportSponsoredEnquiry } from "@/frontend/client/ads";
import { recordAdEvents } from "@/backend/ads/actions";
import { cn } from "@/shared/utils";

type EnquiryFormProps = {
  propertyId: string;
  propertyTitle: string;
  /** Pre-filled for signed-in users. */
  defaultName?: string;
  defaultEmail?: string;
};

/**
 * Contact form on the property page. Guests can use it without an account.
 * Validation runs again on the server (shared/validation/enquiry.ts) and the
 * database rejects enquiries on listings that aren't published.
 */
export function EnquiryForm({ propertyId, propertyTitle, defaultName, defaultEmail }: EnquiryFormProps) {
  const [state, formAction, pending] = useActionState<EnquiryState, FormData>(sendEnquiry, { status: "idle" });

  // A sent enquiry teaches this browser's taste and, if the listing came from
  // the last search, counts as that search's outcome.
  const sent = state.status === "success";
  useEffect(() => {
    if (!sent) return;
    noteAction(propertyId, "enquiry");
    const outcome = searchOutcomeFor(propertyId, "enquiry");
    if (outcome) void recordSearchOutcome(outcome).catch(() => undefined);
    // Reached through a "Sponsored" card in the last 7 days: credit that ad.
    reportSponsoredEnquiry(propertyId, recordAdEvents);
  }, [sent, propertyId]);

  if (state.status === "success") {
    return (
      <div role="status" className="flex flex-col items-center gap-2 rounded-md border px-4 py-8 text-center">
        <CheckCircle2 className="size-8 text-success" aria-hidden="true" />
        <p className="font-semibold">Message sent</p>
        <p className="text-sm text-muted-foreground">The agent will reply to you by email or phone.</p>
      </div>
    );
  }

  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="propertyId" value={propertyId} />
      {/* Honeypot for spam bots: hidden from people and screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Company <input type="text" name="company" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {state.status === "error" && <FormAlert state={{ type: "error", message: state.message }} />}

      <FormField id="enq-name" label="Name" error={errors.name}>
        <Input id="enq-name" name="name" autoComplete="name" defaultValue={defaultName} aria-invalid={!!errors.name} required />
      </FormField>
      <FormField id="enq-email" label="Email" error={errors.email}>
        <Input
          id="enq-email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={defaultEmail}
          aria-invalid={!!errors.email}
          required
        />
      </FormField>
      <FormField id="enq-phone" label="Phone (optional)" error={errors.phone}>
        <Input id="enq-phone" name="phone" type="tel" autoComplete="tel" placeholder="0803 000 0000" aria-invalid={!!errors.phone} />
      </FormField>
      <FormField id="enq-message" label="Message" error={errors.message}>
        <textarea
          id="enq-message"
          name="message"
          rows={4}
          required
          defaultValue={`Hello, I'm interested in "${propertyTitle}". Is it still available?`}
          aria-invalid={!!errors.message}
          className={cn(fieldClasses, "h-auto resize-y py-2.5")}
        />
      </FormField>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        {pending ? "Sending…" : "Send enquiry"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">Your details are shared only with this agent.</p>
    </form>
  );
}
