# Product refinement plan (18 Dec 2026)

The owner's brief "Product Refinement, UI/UX Corrections and Booking System Revision", checked against the code at commit 108db24.

## What exists today

| Area | Status | Where |
|---|---|---|
| Logo | Gold mark on a rounded **square** tile in the header and footer (`round` option already exists) | `frontend/components/brand/logo.tsx` |
| Hero pills | "Homes direct from landlords" and "AGIS title checks" | `frontend/components/home/home-hero.tsx` |
| Location | "Use my location" button on the homepage; coordinates become an area in the browser and only the area slug is kept (`ow_area` cookie). No one-time prompt | `frontend/components/home/area-picker.tsx`, `algorithms/location` |
| Booking | 3 steps (details+time / ride / pay). **Every date shows "Full"**: the live `inspection_available_days` returns 0 free slots for all 14 days, although opening hours are set (Mon–Fri 9–5, Sat 10–3). A slot needs a free property assistant, so the most likely cause is that no active assistant is set up in production. The picker also gives no explanation when everything is full | `inspection-wizard.tsx`, `slot-picker.tsx`, migrations 13, 22, 24 |
| Inspection types | Live: "Standard inspection" ₦10,000 and "Land inspection" ₦20,000 | table `inspection_types` |
| Fees | Inspection price per type is set by the team (good). Transport is a **separate** ₦5,000 "Car" fare added at checkout | `transport_categories`, `hold_inspection` |
| Explore | `/areas` is already the map with nine tabs, but legends, notes and a strip sit around it; tapping shows inline cards, not a bottom sheet. Pins: every published listing with a point is sent at once | `street-snap-map.tsx`, `backend/explore/queries.ts` |
| Navigation | Phone ☰ menu already holds every desktop link (Rent, Buy, Book an Apartment, Commercial Space, Legal, Mortgage, Explore); bottom bar has Home, Rent, Buy, Shortlet, Explore, Legal | `app-nav.tsx`, `mobile-nav.tsx`, `shared/config/site.ts` |
| Accounts | Organization types `agency` / `landlord` / `developer`; member roles `owner` / `admin` / `agent`; one sign-up, type chosen in onboarding. The word "agency" appears ~48 times in the UI, "agent" ~75 | migrations 2, 3, 15, 26; `shared/validation/onboarding.ts` |
| Business dashboard | Overview, Inspections, Listings, Enquiries, Team, Ads, Setup; account menu adds "Enquiry inbox" | `app/dashboard/layout.tsx`, `account-menu.tsx` |

## Plan

**Phase A — homepage and navigation (no migration)**
- Logo on a circle everywhere (header, footer, auth, loaders); the artwork is only scaled, never stretched.
- Remove the two hero pills.
- One-time location card: "Use your location to discover properties and get better recommendations around you." Allow / Choose an area / Not now. Asked once per browser (remembered in localStorage); the browser's own permission prompt only appears after "Allow". Coordinates still become an area in the browser and are discarded.
- Phone menu checked against the desktop row so every link is reachable; nothing new added.

**Phase B — booking (migration 31)**
- Inspection types: "Physical inspection" (the current Standard row, renamed, so history stays linked) and new "Virtual inspection"; Land set inactive (kept for old bookings, hidden everywhere else).
- Transport: categories become **Regular** (motorcycle) and **Comfort** (car); the customer fare is always ₦0 — the inspection fee covers it. The choice is still stored in `transport_requests` for vehicle and driver assignment. Virtual bookings never create a transport request.
- `hold_inspection` charges only the type's fee from the database (never an amount from the browser).
- Wizard: one step at a time with a progress bar — Property (shown, already chosen from the listing) → Type → Date → Time → Ride (bottom sheet, physical only) → Review → Confirm & pay. Back and forward keep what was entered.
- Date picker explains *why* nothing is free and the operations page warns when no assistant is active.

**Phase C — Explore (migration 32)**
- Map fills the screen; legends and notes move into the bottom sheet.
- One bottom sheet (peek / expanded / closed) for areas, ratings, landmarks, places and listing previews.
- `map_listings_in_bounds(...)`: published listings with a public point inside the visible box, capped, with an index; requested after the map stops moving (debounced), cached per box.

**Phase D — property management accounts (migration 33 only if needed)**
- Labels change, database values stay (`agency` → shown as "Property management company", `landlord` → "Property owner"; `owner/admin/agent` → "Account owner / Manager / Staff"). No table or enum renames, so data, policies and sign-ins are untouched.
- `/sign-up/property-manager` and a "For property managers" entry on sign-in; same Supabase accounts, onboarding skips the customer path.
- Dashboard and menus trimmed to what the owner keeps (see open decisions).
- Permissions re-checked with the SQL tests (customers, cross-tenant, staff restricted to assigned listings).

**Phase E — testing**: typecheck, unit tests, build, database suite (with new tests for fees, virtual/no-transport, double booking), phone and laptop browser checks.

## Risks
- Renaming the Standard type changes the name on past bookings' pages; prices on past bookings are snapshots, so amounts don't change.
- Bookings already holding a ₦5,000 transport fare keep it (snapshot); only new holds are free.
- Booking can't be fully tested on the live site without the team adding an assistant; the database suite tests it on a disposable database.
