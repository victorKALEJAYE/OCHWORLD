import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { RankingSettingsFormView } from "@/frontend/components/ranking/ranking-settings-form";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { getRankingSettingsForTeam } from "@/backend/discovery/queries";
import type { RankingSettingsView } from "@/shared/ranking/settings";

export const metadata: Metadata = { title: "Ranking settings" };

/**
 * How the homepage rows and "Best match" search order listings. Sponsored
 * listings are separate and never use these settings (ADR-0003).
 */
export default async function RankingSettingsPage() {
  const account = await requireOnboardedAccount("/dashboard/operations/ranking");
  if (!account.isPlatformAdmin) notFound();

  let settings: RankingSettingsView | null = null;
  let failed = false;
  try {
    settings = await getRankingSettingsForTeam();
  } catch (error) {
    console.error(error);
    failed = true;
  }

  return (
    <>
      <DashboardPageHeader
        eyebrow="Operations"
        title="Ranking settings"
        description="How the homepage's Featured and Homes for Rent rows and the “Best match” search order listings. Sponsored spots are separate and paid ads never change these scores."
      />
      {failed ? (
        <ErrorState className="bg-background" />
      ) : !settings ? (
        <EmptyState icon={SlidersHorizontal} title="Ranking isn't set up in this database" description="Migration 18 hasn't been applied yet." />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Version {settings.version}
            {settings.updatedAt &&
              `, last changed ${new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(settings.updatedAt))}`}
            . Each save makes a new version, and the version is recorded with search results so changes can be compared.
          </p>
          <RankingSettingsFormView key={settings.version} values={settings.values} />
        </div>
      )}
    </>
  );
}
