import type { Metadata } from "next";
import { getSocialProviders } from "@/backend/auth/providers";
import { SignUpForm } from "@/frontend/components/auth/sign-up-form";
import { safeNextPath } from "@/shared/validation/auth";

export const metadata: Metadata = { title: "Create account" };

type Props = { searchParams: Promise<{ type?: string; next?: string }> };

/**
 * `?type=agent` preselects agency onboarding; `?type=landlord` preselects
 * landlord onboarding while using the shared professional signup form.
 * `?next=/invite/...` returns invited teammates to their invitation instead of onboarding.
 */
export default async function SignUpPage({ searchParams }: Props) {
  const [{ type, next }, providers] = await Promise.all([searchParams, getSocialProviders()]);
  const isProfessional = type === "agent" || type === "landlord";
  return (
    <SignUpForm
      providers={providers}
      defaultAccountType={isProfessional ? "agent" : "seeker"}
      defaultOrganizationType={type === "landlord" ? "landlord" : "agency"}
      next={next ? safeNextPath(next) : undefined}
    />
  );
}
