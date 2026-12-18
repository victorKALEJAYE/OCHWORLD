import type { Metadata } from "next";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { LocationSettings } from "@/frontend/components/location/location-settings";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { getAreas } from "@/backend/discovery/queries";
import { getChosenArea } from "@/backend/discovery/service";

export const metadata: Metadata = { title: "Account settings" };

/** Account settings: location and recommendations (owner, 18 Dec 2026). */
export default async function AccountSettingsPage() {
  const account = await requireOnboardedAccount("/dashboard/account");
  const [areas, chosen] = await Promise.all([getAreas().catch(() => []), getChosenArea()]);

  return (
    <>
      <DashboardPageHeader title="Account settings" description={account.email ? `Signed in as ${account.email}.` : undefined} />
      <section className="panel max-w-2xl space-y-4 p-5 sm:p-6" aria-labelledby="location-heading">
        <div>
          <h2 id="location-heading" className="text-lg font-bold">
            Location and recommendations
          </h2>
          <p className="text-sm text-muted-foreground">
            Location is optional. It only changes which homes come first, never what you can see. We keep the name of the nearest area, never
            your exact location.
          </p>
        </div>
        <LocationSettings choice={account.locationChoice} areas={areas.map(({ slug, name }) => ({ slug, name }))} current={chosen?.slug ?? null} />
      </section>
    </>
  );
}
