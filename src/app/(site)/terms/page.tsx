import type { Metadata } from "next";
import { mapsBrowserKey, mapsEmbedKey } from "@/backend/integrations/google-embed";
import { LegalDocument } from "@/frontend/components/layout/legal-document";
import { TERMS } from "@/shared/content/legal/terms";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description: "The terms for using OCHWORLD, for buyers, sellers, landlords, tenants, agents and property owners.",
};

const link = "font-semibold text-primary-ink underline";

export default function TermsPage() {
  return (
    <LegalDocument doc={TERMS}>
      {/* Google's terms require this while the booking form can show its map. */}
      {(mapsEmbedKey() || mapsBrowserKey()) && (
        <section className="mt-10 border-t pt-6">
          <h2 className="text-xl font-bold">Google Maps</h2>
          <p className="mt-2 text-muted-foreground">
            Our website includes Google Maps features and content. Your use of them is subject to the{" "}
            <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener noreferrer" className={link}>
              Google Maps/Google Earth Additional Terms of Service
            </a>{" "}
            and the{" "}
            <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className={link}>
              Google Privacy Policy
            </a>
            .
          </p>
        </section>
      )}
    </LegalDocument>
  );
}
