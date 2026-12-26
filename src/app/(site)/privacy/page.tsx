import type { Metadata } from "next";
import { mapsEmbedKey } from "@/backend/integrations/google-embed";
import Link from "next/link";
import { siteConfig } from "@/shared/config/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What OCHWORLD collects, why, who sees it and how long we keep it.",
};

const UPDATED = "21 December 2026";

/**
 * Plain-language privacy notice. Every statement here must match what the
 * code and database actually do (AGENTS.md: keep claims on the site true).
 * When a data flow changes, update this page in the same change.
 */
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <p className="eyebrow">Privacy</p>
      <h1 className="mt-2 text-3xl font-bold sm:text-4xl">How OCHWORLD handles your information</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated {UPDATED}</p>

      <div className="mt-8 space-y-8 text-[0.95rem] leading-relaxed [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_li]:mt-1 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
        <section>
          <p>
            OCHWORLD is a property marketplace for Abuja. You can browse listings without an account. We collect only what we need to run the
            site, and we never sell your information.
          </p>
        </section>

        <section>
          <h2>What we collect, and why</h2>
          <ul>
            <li>
              <strong>Your account:</strong> your name, email address and phone number, so you can sign in, save homes and book inspections.
            </li>
            <li>
              <strong>Enquiries:</strong> your name, email, phone (if you give it) and message, so the property manager or owner can reply to you.
            </li>
            <li>
              <strong>Inspection bookings:</strong> the contact name and phone for the visit, the time, and the pickup point if you ask for
              transport, and any note you add for the visit (seen only by the OCHWORLD team and your property assistant). For a virtual
              inspection, our staff either video call you on WhatsApp at that number or add a call link (for example Google Meet or Zoom) to
              your booking and email it to you; the call itself runs on that service, and we don&apos;t record it.
            </li>
            <li>
              <strong>Legal service requests:</strong> your contact details and what you tell us about the property.
            </li>
            <li>
              <strong>Property managers and owners:</strong> business details, listings and photos, and the identity and ownership documents sent for
              verification.
            </li>
            <li>
              <strong>Homes you save:</strong> property managers and owners see how many people saved each of their listings, never who.
            </li>
            <li>
              <strong>Where a listed home is:</strong> a property manager or owner can place a pin on a map for each listing. Only their team and the
              OCHWORLD team see the exact pin. SnapMap shows visitors an approximate spot, 150 to 350 metres away, never the building itself.
            </li>
            <li>
              <strong>Payments:</strong> Paystack handles card and bank payments. We receive only the payment reference, the amount and whether
              it succeeded. We never see your card details.
            </li>
          </ul>
        </section>

        <section>
          <h2>What we learn from how the site is used</h2>
          <ul>
            <li>
              <strong>Recommendations:</strong> the kinds of homes you look at (area, type, price range) are kept in your browser to put
              similar homes first. If you are signed in, a summary is also saved with your account. &ldquo;Reset recommendations&rdquo; on the
              home page resets both.
            </li>
            <li>
              <strong>Your area:</strong> after you sign in we ask once whether you&apos;d like to use your location. Your browser only
              asks for it if you choose &ldquo;Enable Location&rdquo;. The nearest area is worked out in your browser and only its name is
              kept; your exact location is never sent to us or stored. Your answer (on or off, nothing else) is saved on your account so we
              don&apos;t ask again, and you can change it, pick an area by hand or reset recommendations under Account settings. With
              location on, the area is refreshed at most once per visit, and only if your browser already allows it.
            </li>
            <li>
              <strong>Searches:</strong> we don&apos;t record what you type. When a search leads to a click, a saved home or an enquiry, we
              record the filters used (for example &ldquo;2 bedrooms, Jabi&rdquo;) and the result&apos;s position, not who you are.
            </li>
            <li>
              <strong>Listing views and sponsored listings:</strong> to count views, clicks and enquiries we use a random number kept in your
              browser (for sponsored listings, a new one each day). It isn&apos;t linked to your name.
            </li>
          </ul>
        </section>

        <section id="cookies" className="scroll-mt-24">
          <h2>Cookies and browser storage</h2>
          <p>We use no advertising or tracking cookies from other companies. We use:</p>
          <ul>
            <li>sign-in cookies, to keep you signed in;</li>
            <li>
              <code>ow_area</code> (your chosen area, up to 6 months), <code>ow_prefs</code> (the summary of your tastes, up to 6 months) and{" "}
              <code>ow_seen</code> (homes already shown to you, until you close the browser);
            </li>
            <li>
              <code>ow_adv</code> and browser storage for the random numbers described above;
            </li>
            <li>
              <code>ow_loc_session</code> in browser storage until you close the browser, so your area is refreshed at most once per visit;
            </li>
            <li>
              <code>ow_cookie_notice</code> in browser storage, so the cookie notice isn&apos;t shown again after you press OK.
            </li>
          </ul>
        </section>

        <section>
          <h2>Who sees your information</h2>
          <ul>
            <li>
              <strong>The property manager or owner</strong> of a listing sees the enquiries you send them (a property manager can limit this to the agents
              working on that listing). For inspections they see only the date,
              time and listing, not your name, phone or pickup point.
            </li>
            <li>
              <strong>OCHWORLD staff</strong> (our team and property assistants) see what they need to run bookings, transport, verification
              and legal requests. The driver for your trip is given your pickup point and contact phone.
            </li>
            <li>
              <strong>Services we use:</strong> Supabase (database, files and sign-in, stored in Ireland), Vercel (runs the website, in
              Ireland), Paystack (payments) and Resend (sends our emails). They handle data only to provide their service to us.
            </li>
            <li>
              <strong>Map pictures:</strong> on SnapMap, your browser loads the street map from OpenFreeMap (map data from OpenStreetMap).
              Like any website, it sees your internet address when it sends the map; it sets no cookies, and its access logs don&apos;t keep
              addresses. SnapMap&apos;s &ldquo;My location&rdquo; button asks your browser for your location only when you tap it, and only
              uses it to move the map and show a dot on your screen; your position is never sent to us or kept. To show home pins, the
              map asks us for the homes in the part of the map you are looking at; we use that only to answer and don&apos;t keep or log it.
            </li>
            <li>
              <strong>Trip times:</strong> the drive time shown when you book an inspection is worked out from areas, not your position. If
              you choose your own transport, the area you say you are coming from stays on your screen; we don&apos;t save it.
            </li>
            {mapsEmbedKey() && (
              <li>
                <strong>Route map:</strong> if you tap &ldquo;Show route on Google Maps&rdquo; when booking an inspection, the map loads from
                Google. Google then sees your internet address and the two areas on the route, and may set its own cookies (
                <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
                  Google Privacy Policy
                </a>
                ). We don&apos;t send it your name, pickup place or the property&apos;s address, and nothing loads from Google unless you tap.
              </li>
            )}
            <li>
              <strong>Address suggestions:</strong> when an agent presses &ldquo;Suggest from address&rdquo; on a listing, the listing&apos;s
              street and area are sent to Google to find the spot on the map. Nothing about visitors is sent.
            </li>
            <li>We share information with authorities only when the law requires it.</li>
          </ul>
        </section>

        <section>
          <h2>Emails and notifications</h2>
          <p>
            We send notices about your own bookings, trips, enquiries, ads and verification, on the site and by email. Emails contain a short
            summary and a link; the details stay behind sign-in. We don&apos;t send marketing emails.
          </p>
        </section>

        <section>
          <h2>How long we keep it</h2>
          <p>
            We keep account, listing and booking records while your account is open, and longer where we need them for payments, disputes or
            the law. Verification documents are kept in private storage that only you and the OCHWORLD team can open. We are setting fixed
            retention periods and will publish them here. You can ask us to delete your information at any time.
          </p>
        </section>

        <section>
          <h2>Your choices and rights</h2>
          <ul>
            <li>See and correct your details in your dashboard, or ask us for a copy of what we hold about you.</li>
            <li>Ask us to delete your account and information. We may keep what the law requires, such as payment records.</li>
            <li>Clear recommendations with &ldquo;Reset recommendations&rdquo;, or by clearing your browser&apos;s storage.</li>
            <li>
              If you are unhappy with how we handle your information, you can complain to the Nigeria Data Protection Commission.
            </li>
          </ul>
        </section>

        <section>
          <h2>Contact us</h2>
          <p>
            Call or WhatsApp{" "}
            <a href={`tel:${siteConfig.phone}`} className="font-semibold underline">
              {siteConfig.phoneDisplay}
            </a>{" "}
            about anything on this page. When this page changes, we update the date at the top.
          </p>
          <p className="mt-4">
            <Link href="/" className="font-semibold text-primary-ink hover:underline">
              ← Back to OCHWORLD
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
