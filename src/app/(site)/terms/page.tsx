import type { Metadata } from "next";
import { PolicyPending } from "@/frontend/components/layout/policy-pending";

export const metadata: Metadata = { title: "Terms & Conditions" };

// Owner, 21 Dec 2026: the owner will send the terms; put them here word for word.
export default function TermsPage() {
  return <PolicyPending title="Terms & Conditions" about="terms and conditions" />;
}
