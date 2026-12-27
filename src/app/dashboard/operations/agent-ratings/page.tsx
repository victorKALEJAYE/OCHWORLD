import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Star } from "lucide-react";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { Stars } from "@/frontend/components/inspections/rate-agent";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { getAgentRatings } from "@/backend/inspections/queries";
import { formatDate, pluralize } from "@/shared/format";
import type { AgentRating } from "@/shared/inspections/types";

export const metadata: Metadata = { title: "Agent ratings" };

/** What customers said about OCHWORLD's agents. Platform admins only (RLS): agents never see it. */
export default async function AgentRatingsPage() {
  const account = await requireOnboardedAccount("/dashboard/operations/agent-ratings");
  if (!account.isPlatformAdmin) notFound();
  const ratings = await getAgentRatings().catch((error) => {
    console.error(error);
    return null;
  });

  const byAgent = new Map<string, AgentRating[]>();
  for (const r of ratings ?? []) byAgent.set(r.agent, [...(byAgent.get(r.agent) ?? []), r]);
  const average = (list: AgentRating[]) => list.reduce((sum, r) => sum + r.stars, 0) / list.length;

  return (
    <>
      <DashboardPageHeader
        eyebrow="Operations"
        title="Agent ratings"
        description="Stars and comments from customers after their inspections. Only the OCHWORLD team can see this page."
      />
      {!ratings ? (
        <ErrorState className="bg-background" />
      ) : ratings.length === 0 ? (
        <EmptyState icon={Star} title="No ratings yet" description="Customers can rate their agent once an inspection has ended." className="bg-background" />
      ) : (
        <div className="space-y-6">
          {[...byAgent].map(([agent, list]) => (
            <section key={agent} className="panel space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="text-lg font-bold">{agent}</h2>
                <Stars stars={average(list)} />
                <span className="text-sm text-muted-foreground">
                  {average(list).toFixed(1)} from {pluralize(list.length, "rating")}
                </span>
              </div>
              <ul className="divide-y text-sm">
                {list.map((r) => (
                  <li key={r.bookingId} className="space-y-1 py-3">
                    <p className="flex flex-wrap items-center gap-2">
                      <Stars stars={r.stars} />
                      <Link href={`/dashboard/inspections/${r.bookingId}`} className="font-semibold underline">
                        {r.reference}
                      </Link>
                      <span className="text-muted-foreground">{formatDate(r.createdAt)}</span>
                    </p>
                    {r.comment && <p>{r.comment}</p>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
