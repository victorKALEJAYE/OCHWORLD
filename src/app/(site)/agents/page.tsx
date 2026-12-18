import type { Metadata } from "next";
import { Users } from "lucide-react";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { OrganizationList } from "@/frontend/components/directory/organization-list";
import { getOrganizations } from "@/backend/properties/queries";
import type { OrganizationSummary } from "@/shared/properties/types";

export const metadata: Metadata = {
  title: "Agents and landlords",
  description: "Property managers, developers and owners listing property on OCHWORLD.",
};

export default async function AgentsPage() {
  let organizations: OrganizationSummary[] | null = null;
  try {
    organizations = await getOrganizations();
  } catch (error) {
    console.error(error);
  }

  return (
    <>
      <main className="mx-auto max-w-content px-4 py-10 sm:px-6">
        <p className="eyebrow">Agents</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Agents and landlords</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          The property managers, developers and owners listing property on OCHWORLD.
        </p>
        <div className="mt-10">
          {!organizations ? (
            <ErrorState />
          ) : organizations.length === 0 ? (
            <EmptyState icon={Users} title="No agents yet" description="Property managers appear here once they join." />
          ) : (
            <OrganizationList organizations={organizations} />
          )}
        </div>
      </main>
    </>
  );
}
