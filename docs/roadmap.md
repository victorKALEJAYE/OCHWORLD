# OCHWORLD roadmap and progress

The agreed 12-phase plan, with what is built and what remains. Each phase is
inspected, planned, built, tested and documented, then presented for review
before the next one starts. Update this file at the end of every phase.

Legend: ✅ done · 🟡 partly done · ⬜ not started · ▶ current

| # | Phase | Status |
|---|---|---|
| 1 | Audit | ✅ |
| 2 | Design system | ✅ |
| 3 | Public marketplace | ✅ |
| 4 | Authentication, roles and tenancy | ✅ |
| 5 | Branded loading experience and design consistency | ✅ awaiting review |
| 6 | Agent and landlord property management | ▶ next (🟡 partly done) |
| 7 | Property discovery and listing lifecycle | 🟡 |
| 8 | Interactive Abuja map and geospatial search | ⬜ |
| 9 | Area intelligence and neighbourhood ratings | 🟡 |
| 10 | Customer engagement, trust, verification and agent tools | 🟡 |
| 11 | Super Admin, tenant management and monetisation | ⬜ |
| 12 | Integration, testing, security and optimisation | 🟡 |

Work done between phases (legal services, Explore Abuja, CI) is listed under
the phase it belongs to.

---

## 5. Branded loading experience and design consistency ✅ (awaiting review)

Done
- Logo loader with gold ring and OCHWORLD wordmark; first-visit loader (once per session); page loader; skeletons for listings.
- One light theme across the site, sign-in pages and dashboard; dark only for photo heroes.
- Signed-in header with initials avatar and account menu on every page.
- Zillow-style homepage hero (photo or video, bold headline, single search box).

Completed in Phase 5 (22 Nov 2026)
- One headline style everywhere: `DisplayHeading` is now the bold homepage style (Explore Abuja, Legal services, sign-in panel, homepage).
- Header moved into the shared `(site)` layout: it stays on screen while pages load; content-area loader (`app/(site)/loading.tsx`) instead of a full-screen flash; dashboard skeleton (`app/dashboard/loading.tsx`).
- 404 and error pages now have a header and two ways forward (browse / homepage).
- Design-system page and `docs/design-system.md` updated: page colour plan, headline, signed-in header and account menu, legal service cards, location rating, carousel, loading rules.
- Legal services carousel on the homepage (see Phase 10) follows the same card style.

## Homepage rebuild (29 Nov 2026, between phases)

Done
- Back to gold and black; Jumia-style grey page with white section cards.
- Compact hero card with tabs All / Buy / Rent / Apartments.
- New order: Your dream home, offer banners (dream home, no agency fee from landlords, developers), price packages (under ₦2M / ₦5M / ₦10M), categories (Buy, Rent, Land, Short-let, Commercial, Luxury), hot deals, district ratings, legal & property support, popular areas, landmarks, premium partners, list a property.
- Database (migration 11): short-let rent per night, admin-only hot-deal labels, premium partners flag, three property-support services (mortgage assistance, property inspection, property management).
- Contact number 0705 030 8648 (call/WhatsApp) in footer, menu and the list-a-property banner.
- Mobile tidy-up from the owner's mockup (29 Nov, evening): app navigation (Home, Explore, List, Saved, Account) as a bottom bar on phones and a left rail on laptops; compact two-per-screen property cards; categories cut to Buy, Rent, Short-let, Luxury; affordable deals as one gold banner; ratings, support, areas and landmarks as small tiles paired side by side on tablets and laptops.

Remaining
- Sign-in loading screen with an Abuja city centre picture and "Explore Abuja" (owner will share details).
- Real landmark photos (cards use district photos for now); second phone number to confirm.
- Admin screen to set hot deals and premium partners (Phase 11; for now in the Supabase table editor).

## "Buy Smart. Invest Safely" redesign (10 Dec 2026, between phases)

Restyled the public site to the owner's new mockups (desktop and phone).

- **Look:** warm cream page, white rounded cards, near-black brown ink (`#1A150E`, Tailwind `black` now means this), brighter gold `#D4A537`, `primary-ink` darker gold for small gold text on white, red strip for Hot deals. Tagline is now "Buy Smart. Invest Safely".
- **Header:** black top bar (strapline, AGIS Legal Check, List a Property); logo badge, wide search, Account, black List Property; laptop menu row (Buy Property, Rent a Home, Book an Apartment, Commercial Space, Legal, Mortgage, Explore Abuja). Phones: heart, sign-in, "List", search underneath. The old left rail and hamburger menu are gone.
- **Phone bottom bar:** Home, Buy, Rent, Shortlet, Legal. Inner pages show a title bar (back, title, gold subtitle, round logo) via `MobilePageBar`.
- **Homepage:** property-types list, photo banner and two side cards; featured (4); offer banners; Fastest Finger packages with Under ₦2M/₦5M/₦10M tabs; categories; hot deals; district ratings; legal & property support; Explore Abuja; landmarks; premium partners; list-a-property banner. Phones show the shorter mockup order.
- **Property page:** photo card, info card with big price, fact and feature tiles, district location rating, black price box, enquiry card ("Request a Viewing" / "Book Rental Inspection" / "Request to Book"), black Legal Due Diligence card. Wording changes for sale, rent and short-let.
- **Explore Abuja and Legal services:** rebuilt to the mockups (featured district cards with scores; service cards with what each covers and its own button).
- **Kept true:** no "Verified", "AGIS checked", "0% agency fee", star reviews, instant booking or online payment on listings, because none of these exist yet. Cost breakdowns (brokerage, caution, service charge), development progress and cadastral codes are not shown because listings don't store them yet.
- Also fixed a missing `ListingStatus` import in `lib/listings/actions.ts` that broke the typecheck.

## Phase 5 (new numbering): original layout restored, new colours kept (10 Dec 2026)

The client chose to keep the redesign's colours but return to the original layout and wording. See [plans/2026-12-product-direction.md](plans/2026-12-product-direction.md).

- **Restored from the 9 Dec layout (`daf4d15`):**
  - header (centred menu Buy · Rent · Commercial · Explore Abuja · Agents, Sign in, List a property) and the phone menu;
  - tagline "Live Abuja";
  - homepage section order (hero search, categories, featured, ad banners, price packages, hot deals, paired rows, list-your-property);
  - property page, property cards, footer, Explore Abuja and Legal services pages.
- **Kept from the redesign:** the colour tokens (cream page, warm near-black `#1A150E`, gold `#D4A537`, `primary-ink`), the `.panel` and `.pill` styles, and the legal services `covers` field.
- **Added to the restored property page:** "Schedule an Inspection" panel (main column, under the details). The redesign's "Location rating" card was not kept, because it wasn't part of the original page.
- **Not deleted, now unused:** `category-nav`, `mobile-page-bar`, `nav-section`, `package-tabs`, `district-feature-card`, `feature-icon`.

## Inspection booking and payment (10 Dec 2026, between phases)

Customers can book and pay for a property inspection with an OCHWORLD property assistant, with optional transport. See [inspection-scheduling.md](inspection-scheduling.md).

- Database (migration 13): rules, assistants, vehicles, time off, bookings, reservations with a no-overlap constraint, holds that expire, payments and history; 41 security and scheduling tests.
- Property page "Schedule an Inspection": only free dates and times, transport option, price summary, hold then pay with Paystack.
- Dashboard → Inspections (customer): countdown, pay, reschedule, cancel, history. Dashboard → Operations (team): day board per assistant, list with filters, conflicts and "needs attention", assign and reassign, settings.
- **Pay later** (migration 14): while Paystack registration is in progress, customers confirm and pay the team directly; the team uses "Mark paid". Switch on "Require online payment" once Paystack keys and `npm run payments:token` are set.
- **To switch on:** real prices and at least one assistant. No email notifications yet.

## Back to the 10 Dec mockup design (11 Dec 2026)

The owner asked to return to the "Buy Smart. Invest Safely" mockups (first built in `e35336f`).

- **Restored:**
  - black top bar and header;
  - homepage (property types, hero, side cards, Fastest Finger tabs, categories, district ratings, legal support, Explore Abuja, landmarks, partners);
  - phone bottom bar (Home · Buy · Rent · Shortlet · Legal) and phone title bars;
  - property, legal and footer designs.
- **Kept from after that:** inspection booking panel, Hot deals carousel, Homes for rent row, frosted glass, the Explore Abuja district cards, Phase 6.
- **Owner's choices:**
  - Premium Partners shows "Your company here" placeholders until real partners sign up;
  - short-let "Reserve" sends a booking request (no online payment yet);
  - badges such as Verified, C of O, 0% agency fee and reviews appear only when a listing actually has that fact.

## Phase 6 (new numbering): landlord and agency onboarding (11 Dec 2026)

Onboarding now runs Account → Profile → Verification → Team. See [plans/2026-12-product-direction.md](plans/2026-12-product-direction.md), section 2.

- **Database (migration 15):**
  - profile fields: address, CAC number, landlord relationship;
  - verification status: not started → submitted → approved / rejected (with reason); "expired" is worked out from `verified_until`;
  - private `verification-documents` bucket; review requests; append-only audit log;
  - publish limit for unverified accounts (setting, default 3).
  - Tests: `rls_onboarding.test.sql`, 49 checks.
- **Dashboard → Setup:**
  - progress bar; profile form saves once per step (half-typed answers survive a reload, ID and CAC numbers are never kept in the browser);
  - document upload straight to private storage, then "Send for review";
  - shows status, the rejection reason and the listing limit; the Team step is for agencies and developers.
- **New accounts:** after creating a landlord, agency or developer account, people land on Setup. The dashboard shows a reminder until they are verified.
- **Dashboard → Verifications (OCHWORLD team):** review queue with contact details and 5-minute document links; approve, or reject with a reason; publish-limit exemption per account; limit and approval-length settings.
- **Decisions taken in the build:**
  - accounts that existed before migration 15 are exempt from the publish limit;
  - developers send a CAC certificate like agencies;
  - an approval lasts 24 months (a setting).
- **Not yet:** email notifications on submit and decision (email first, SMS later); a public "Verified" mark on listings and agent pages.

## 6. Agent and landlord property management 🟡

Done
- Listings: create, edit, draft/publish/unpublish/archive, delete (owners/admins).
- Photos: browser resize, upload to Storage, cover photo, delete.
- Enquiry inbox with status; team invitations by link; roles; leave/remove.

Implemented in the working tree (1 Dec 2026; validation and migration deployment pending)
- Landlord-specific signup, onboarding entry and dashboard wording.
- Anonymous property views (one browser/property/day) and per-listing view/enquiry totals.
- Drag and button-based photo reordering; bulk publish, unpublish and archive; duplicate listing as a draft.
- Public provider profiles at `/agents/[slug]` with published listings; landlord phone numbers remain private.
- Migration `20261201000012_landlord_tools.sql` adds the protected analytics and listing/photo RPCs. It has not been applied to a database.

Remaining
- Run the app and database checks, review the UI, then deploy migration 12 through the normal migration workflow.

## 7. Property discovery and listing lifecycle 🟡

Done
- Search with filters, keyword search, sorting, pagination, shareable URLs.
- Property detail, similar listings, favourites, enquiries.

Remaining
- Saved searches with alerts (email / WhatsApp).
- Compare properties; recently viewed; share buttons.
- Lifecycle: sold/let status, listing expiry and renewal reminders, stale-listing clean-up.

## 8. Interactive Abuja map and geospatial search ⬜

Remaining
- Coordinates on listings (map pin when creating a listing).
- Map view of search results with clustering; search this area; draw-an-area.
- District boundaries on the map.

## 9. Area intelligence and neighbourhood ratings 🟡

Done
- Explore Abuja: Master Plan guide, attractions, 25 district pages with map and description.
- Location rating by the OCHWORLD team (7 categories, admin editor, public read).

Remaining
- Amenities per district (schools, hospitals, markets, transport) from a real data source.
- Real district photos; ratings filled in by the team.
- Compare districts; ratings shown on search results and listing pages.

## 10. Customer engagement, trust, verification and agent tools 🟡

Done
- Property legal services: catalogue (6 services, admin-managed), dedicated page per service, homepage carousel, requests with tracking.

Remaining
- Verified agent/agency badges (ID and CAC checks).
- Book a viewing; WhatsApp contact; reviews of agents.
- Notifications (new enquiry, request updates) by email/WhatsApp.

## 11. Super Admin, tenant management and monetisation ⬜

Remaining
- Admin dashboard: organizations, users, listings moderation, featured listings.
- Manage legal services (add, edit, hide, reorder) and legal requests.
- Manage district ratings and content.
- Plans and payments (e.g. featured listings, agency subscriptions) with Paystack.

## 12. Integration, testing, security and optimisation 🟡

Done
- CI: typecheck, unit tests, build, database rebuilt from migrations with 140 security checks; migrations applied only after checks pass.
- Staging/production separation in the pipeline and admin scripts.

Remaining
- Finish staging setup (Supabase project, GitHub environment, Vercel preview env).
- ESLint + Prettier; browser end-to-end tests (needs package installs).
- Rate limiting on enquiries and legal requests; script CSP with nonces.
- Generated database types; performance and accessibility audits.
