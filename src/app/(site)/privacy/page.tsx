import type { Metadata } from "next";
import { LegalDocument } from "@/frontend/components/layout/legal-document";
import { PRIVACY_NOTICE } from "@/shared/content/legal/privacy-notice";

export const metadata: Metadata = {
  title: "Privacy Notice",
  description: "What OCHWORLD collects, why, who sees it and how long we keep it.",
};

/** The owner's Privacy Notice, word for word and nothing else (owner, 29 Dec 2026). */
export default function PrivacyPage() {
  return <LegalDocument doc={PRIVACY_NOTICE} />;
}
