import type { Account } from "@/backend/auth/account";
import { isInspectionAssistant } from "@/backend/transport/queries";
import { landingPath } from "@/shared/auth/landing";

/** Where this signed-in person goes next. Roles come from the database, never from user metadata. */
export async function getLandingPath(account: Account, next?: string | null): Promise<string> {
  const isMember = account.memberships.length > 0;
  return landingPath(
    {
      onboarded: account.onboarded,
      isPlatformAdmin: account.isPlatformAdmin,
      isMember,
      isAssistant: !account.isPlatformAdmin && !isMember && (await isInspectionAssistant(account.userId)),
    },
    next
  );
}
