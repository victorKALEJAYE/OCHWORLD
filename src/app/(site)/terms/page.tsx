import type { Metadata } from "next";
import { mapsEmbedKey } from "@/backend/integrations/google-embed";
import { PolicyPending } from "@/frontend/components/layout/policy-pending";

export const metadata: Metadata = { title: "Terms & Conditions" };

const link = "font-semibold text-primary-ink underline";

// Owner, 21 Dec 2026: the owner will send the terms; put them here word for word.
// Keep the Google Maps part with them: Google's terms require it while the booking form can show its map.
export default function TermsPage() {
  return (
    <PolicyPending title="Terms & Conditions" about="terms and conditions">
      {mapsEmbedKey() && (
        <section className="mt-8 border-t pt-6">
          <h2 className="text-xl font-bold">Google Maps</h2>
          <p className="mt-2 text-muted-foreground">
            Our booking form includes Google Maps features and content. Your use of them is subject to the{" "}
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
    </PolicyPending>
  );
}
