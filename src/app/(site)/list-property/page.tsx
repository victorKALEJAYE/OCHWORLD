import type { Metadata } from "next";
import Link from "next/link";
import { getHeaderAccount } from "@/backend/auth/account";
import { Button } from "@/frontend/components/ui/button";

export const metadata: Metadata = {
  title: "List a property",
  description: "Agents, developers and landlords: list homes and commercial property in Abuja on OCHWORLD.",
};

const steps = [
  { title: "Create your landlord account", text: "Set up your profile in a few minutes. It's free to get started." },
  { title: "Add your property", text: "Share the price, district and details people need, with at least 5 photos." },
  { title: "Follow your inspections", text: "People book a visit online, an OCHWORLD property assistant shows the property, and you see every booking in your dashboard." },
];

/**
 * Entry point for private landlords. Registration happens here because
 * listing requires an account; browsing never does.
 */
export default async function ListPropertyPage() {
  // Someone who already lists here goes straight to adding a property.
  const canList = Boolean((await getHeaderAccount())?.organizations.length);
  return (
    <>
      <main className="mx-auto max-w-content px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <p className="eyebrow">For landlords</p>
          <h1 className="mt-2 text-4xl font-bold sm:text-5xl">Rent or sell your property on OCHWORLD</h1>
          <p className="mt-4 text-lg text-muted-foreground">
            Reach people looking for homes, offices and land across Abuja. Manage your listings and follow every inspection in one place.
          </p>
        </div>

        <ol className="mt-12 grid gap-4 md:grid-cols-3">
          {steps.map((step, i) => (
            <li key={step.title} className="rounded-lg border p-6">
              <span className="grid size-9 place-items-center rounded-full bg-primary font-display font-bold text-primary-foreground">
                {i + 1}
              </span>
              <h2 className="mt-4 font-display text-lg font-bold">{step.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          {canList ? (
            <>
              <Button asChild size="lg">
                <Link href="/dashboard/listings/new">Add a property</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/dashboard/listings">Your listings</Link>
              </Button>
            </>
          ) : (
            <>
              <Button asChild size="lg">
                <Link href="/sign-up?type=landlord">Create a landlord account</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/sign-up?type=agent">I manage properties for clients</Link>
              </Button>
            </>
          )}
        </div>
      </main>
    </>
  );
}
