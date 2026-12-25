"use client";

import { useActionState, useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { FormAlert } from "@/frontend/components/auth/form-alert";
import { FormField } from "@/frontend/components/auth/form-field";
import { Button } from "@/frontend/components/ui/button";
import { fieldClasses, Input } from "@/frontend/components/ui/input";
import { Select } from "@/frontend/components/ui/select";
import { saveOrganizationProfile, type StepState } from "@/backend/onboarding/actions";
import { RELATIONSHIP_LABELS, type OrgOnboarding } from "@/shared/onboarding/types";
import { cn } from "@/shared/utils";

/** Fields kept in session storage while half-typed. ID and CAC numbers never are. */
const DRAFT_FIELDS = ["phone", "address", "email", "about", "landlordRelationship"] as const;

/**
 * The profile step. Saves once, on "Save and continue" (one server write per
 * step). A half-typed form survives a reload through session storage, which
 * is cleared after a successful save.
 */
export function ProfileForm({ org, readOnly }: { org: OrgOnboarding; readOnly?: boolean }) {
  const [state, action, pending] = useActionState<StepState, FormData>(saveOrganizationProfile, { status: "idle" });
  const formRef = useRef<HTMLFormElement>(null);
  const draftKey = `och-profile-draft:${org.organizationId}`;
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const landlord = org.type === "landlord";

  // Restore a draft once, then keep it up to date as the person types.
  useEffect(() => {
    const form = formRef.current;
    if (!form || readOnly) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? "{}") as Record<string, string>;
      for (const name of DRAFT_FIELDS) {
        const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
        if (el && typeof saved[name] === "string" && saved[name]) {
          el.value = saved[name];
          // <Select> shows its value on a button, so tell it.
          if (el instanceof HTMLSelectElement) el.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    } catch {
      /* ignore a broken draft */
    }
    const save = () => {
      const data = Object.fromEntries(
        DRAFT_FIELDS.map((n) => [n, (form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? ""])
      );
      sessionStorage.setItem(draftKey, JSON.stringify(data));
    };
    form.addEventListener("input", save);
    return () => form.removeEventListener("input", save);
  }, [draftKey, readOnly]);

  useEffect(() => {
    if (state.status === "saved") sessionStorage.removeItem(draftKey);
  }, [state, draftKey]);

  return (
    <form ref={formRef} action={action} className="space-y-5">
      <input type="hidden" name="organizationId" value={org.organizationId} />
      {state.status !== "idle" && (
        <FormAlert state={{ type: state.status === "saved" ? "success" : "error", message: state.message }} />
      )}

      <fieldset disabled={readOnly || pending} className="grid gap-5 sm:grid-cols-2">
        <FormField
          id="phone"
          label={landlord ? "Phone number" : "Business phone"}
          error={errors.phone}
          hint={landlord ? "Only the OCHWORLD team sees this." : "Shown on your listings."}
        >
          <Input id="phone" name="phone" type="tel" autoComplete="tel" defaultValue={org.phone} placeholder="0803 123 4567" required />
        </FormField>

        {landlord ? (
          <FormField id="landlordRelationship" label="How do you hold the property?" error={errors.landlordRelationship}>
            <Select id="landlordRelationship" name="landlordRelationship" defaultValue={org.landlordRelationship ?? ""} required>
              <option value="" disabled>
                Choose one
              </option>
              {Object.entries(RELATIONSHIP_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
        ) : (
          <FormField id="email" label="Business email" error={errors.email}>
            <Input id="email" name="email" type="email" autoComplete="email" defaultValue={org.email} required />
          </FormField>
        )}

        <FormField
          id="address"
          label={landlord ? "Your address" : "Office address"}
          error={errors.address}
          className="sm:col-span-2"
          hint={landlord ? "Only the OCHWORLD team sees this." : undefined}
        >
          <Input id="address" name="address" autoComplete="street-address" defaultValue={org.address} placeholder="House number, street, district" required />
        </FormField>

        {!landlord && (
          <>
            <FormField
              id="cacNumber"
              label="CAC number (optional for now)"
              error={errors.cacNumber}
              hint="As on your certificate, e.g. RC123456 or BN1234567."
            >
              <Input id="cacNumber" name="cacNumber" defaultValue={org.cacNumber} autoComplete="off" />
            </FormField>
            <FormField id="about" label="About your company (optional)" error={errors.about} className="sm:col-span-2">
              <textarea
                id="about"
                name="about"
                rows={3}
                maxLength={2000}
                defaultValue={org.about}
                className={cn(fieldClasses, "h-auto py-2.5")}
              />
            </FormField>
          </>
        )}
      </fieldset>

      {!readOnly && (
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {org.profileCompletedAt ? "Save changes" : "Save and continue"}
        </Button>
      )}
    </form>
  );
}
