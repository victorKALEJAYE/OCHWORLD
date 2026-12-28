import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, Phone } from "lucide-react";
import { siteConfig } from "@/shared/config/site";

export const metadata: Metadata = {
  title: "Help Center",
  description: "Answers about finding a home, booking an inspection, rides, payment, listing a property and legal help on OCHWORLD.",
};

/**
 * Help Center (owner, 21 Dec 2026). Every answer describes what the site
 * really does today (AGENTS.md: keep claims true). Numbers the team can change
 * (hold time, cancellation cut-off, fees, ride prices) are not written here;
 * the booking pages show the current ones. Update this page when a flow changes.
 */
type QA = { q: string; a: React.ReactNode };
const sections: { title: string; id: string; items: QA[] }[] = [
  {
    title: "Finding a home",
    id: "finding",
    items: [
      {
        q: "Do I need an account to look at homes?",
        a: "No. Anyone can browse listings, search and use the Explore map. You only need an account to save homes, book an inspection or request legal help.",
      },
      {
        q: "How do I search?",
        a: (
          <>
            Use the search bar at the top of any page, or the Rent, Buy and Shortlet buttons. You can type things like &ldquo;3 bed flat in
            Maitama under 5m&rdquo;, then narrow the results with the filters. <Link href="/areas">Explore</Link> shows homes and areas on a map.
          </>
        ),
      },
      {
        q: "Can I see what's around a home?",
        a: "Yes. On the Explore map, tap a home's price, then choose what to look for, such as restaurants, schools, hospitals or gyms, within 1, 3 or 5 km. Distances are in a straight line, so the drive is longer.",
      },
      {
        q: "Why is the pin on the map not the exact house?",
        a: "To protect owners and tenants, the public map shows an approximate location, a short distance from the real one. Once a physical inspection is confirmed, you and your property assistant see the exact spot on your booking's page, with directions.",
      },
      {
        q: "How do I save a home?",
        a: "Tap the heart on a listing while signed in. Your saved homes are under Wishlist in your account menu, and on the Wishlist tab of the Explore map.",
      },
    ],
  },
  {
    title: "Booking an inspection",
    id: "inspections",
    items: [
      {
        q: "How do I book an inspection?",
        a: "Open the listing and tap “Book an inspection”. Choose Physical (you visit with an OCHWORLD property assistant) or Virtual (a live video call), then a date, a time and, for a physical visit, your ride. Check the summary and confirm.",
      },
      {
        q: "Can I see more than one home in one trip?",
        a: "Yes, when the booking form offers it. On a physical inspection, open “Homes to visit” and add other homes in the same district. One agent takes you to all of them and you pay for the ride once. The form shows what each extra home adds and how long the trip takes. If there are no other homes to add in that district, the form says so.",
      },
      {
        q: "How do I rate the agent who showed me round?",
        a: "When the agent ends the inspection you get a notice. Open the booking, choose 1 to 5 stars and add a comment if you like. Only the OCHWORLD team sees it.",
      },
      {
        q: "What is a virtual inspection?",
        a: "An OCHWORLD property assistant shows you the property on a live video call at the time you booked. You get a call link by email and on your booking page, or the assistant calls you on WhatsApp video.",
      },
      {
        q: "Why is there a timer on my booking?",
        a: "When you choose a time, we hold it for you for a short while so nobody else can take it. Pay or confirm before the timer ends; if it runs out, the time is released and you can pick again.",
      },
      {
        q: "Will the property manager or owner see my details?",
        a: "No. Your name, phone number and pickup place are shared only with OCHWORLD staff, who arrange the visit and contact you.",
      },
    ],
  },
  {
    title: "Rides and payment",
    id: "payment",
    items: [
      {
        q: "Can OCHWORLD take me to the inspection?",
        a: "Yes, for physical inspections. Choose from the rides on offer: Regular (motorcycle, one person), Comfort (car) and, when available, Keke Napep (tricycle) and Executive (executive car). Tell us where to pick you up, and we collect you before your time. You can also choose your own transport and meet us at the gate. Pick the area you are coming from to see about how long the trip takes and when to set off.",
      },
      {
        q: "How much does it cost?",
        a: "You pay the inspection fee, plus the price of the ride if you choose one. The ride screen shows the total for each option before you book, and the summary shows the full price. Own transport adds nothing.",
      },
      {
        q: "How do I pay?",
        a: "Online through Paystack, our payment provider. Your card details go to Paystack's secure page, never to OCHWORLD. If online payment isn't switched on, you confirm the booking and our team contacts you to arrange payment.",
      },
    ],
  },
  {
    title: "Changing or cancelling",
    id: "changes",
    items: [
      {
        q: "Can I change the time?",
        a: "Yes. Open the booking from My inspections in your account menu and choose a new time. Close to the inspection time it can no longer be moved online; the booking page tells you when, and you can contact us instead.",
      },
      {
        q: "Can I book the same home twice?",
        a: "Not while you have a booking for it that is still to come. Open that booking to change the time, or cancel it and book again.",
      },
      {
        q: "Can I cancel, and will I be refunded?",
        a: "Yes. Open the booking from My inspections and choose Cancel. If you have paid, the button says “Cancel and ask for a refund” and the OCHWORLD team is told straight away. Cancel in good time and you're refunded to the card or account you paid with. If you cancel close to the inspection time, the OCHWORLD team decides on a refund under the cancellation policy. The booking page warns you before you cancel.",
      },
      {
        q: "What if the ride can't be arranged?",
        a: "We tell you. If you haven't paid yet, the ride charge is removed; if you have, the ride part is refunded.",
      },
    ],
  },
  {
    title: "Listing a property",
    id: "listing",
    items: [
      {
        q: "How do I list my property?",
        a: (
          <>
            Create an account, choose whether you own the properties or manage them for owners, then add your listing with at least 5 photos
            from your dashboard. See <Link href="/list-property">List a property</Link> for the details.
          </>
        ),
      },
      {
        q: "I manage properties for owners. Can my team help?",
        a: "Yes. A property manager can invite agents and choose which listings each agent works on.",
      },
    ],
  },
  {
    title: "Legal help",
    id: "legal",
    items: [
      {
        q: "What legal help does OCHWORLD offer?",
        a: (
          <>
            Independent Abuja property lawyers can check a title, prepare documents, review a tenancy agreement and more. It&apos;s free to
            ask, and you get a quote before any work starts. See <Link href="/legal-services">Legal services</Link>.
          </>
        ),
      },
    ],
  },
  {
    title: "Your account and privacy",
    id: "account",
    items: [
      {
        q: "Where are my notifications?",
        a: "Tap your account button at the top of the page. A red number shows new notices, and Notifications is the first item in the menu.",
      },
      {
        q: "Do I have to share my location?",
        a: (
          <>
            No. It&apos;s optional and only used to suggest homes near you; we keep the area, never your exact position. You can turn it
            off in <Link href="/dashboard/account">Account settings</Link>.
          </>
        ),
      },
      {
        q: "What do you do with my information?",
        a: (
          <>
            We collect only what we need to run the site and never sell it. Read the <Link href="/privacy">Privacy Notice</Link> for the
            details, including cookies.
          </>
        ),
      },
    ],
  },
];

export default function HelpPage() {
  const whatsapp = `https://wa.me/${siteConfig.whatsapp}`;
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <p className="eyebrow">Help Center</p>
      <h1 className="mt-2 text-3xl font-bold sm:text-4xl">How can we help?</h1>
      <p className="mt-2 text-muted-foreground">Quick answers about using OCHWORLD. Can&apos;t find yours? Call or WhatsApp us.</p>

      <nav aria-label="Help topics" className="mt-6 flex flex-wrap gap-2">
        {sections.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="rounded-full border bg-card px-3 py-1.5 text-sm font-semibold hover:border-primary">
            {s.title}
          </a>
        ))}
      </nav>

      <div className="mt-8 space-y-8">
        {sections.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-24" aria-labelledby={`${s.id}-title`}>
            <h2 id={`${s.id}-title`} className="mb-3 text-xl font-bold">
              {s.title}
            </h2>
            <div className="divide-y overflow-hidden rounded-2xl border bg-card">
              {s.items.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 font-semibold hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                  </summary>
                  <div className="px-4 pb-4 text-sm leading-relaxed text-muted-foreground [&_a]:font-semibold [&_a]:text-primary-ink [&_a]:underline">
                    {item.a}
                  </div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section className="panel mt-10 flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6" aria-labelledby="still-need-help">
        <div>
          <h2 id="still-need-help" className="text-lg font-bold">
            Still need help?
          </h2>
          <p className="text-sm text-muted-foreground">Talk to the OCHWORLD team on {siteConfig.phoneDisplay}.</p>
        </div>
        <div className="flex gap-2">
          <a href={`tel:${siteConfig.phone}`} className="inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-bold hover:border-primary">
            <Phone className="size-4" aria-hidden="true" /> Call
          </a>
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-full bg-[#25D366] px-4 text-sm font-bold text-white hover:opacity-90">
            WhatsApp
          </a>
        </div>
      </section>
    </main>
  );
}
