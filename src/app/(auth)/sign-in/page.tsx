import type { Metadata } from "next";
import { getSocialProviders } from "@/backend/auth/providers";
import { AuthShell } from "@/frontend/components/auth/auth-shell";
import { SignInForm } from "@/frontend/components/auth/sign-in-form";
import { safeNextPath } from "@/shared/validation/auth";

export const metadata: Metadata = { title: "Sign in" };

const errorMessages: Record<string, string> = {
  auth: "We couldn't finish signing you in. Please try again.",
  expired: "That link has expired. Request a new one.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const [{ next, error }, providers] = await Promise.all([searchParams, getSocialProviders()]);
  return (
    <AuthShell lead="Welcome" accent="back" subtitle="Sign in to save homes and manage your enquiries.">
      <SignInForm providers={providers} next={safeNextPath(next)} initialError={error ? errorMessages[error] ?? errorMessages.auth : undefined} />
    </AuthShell>
  );
}
