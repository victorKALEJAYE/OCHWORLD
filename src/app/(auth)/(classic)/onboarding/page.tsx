import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingForm } from "@/frontend/components/auth/onboarding-form";
import { requireAccount } from "@/backend/auth/account";
import { getLandingPath } from "@/backend/auth/landing";
import { requestedPath } from "@/shared/auth/landing";
import { ONBOARDING_ACCOUNT_TYPES, type OnboardingAccountType } from "@/shared/validation/onboarding";

export const metadata: Metadata = { title: "Set up your account" };

type Props = { searchParams: Promise<{ type?: string; next?: string }> };

/**
 * Every new account passes through here once (email and Google alike),
 * because OAuth sign-ups never see the sign-up form's account-type choice.
 */
export default async function OnboardingPage({ searchParams }: Props) {
  const account = await requireAccount("/onboarding");
  const { type, next } = await searchParams;
  if (account.onboarded) redirect(await getLandingPath(account, next));

  const defaultType = ONBOARDING_ACCOUNT_TYPES.includes(type as OnboardingAccountType)
    ? (type as OnboardingAccountType)
    : "seeker";

  return <OnboardingForm defaultType={defaultType} defaultName={account.name} next={requestedPath(next)} />;
}
