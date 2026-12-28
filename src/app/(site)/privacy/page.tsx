import type { Metadata } from "next";
import { mapsBrowserKey } from "@/backend/integrations/google-embed";
import { LegalDocument } from "@/frontend/components/layout/legal-document";
import { PRIVACY_NOTICE } from "@/shared/content/legal/privacy-notice";

export const metadata: Metadata = {
  title: "Privacy Notice",
  description: "What OCHWORLD collects, why, who sees it and how long we keep it.",
};

/**
 * The owner's Privacy Notice, word for word, then what the website does today
 * in plain language. Every statement in the second part must match what the
 * code and database actually do (AGENTS.md: keep claims on the site true).
 * When a data flow changes, update this page in the same change.
 */
export default function PrivacyPage() {
  return (
    <LegalDocument doc={PRIVACY_NOTICE}>
      <div
        id="today"
        className="mt-12 scroll-mt-24 space-y-8 border-t pt-8 text-[0.95rem] leading-relaxed [&_h3]:mb-2 [&_h3]:text-lg [&_h3]:font-bold [&_li]:mt-1 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5"
      >
        <section>
          <h2 className="text-2xl font-bold">How this works on our website today</h2>
          <p className="mt-2">
            The notice above covers all our services. This part says, in plain English, what this website does now. You can browse listings
            without an account, and we never sell your information.
          </p>
        </section>

        <section>
          <h3>What we collect, and why</h3>
          <ul>
            <li>
              <strong>Your account:</strong> your name, email address and phone number, so you can sign in, save homes and book inspections.
              If you choose to sign in with Google, it sends us your name, email address and profile picture; we never see your Google
              password.
            </li>
            <li>
              <strong>Enquiries:</strong> your name, email, phone (if you give it) and message, so the property manager or owner can reply to you.
            </li>
            <li>
              <strong>Inspection bookings:</strong> the contact name and phone for the visit, the time, the pickup point if you ask for
              transport (in words, and the spot on the map if you set one; the spot is deleted when the inspection is over or cancelled), and any note you add for the visit (seen only by the OCHWORLD team and your property assistant). For a virtual
              inspection, our staff either video call you on WhatsApp at that number or add a call link (for example Google Meet or Zoom) to
              your booking and email it to you; the call itself runs on that service, and we don&apos;t record it.
              We also keep the time the agent started and ended the inspection.
            </li>
            <li>
              <strong>Agent ratings:</strong> the stars and comment you give after an inspection, kept with your booking. Only you and the OCHWORLD
              team can see them; the agent and the property manager can&apos;t.
            </li>
            <li>
              <strong>Legal service requests:</strong> your contact details and what you tell us about the property.
            </li>
            <li>
              <strong>Property managers and owners:</strong> business details, listings and photos, and the identity and ownership documents sent for
              verification, kept in private storage that only you and the OCHWORLD team can open.
            </li>
            <li>
              <strong>Homes you save:</strong> property managers and owners see how many people saved each of their listings, never who.
            </li>
            <li>
              <strong>Where a listed home is:</strong> a property manager or owner can place a pin on a map for each listing. Only their team and the
              OCHWORLD team see the exact pin, and so do a customer and their property assistant once a physical inspection is confirmed (until
              shortly after it ends). SnapMap shows visitors an approximate spot, 150 to 350 metres away, never the building itself.
            </li>
            <li>
              <strong>Payments:</strong> Paystack handles card and bank payments. We receive only the payment reference, the amount and whether
              it succeeded. We never see your card details.
            </li>
          </ul>
        </section>

        <section>
          <h3>What we learn from how the site is used</h3>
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
          <h3>Cookies and browser storage</h3>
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
          <h3>Who sees your information</h3>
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
              <strong>Map pictures:</strong>{" "}
              {mapsBrowserKey() && (
                <>
                  the Explore map loads from Google Maps. Google sees your internet address and the part of the map you look at, and which
                  kinds of place you look for (such as schools), where (the part of the map, or around a home&apos;s approximate pin) and which place
                  you tap for its rating, hours and phone number. Google may use its own cookies or browser storage (
                  <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
                    Google Privacy Policy
                  </a>
                  ). We don&apos;t send it your name or account. If Google Maps can&apos;t load, we use OpenFreeMap instead.{" "}
                </>
              )}
              {mapsBrowserKey() ? "With OpenFreeMap" : "On SnapMap"}, your browser loads the street map from OpenFreeMap (map data from
              OpenStreetMap). Like any website, it sees your internet address when it sends the map; it sets no cookies, and its access logs
              don&apos;t keep addresses. SnapMap&apos;s &ldquo;My location&rdquo; button asks your browser for your location only when you tap it, and only
              uses it to move the map and show a dot on your screen; your position is never sent to us or kept. To show home pins, the
              map asks us for the homes in the part of the map you are looking at; we use that only to answer and don&apos;t keep or log it.
            </li>
            <li>
              <strong>Trip times:</strong> the drive time shown when you book an inspection is worked out from areas, not your position. If
              you choose your own transport, the area or spot you say you are coming from isn&apos;t saved by us.
            </li>
            <li>
              <strong>Booking map:</strong> the map on a booking loads only when you ask for it, from {mapsBrowserKey() ? "Google Maps (or OpenFreeMap if Google can't load)" : "OpenFreeMap"}.
              &ldquo;Use my location&rdquo; asks your browser for your location only when you tap it and only moves the map; nothing is chosen or
              sent until you press the button to set the spot.{" "}
              {mapsBrowserKey() &&
                "Google is then sent that spot and the home's spot (approximate, or exact on a confirmed booking) to draw the road between them. We don't send it your name, phone or account."}
            </li>
            <li>
              <strong>Address suggestions:</strong> when an agent presses &ldquo;Suggest from address&rdquo; on a listing, the listing&apos;s
              street and area are sent to Google to find the spot on the map. Nothing about visitors is sent.
            </li>
            <li>We share information with authorities only when the law requires it.</li>
          </ul>
        </section>

        <section>
          <h3>Emails and notifications</h3>
          <p>
            We send notices about your own bookings, trips, enquiries, ads and verification, on the site and by email. Emails contain a short
            summary and a link; the details stay behind sign-in. We don&apos;t send marketing emails today.
          </p>
        </section>
      </div>
    </LegalDocument>
  );
}
