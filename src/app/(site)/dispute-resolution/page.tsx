import type { Metadata } from "next";
import { PolicyPending } from "@/frontend/components/layout/policy-pending";

export const metadata: Metadata = { title: "Dispute Resolution Policy" };

// Owner, 21 Dec 2026: waiting for the owner's text; put it here word for word.
export default function DisputeResolutionPage() {
  return <PolicyPending title="Dispute Resolution Policy" about="dispute resolution policy" />;
}
