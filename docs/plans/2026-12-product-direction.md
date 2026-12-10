# OCHWORLD: updated product direction, assessment and plan

Date: 10 Dec 2026 · Status: **decisions answered 10 Dec (see the end); awaiting go-ahead for Phase 5**. Nothing in the app has been changed for this yet.

The brief calls the product "Hotshot". Earlier you said Hotshot is a different project, so this plan treats the brief as being about OCHWORLD and keeps "OCHWORLD" in the product.

---

## 0. Where the project stands today

| Area | State |
|---|---|
| Foundation, auth, tenancy, listings, team invites, CI (old Phases 1–5) | Built and live |
| Landlord tools: analytics, bulk actions, duplicate listing (old Phase 6) | Partly built |
| "Buy Smart. Invest Safely" redesign (`e35336f`, 10 Dec) | Live; **to be reversed in layout, colours kept** |
| Inspection booking, holds, assistants, vehicles, Paystack, pay later (migrations 13–14) | Built and tested (195 DB checks), **not in the production database** |
| Production migrations job ("Apply migrations") | **Failing**: blocks everything that needs new tables |
| Maps / coordinates | **None**: no latitude/longitude, no PostGIS. Distance pricing needs Phase 9 first |
| Staging environment | Not set up: everything deploys straight to the live site |

Code already follows a domain layout (`src/lib/<domain>`, `src/components/<domain>`). The database decides permissions (RLS), and the website never holds the Supabase secret key.

---

## 1. Restoring the original layout, keeping the approved colours

### What "original" is

Git shows several design rounds. The last layout before the redesign is commit **`daf4d15` (9 Dec)**. It had:

- **Header:** logo; centred menu (Buy · Rent · Commercial · Explore Abuja · Agents); "Sign in" and "List a property"; the phone menu in `mobile-nav.tsx`.
- **Tagline:** "Live Abuja".
- **Homepage order:**
  1. Hero with search
  2. Browse categories
  3. Featured properties
  4. Ad banners
  5. Price packages
  6. Hot deals
  7. Paired rows: District ratings + Property support; Popular districts + Landmarks; Premium partners
  8. List-your-property call to action

The redesign changed 38 files. It swapped the header and phone menu, rebuilt the homepage, the property page, Explore Abuja and Legal, and made the footer black.

### What we keep from the redesign (the approved colours)

The colour tokens only, in `globals.css` and `tailwind.config.ts`:

- cream page (`--background 40 33% 96%`);
- warm near-black text;
- brighter gold `--primary 42 65% 52%`;
- the new `--primary-ink` (dark gold for text on cream, needed for readable contrast);
- warm borders and surfaces.

Because every component uses tokens, the old layout picks up the new colours automatically.

### How we restore

1. Work on a branch and check it on a Vercel preview link, not straight on the live site.
2. File by file, take the `daf4d15` version of the layout files: header, phone nav, site config, homepage, home sections, property card, footer, Explore and Legal pages.
3. Re-apply what happened after 9 Dec that must stay:
   - the inspection booking panel on the property page;
   - the "Location rating" card;
   - the `ListingStatus` fix;
   - `primary-ink` wherever gold text sits on cream.
4. Components only the redesign uses (`package-tabs`, `category-nav`, `mobile-page-bar`, `district-feature-card`, `feature-icon`) are **not deleted**. They stay in the codebase unused; if anything has to go, it moves to `_to_delete/`.
5. Polish: spacing, type scale and check at 375 / 768 / 1280 px; keep the branded loader.

**Decision for you:** "original" = the 9 Dec layout (`daf4d15`)? Also restore its copy (tagline "Live Abuja", the old menu labels)? Earlier rounds exist too (the 29 Nov "gold layers" homepage, the 26 Nov Zillow-style hero).

---

## 2. Landlord and agency onboarding: audit

**Today:** one screen after sign-up asks "seeker / landlord / agency", plus an organization name and phone. `complete_onboarding` creates the organization and its owner in one transaction. There are no verification documents, no review, no progress saving and no status.

**Independent landlords:** a landlord gets a one-person organization of type `landlord`, never shown as an "agency". That gives one tenancy model for everyone, which is good for RLS. **Keep it**, and hide team features until the landlord asks for them.

### Proposed flow: three separate stages

| Stage | Landlord | Agency |
|---|---|---|
| 1. Create account (instant) | Name, email or phone, password / Google | Same, for the agency's administrator |
| 2. Complete profile (save and continue later) | Phone, address, how they hold the property (owner / family / authorised manager) | Agency name, business email and phone, office address, CAC number (optional at first), logo, about |
| 3. Verify (when they want the "verified" mark or to publish beyond a limit) | **Decided:** ID (NIN slip, passport or licence) + proof of ownership or authority (C of O, R of O, allocation or authority letter) | **Decided:** CAC certificate |
| Team (agency only) | — | Invite agents, set roles |

**How it behaves:**
- A progress bar shows the steps (Account → Profile → Verification → Team).
- Each step **saves when you press Continue**: one server write per step, never per keystroke. A half-typed step is kept in the browser's session storage; ID numbers never go there.
- Documents go to a **private** Supabase Storage bucket. Only the owner and OCHWORLD reviewers can read them, through short-lived links.
- Verification status: `not_started → submitted → approved / rejected (with reason) → expired`. There is a review queue in Super Admin, and every decision is written to the audit log.
- What an unverified account can do is a setting (e.g. save drafts, publish up to N listings). We don't decide this in code.

**Decisions for you:**
- Which documents are required, and at which point?
- What can an unverified landlord or agency do?

---

## 3. Property Assistant role

### Who they are

Field staff who take customers to inspections. **Decided:** OCHWORLD staff only for now; Super Admin manages them. The design leaves room for agency assistants later (`organization_id`, empty for now).

A sign-in account is linked to an assistant record. Today `inspection_assistants.user_id` is optional; it becomes the identity. The record carries:
- an **approval status**: `invited → pending_review → active → suspended / deactivated`;
- **verification documents**, stored the same way as onboarding documents.

### What they can see (enforced by RLS, not by hiding buttons)

- **Only** bookings they have an assignment for.
- For those bookings: the property's public details and address, the time, and the customer's first name and phone.
- **Not** the customer's email, payments, the agency's other bookings, or any other assistant's work.
- Phone details disappear N days after the job (configurable).

### Assistant dashboard (`/dashboard/assist`)

- Today
- Upcoming
- Offers waiting (accept or decline)
- Completed
- Cancelled
- History

One job card shows: time, property, address with a "Directions" link (Google Maps link, no API cost), customer, and transport.

The card's actions: **Accept / Decline → On my way → Arrived → Completed / No-show / Problem**, with notes and photos as evidence (private bucket).

### Managing assistants

- **Super Admin:** every assistant (agency admins: not for now, per decision).

They can invite, approve, verify, set working days and hours, add leave, assign jobs, suspend, and see completion stats.

### Earnings

Not built now. The design leaves room for an `assistant_earnings` record per completed assignment (amount from a configurable rule) and a payouts list. We'll build it once you give the commission rules.

---

## 4. Inspection booking workflow (revised)

The brief changes one key thing: **a customer submits a request; OCHWORLD confirms the time and price; only then does the customer pay.** The current build holds a time and takes payment straight away. With "pay later" on, it even confirms on the customer's click. That must change, and it's safe to change because none of it is live yet.

### Booking states

```
requested ──► approved (quote sent, pay by deadline) ──► confirmed (paid) ──► completed / no_show
   │               │                                         │
   ├► rejected      ├► expired (not paid in time)              ├► rescheduled (same booking, history kept)
   └► cancelled     └► cancelled                               └► cancelled ─► refund_due ─► refunded
```

1. **Request:** the customer picks a date and time (from the times that are really free), the inspection type, and the transport option and pickup.
   - We create the booking as `requested`. **Decided:** a request does **not** block the time, so several customers may request the same slot.
   - No payment yet.
   - The team sees overlapping requests grouped together, picks one, and offers the others another time.
2. **Review:** in Operations, the team sees requests.
   - **Approve:** this is the moment the time is reserved: property, assistant and vehicle, all-or-nothing. If another request for that slot was approved a moment earlier, this approval fails safely. The final price is shown, including any special charge with a reason. A payment deadline is set (setting, e.g. 24 hours).
   - **Or:** reject with a reason, or propose another time. The customer accepts the new time, or it lapses.
3. **Pay:** the customer gets "Booking approved: pay ₦X by …". Payment works as in section 6. Once paid, the booking is `confirmed` and the customer gets a receipt.
4. **Assign:** the assistant is offered the job. If they decline, the admin re-offers it to another assistant. Exactly one accepted assignment per booking (unique index).
5. **On the day:** the assistant updates status. Afterwards the customer gets a follow-up (feedback and the listing's agent contact).

**Reschedule:** the customer can ask before the cut-off; the team or the rules approve it. The move reserves the new time before releasing the old one (already built).

**Cancel:** refunds follow the cancellation policy setting.

**What we reuse:** settings, opening hours, closures, assistants, vehicles, time off, travel times, the reservation table with the no-overlap constraint, the scheduling lock, booking history, the payments table, the operations board. What changes: the states, the approval step and assignments.

---

## 5. Transportation and pricing

### Data model (separate roles from day one)

- `transport_types`: Car, Motorcycle, others. Each has a name, seats, and whether it is active.
- **Decided:** own fleet only. No provider table yet; a `provider` column (default "OCHWORLD") keeps room for partners later.
- `vehicles`: have a type. This replaces today's `inspection_vehicles`, migrated in place.
- `drivers`: a person, optionally linked to an account. A driver can also be an assistant, but that is never assumed.
- A transport booking reserves a **vehicle and a driver**, using the same no-overlap reservations and travel buffers as assistants.

### Pricing: rules the team edits, no prices in code

```
total = inspection fee (by inspection type)
      + transport fee (by transport type and zone or distance)
      + special charges (weekend / short notice / manual adjustment with a reason)
```

- **Now (no coordinates exist):** zone pricing. Each district belongs to a zone, and the price is a transport type × zone table. The admin can override it on approval, with a reason that is logged.
- **After Phase 9 (map):** add latitude/longitude to properties and the pickup point (PostGIS `geography`). Price = base + per-km × straight-line distance × road factor; optionally a maps API for real road distance (has a cost).
- **The price is frozen on the booking at approval.** Later rule changes never alter a quote already sent.

**Decision for you:** zones first (recommended), and who supplies the cars and bikes (own fleet, partners, or both)?

---

## 6. Payment lifecycle

**Provider:** **Paystack** (already integrated: verify API, signed webhook, idempotent recording). The payment code sits behind a small `PaymentProvider` interface, so **Flutterwave** can be added later without touching inspections. Pay-later (manual "Mark paid") stays for transfers.

**Rules (all met by the current code or planned):**
- Payment can only start on an `approved` booking. The amount is the frozen quote.
- Each attempt gets a unique reference (`INS-…-n`). One payment record per reference (unique constraint).
- Only a **server-side verification with Paystack** marks a booking paid. A browser redirect is never proof. The webhook signature is checked (HMAC-SHA512) and the payment is still re-verified.
- The amount and currency must match the quote. Underpaid / overpaid / paid twice → "needs attention".
- If a payment arrives after a cancellation or expiry → `refund_due`, never silently confirmed.
- Refunds through Paystack's refund API, recorded with their own status.
- **Receipts:** a receipt number plus a printable page (PDF later).
- **No card data is stored.** Only the provider reference, amount, channel, status and timestamps.
- Payments remain their own module (`src/lib/payments`, `payments` table keyed by booking). Inspections only see "paid / not paid".

**Payment states:** `initiated → pending → succeeded / failed / abandoned`; `succeeded → refund_pending → refunded`.

---

## 7. Database changes (summary)

| Migration (proposed) | Adds or changes |
|---|---|
| Onboarding and verification | Profile fields (phone, address); `organizations`: address, CAC number, verification status; `verification_requests` + `verification_documents` (private bucket); `audit_log` (generic, append-only) |
| Assistants | `inspection_assistants`: approval status, organization, linked user required when active; `inspection_assignments` (offered / accepted / declined / en_route / arrived / completed / no_show / problem) + one-accepted-per-booking unique index; `inspection_reports` (notes, photos) |
| Booking states | New statuses `requested`, `approved`, `rejected`; `review_expires_at`, `payment_due_at`, `quote_*` columns; approval and rejection functions |
| Transport | `transport_types`, `drivers`; `vehicles` get a type; `transport_zones`, `district_zone`, `transport_prices`; `booking_charges` (line items, frozen) |
| Payments | `payments` generalised (attempts, refunds), `receipts`; provider column |
| Phase 9 | PostGIS, `properties.location geography(Point)`, pickup location |

Every migration is re-runnable, ships with SQL tests, and is applied through CI, which must be fixed first.

---

## 8. Concurrency, duplicates and temporary state

| Scenario | Protection |
|---|---|
| Two customers request the same time | Allowed (decided). Two admins approving overlapping requests: the reservation **exclusion constraint** + the shared scheduling lock let only one approval succeed; the other gets "time no longer free" (exists, tested) |
| Two customers want the same vehicle | Same constraint on vehicle and driver reservations |
| Two assistants accept the same job | Atomic update `… where status = 'offered' and booking has no accepted assignment` + **unique partial index** (one accepted per booking) |
| Duplicate webhook / callback + webhook together | Unique payment reference; recording function returns `duplicate` (exists, tested) |
| Admin cancels while payment is in flight | Both paths lock the booking row (`select … for update`) in a set order; a payment landing on a cancelled booking becomes `refund_due` (exists) |
| Double click / resent form | Idempotency key per customer action (exists for holds; extend to requests and approvals) |
| Two admins edit the same listing | **Optimistic locking**: the form sends the `updated_at` it loaded; the update succeeds only if unchanged; otherwise "someone else changed this, reload" |
| Two agents claim the same enquiry | `update enquiries set assigned_to = me where id = … and assigned_to is null`, so 0 rows means already claimed |
| Illegal jumps (e.g. completed → requested) | Each state change goes through one function with an allowed-transitions check; history row for every change |

**Temporary state stays out of Postgres:**
- **URL:** search filters, map position and zoom, sort, tabs (already shareable).
- **React state:** date and time chips, image previews (object URLs), unsaved inputs.
- **sessionStorage:** multi-step form drafts (no ID numbers or documents).
- **localStorage:** UI preferences only (e.g. list/grid).
- **Postgres:** requests, bookings, approvals, payments, listings, verification, audit events.
- **Storage:** photos and documents, uploaded straight to Supabase Storage.

**Checked:** `record_property_view` already stores at most one row per visitor, per property, per day (`on conflict … do nothing`), so browsing doesn't flood the database.

**Caching:** districts, legal services, inspection types and settings are cached with Next's data cache and tag-revalidated when an admin edits them.

---

## 9. Modular architecture

Keep the current pattern; it is already domain-based. Tighten it:

```
src/lib/<domain>/          types.ts · validation.ts · queries.ts (reads) · actions.ts (server actions) · <logic>.ts
src/components/<domain>/   presentation only; talks to lib/<domain> through its exports
src/app/…                  routes only: thin pages that compose components
supabase/migrations        one migration per feature, with tests in supabase/tests
```

**Domains:**
- `auth`, `accounts` (users, onboarding, verification), `organizations` (tenants, agencies, landlords, teams)
- `listings`, `properties` (discovery)
- `assistants`, `inspections`, `transport`, `payments`, `notifications`
- `explore` (area intelligence), `legal`, `analytics`, `admin`

**Rules:**
- No domain imports another domain's internals. Shared types go through `index.ts`.
- `payments` never imports `inspections`. Inspections call payments, and payments report back by booking id.
- Split the two big files: `home-sections.tsx` (681 lines) and the inspection migration (948 lines; future changes go in smaller migrations).
- Optional ESLint boundary rule. No repository/service layers that add nothing.

---

## 10. Security and roles

| Role | Where it lives | Can |
|---|---|---|
| Super Admin | `platform_admins` | Everything; every action audited |
| Agency admin | `organization_members` role owner/admin | Their agency's listings, agents, bookings on their listings |
| Agent | member role agent | Their agency's listings; enquiries assigned to them |
| Independent landlord | owner of a `landlord` org | Their own listings and bookings on them, nothing else |
| Property assistant | `inspection_assistants.user_id` (active) | Only their assignments (section 3) |
| Driver (later) | `drivers.user_id` | Only their transport jobs |
| Customer | any signed-in user | Their own requests, bookings, payments, receipts |

**How it's enforced:**
- All rules live in **RLS + SECURITY DEFINER functions**, with SQL tests per role.
- Payment rows are visible only to the paying customer and Super Admin. Agencies see "paid / not paid" only.
- An **audit log** records approvals, rejections, refunds, verification decisions, suspensions, role changes and price overrides.

---

## 11. Updated roadmap

You count Phases 1–4 as done. Our earlier work maps onto the new numbering like this:

| New phase | Scope | Starting point |
|---|---|---|
| **5** Design restoration, branded loader, visual consistency | Section 1 | Loader exists; restoration to do |
| **6** Landlord and agency onboarding | Section 2 | One-screen onboarding exists |
| **7** Agent and landlord property management | Analytics, photo order, bulk, duplicate (built); optimistic locking; public agency profile | Partly built |
| **8** Discovery, listing management, marketplace | Search, filters, listing lifecycle, enquiry claiming | Partly built |
| **9** Interactive Abuja map, geospatial search | PostGIS, coordinates, map search | Not started |
| **10** Area intelligence, neighbourhood ratings | District ratings exist | Partly built |
| **11** Property assistants and inspection management | Sections 3–4 | Engine built; states, approval, assistant dashboard to do |
| **12** Transportation coordination | Section 5 | Vehicles exist; types, providers, drivers, zone pricing to do |
| **13** Payments | Section 6 | Paystack built; approval-first flow, receipts, refunds to do |
| **14** Engagement, verification, legal, business tools | Notifications (email/SMS provider needed), legal requests, reviews | Partly built |
| **15** Super Admin, tenant management, monetisation | Review queues, suspensions, plans | Not started |
| **16** Integration, automated tests, security review, performance | End-to-end tests, load and race tests, audit | Ongoing |

### Before Phase 5: fix the production migrations job

Migrations 13–14 can't reach the live database while "Apply migrations" fails. I need its error lines from GitHub Actions (no secrets).

**Also recommended:** a staging Supabase + Vercel preview, so phases can be checked before going live.

Each phase ends with the report you asked for: what was built, files, migrations, security, tests and open issues.

---

## Decisions (answered 10 Dec 2026)

1. **Layout:** restore the 9 Dec layout (`daf4d15`) **with its wording** ("Live Abuja", menu Buy · Rent · Commercial · Explore Abuja · Agents), keeping the new colours.
2. **Verification documents:**
   - Landlords: ID (NIN slip, passport or licence) + proof of ownership or authority.
   - Agencies: CAC certificate. The administrator's ID is not required.
3. **Unverified accounts:** may publish a limited number of listings (a setting, e.g. 3) without a verified mark. More after approval.
4. **Requests don't block time.** Several customers may request the same slot; the time is reserved only when the team approves one.
5. **Assistants:** OCHWORLD staff only, managed by Super Admin.
6. **Transport:** own fleet only, with zone pricing first.
7. **Notifications:** email first (e.g. Resend), SMS later (e.g. Termii). You create the provider account when we reach that phase.
