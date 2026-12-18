# OCHWORLD Web: agent and contributor guide

Read this file before changing the application. `README.md` covers setup and routes; `docs/architecture.md` records design decisions; `docs/project-status.md` and `docs/roadmap.md` track planned work; `docs/design-system.md` defines visual conventions. When those documents disagree with current code, inspect the implementation and point out the mismatch rather than silently assuming either is current.

## Project overview

OCHWORLD is an Abuja property marketplace built as a single Next.js web app. It uses the Next.js 15 App Router, React 19, TypeScript with strict mode, Tailwind CSS 3, shadcn-style/Radix UI primitives, Zod validation, and Supabase (Postgres, Auth, and Storage). There is no separate application server or REST API: server-rendered routes read data through Supabase, server actions perform most writes, and route handlers implement the auth callback, sign-out and the Paystack webhook.

Supabase Postgres is the source of truth. Row Level Security (RLS), grants, triggers, and database functions are security boundaries; frontend visibility and TypeScript role checks are not authorization. Browser and server Supabase clients use the user's session and public/publishable key. The website must never use a service-role/secret key. `scripts/` contains local administrative utilities that may use secrets; treat those separately and verify their target safeguards before running them.

## Structure and request flow

Four parts (owner, 16 Dec 2026): **frontend** (`src/app/` routes plus `src/frontend/`), **algorithms** (`src/algorithms/`), **backend** (`src/backend/`, server-only) and **supabase** (`supabase/`, the database). `src/shared/` holds what both sides use. Next.js requires the routes to stay in `src/app/`, and the backend runs inside the same Next.js project (server actions and queries), so all four sit in one app and Vercel needs no special settings. `tests/unit/architecture.test.ts` enforces the boundaries.

```
src/app/                 routes only
src/frontend/components/ UI
src/frontend/client/     browser services (Supabase browser client, preferences, uploads)
src/algorithms/          pure decision logic
src/backend/<domain>/    queries.ts, actions.ts, service.ts, mappers.ts; backend/db, backend/integrations
src/shared/              validation, types, formatters; shared/config (site, photos), shared/content (Explore text)
supabase/                migrations, SQL tests, seed, setup-all.sql
```

- `src/app/`: App Router layouts and pages. `(site)` contains public marketplace pages (home, properties, areas, agents, legal services, list-property); `(auth)` contains sign-in, sign-up, onboarding, password reset, and invite acceptance; `dashboard` contains signed-in overview, listing management, enquiries, team, inspections, account setup and verification, and the OCHWORLD operations area; `auth` contains callback/sign-out route handlers. Route groups do not add URL segments.
- `src/frontend/components/`: UI. `ui/` holds reusable primitives; `layout/`, `brand/`, and `feedback/` hold shared shell, brand, loading, empty, and error UI; the remaining folders group feature components. Keep data fetching out of presentation components where practical.
- `src/backend/`: server-only data and domain logic, one folder per domain (`properties`, `listings`, `enquiries`, `team`, `dashboard`, `legal`, `explore`, `inspections`, `onboarding`, `auth`) with `queries.ts` and `actions.ts`; `backend/db/` creates the server Supabase client; `backend/integrations/` holds Paystack. `src/shared/`: zod schemas (`validation/`), domain types, constants, filters, formatters and the handwritten `database.types.ts`, usable on both sides. `src/frontend/client/supabase.ts`: the browser Supabase client. `src/algorithms/`: pure decision logic (see its README).
- `src/shared/content/` and `src/shared/config/`: curated Explore content, site settings, and generated photo configuration.
- `supabase/migrations/`: ordered, append-only schema, policy, function, grant, trigger, and storage changes. `setup-all.sql` is a convenience bootstrap; `seed.sql` is development/staging fixture content. `supabase/tests/` contains SQL security tests and a plain-Postgres compatibility shim.
- `tests/unit/`: Node built-in runner tests for app logic. `tests/support/` configures TypeScript imports for the runner.
- `scripts/`: database test harness and photo/sample/test-account utilities. Some scripts write to Supabase; inspect their target selection and safeguards before use.
- `docs/`: architecture, visual system, roadmap, status, and product reference material. `.github/workflows/`: CI and database deployment automation.

Normal data flow: browser submits a form or interaction -> server component/action -> `backend/<domain>` -> session-bound Supabase client -> Postgres policy/function/trigger. Search filters are URL query parameters parsed in `shared/properties/filters.ts`. Listing images are resized in the browser and uploaded directly to Supabase Storage; a server action validates the listing/path and stores metadata. Auth cookies are refreshed by `src/middleware.ts` through `backend/db/middleware.ts`.

## Data model and security

The migrations define profiles; organizations and organization memberships; platform admins; districts; properties and property images; enquiries and saved properties; organization invitations; legal requests and service catalogue; district ratings; and homepage-related listing/partner fields. Organization membership is tenancy: properties and operational records are scoped by `organization_id`. Membership roles are owner/admin/agent; platform administration is represented separately. Public listing reads are limited to published records. Contact information is exposed through a restricted view rather than broad public organization access. Storage paths are organized by organization and listing.

Before changing database-backed behavior:

1. Read the relevant migration(s), RLS policies, grants, trigger/function definitions, generated/manual types, queries, actions, and SQL tests together.
2. Add a new timestamped migration for schema changes. Never edit a migration that may have been applied. Keep `setup-all.sql` in sync if the repository's workflow expects it to be a bootstrap equivalent.
3. Preserve least privilege at both row and column level. Test anonymous, authenticated, cross-tenant, and role-specific access. Never rely only on UI checks.
4. Do not use a secret/service-role client in website code. Do not expose private contact details or enquiry data through public queries, logs, or view models.
5. If schema changes, update `src/shared/database.types.ts` and any mappers/view models that depend on the changed columns. It is currently handwritten, despite the generation command documented in its header.
6. Keep migrations, bootstrap SQL, seed data, types, and tests consistent. Do not run database mutation scripts unless explicitly requested.

## Coding conventions

- Keep dependency direction `app -> frontend -> backend -> shared`; `backend` and `shared` must not import from `app` or `frontend`. Client components may use shared validation, server actions, and type-only imports, but must not call server query functions.
- Put reads in `backend/<domain>/queries.ts` and writes in `backend/<domain>/actions.ts` files marked `"use server"`. Validate action inputs on the server with the shared Zod schemas in `shared/validation/`; client validation is for feedback, not trust.
- Queries should return domain view models, not leak raw database rows into UI. Follow existing `DataLoadError` handling and render shared `ErrorState`/`EmptyState` patterns.
- Keep page files focused on route params, loading data, and composing components. Use route-level `loading.tsx`, `error.tsx`, and `not-found.tsx` patterns where appropriate.
- Use TypeScript strict typing and the `@/*` alias for `src/*`. Name files in kebab-case, React components in PascalCase, and database objects in snake_case. Reuse existing utilities and UI primitives before adding new abstractions.
- Follow `docs/design-system.md` and existing Tailwind tokens. Avoid hard-coded colors or one-off visual systems. Preserve responsive and reduced-motion behavior.
- Preserve current form result patterns, friendly user-facing errors, server-side technical logging, cache revalidation, and accessible labels/semantics.
- Do not add dependencies for work that existing packages and platform APIs can support.

## Testing and debugging

Use the existing package scripts (Node >=22.18; database checks additionally need Bash, PostgreSQL 16, and `DATABASE_URL`):

- `npm run typecheck` — strict TypeScript check.
- `npm test` — unit tests under `tests/unit/`.
- `npm run build` — production Next.js build; public Supabase environment variables are expected.
- `npm run test:db` — applies migrations to a disposable/test Postgres and runs SQL security suites. Never point it at a production database.
- `npm run dev` — local development server.

CI in `.github/workflows/ci.yml` runs typecheck, unit tests, build, and database security tests; migration deployment is gated on the checks for main/staging. Read workflow files before changing deployment behavior. `ci.yml` is the only workflow that applies migrations (the old `database.yml` was retired in Phase 10). The SQL test README documents direct Supabase CLI and plain-Postgres approaches. No browser end-to-end or accessibility test suite, lint command, or formatter is currently configured. Do not claim checks passed unless they were actually run.

For debugging, start with the relevant route, its domain query/action, Supabase client and auth context, and corresponding migration/policy. Check server logs for action/query error details while keeping user errors generic. Reproduce permissions with the SQL RLS tests rather than weakening policies to make a page work.

## Preserve existing behavior

- Do not rewrite or remove existing routes, flows, policies, data, or UI behavior as incidental cleanup. Make the smallest focused change and describe intentional behavior changes.
- Do not change the database or run migrations/seeds/admin scripts unless the user explicitly asks for that work. Do not install dependencies unless needed and authorized.
- Preserve URL-driven property search, public browsing without sign-in, auth redirects, onboarding, tenant isolation, enquiry privacy, and direct image upload rules.
- Do not start unrelated roadmap work. The user must approve implementation work separately when the task is an audit or initialization.
- Before concluding, summarize affected files, verification actually performed, known limitations, and documentation discrepancies that matter.

## Architecture direction (proposed 14 Dec 2026)

The plan in `docs/plans/2026-12-architecture-proposal.md`, with decision records in `docs/adr/`. Phase 1 (the folder move) is done; these rules apply now:

- `src/app/`: routes only. Pages read params, call one server function per concern and compose components. **Pages never sort, score or rank listings.** They render what `backend/discovery` or `backend/search` returns.
- `src/frontend/components/`: UI only. No database access. Client components reach the server only through server actions or the documented JSON routes, such as autocomplete.
- `src/backend/<domain>/`: server-only code. The boundary test stops client components importing anything but actions and types from here; the `server-only` package isn't installed yet. It contains:
  - `queries.ts` (reads, return view models);
  - `actions.ts` (`"use server"` writes);
  - `service.ts` (orchestration across steps);
  - `mappers.ts`.

  Supabase clients and generated types live in `src/backend/db/`.
- `src/algorithms/<module>/`: pure, deterministic TypeScript.
  - No imports from Supabase, Next.js, React, `backend/` or `frontend/components/`. Data is passed in; results are returned.
  - Other modules are used only through their `index.ts`.
  - Each module has `config.ts` (default weights and limits), a `README.md` (purpose, inputs, outputs, rules) and tests in `tests/unit/algorithms/`.
  - Randomness takes an explicit seed.
- `src/shared/`: zod schemas, formatters, shared types and config usable on both client and server.
- Import rules are checked by `tests/unit/architecture.test.ts`. Do not weaken that test to make a change pass.

Rules that do not change:
- Postgres (RLS, grants, constraints, `SECURITY DEFINER` functions) is the security boundary.
- Booking correctness (no double-booking, holds, idempotent payments) stays in database functions and constraints. TypeScript may explain or recommend, never decide (ADR-0004).
- Organic ranking never reads advertising data. Sponsored results fill separate, labelled slots (ADR-0003).
- Visitor coordinates are converted to a district and discarded; never store or log them. Keystrokes are not logged; only searches that lead to an action are recorded, as parsed filters.
- Files go to Supabase Storage through short-lived signed upload URLs. Metadata goes in the owning domain's table. Private files are served only through signed URLs (ADR-0006).
- Each phase ends with a report: what changed and why, files, database changes, tests actually run, remaining issues, next phase.

## Current notes (updated 16 Dec 2026)

- The GitHub "Apply migrations (production)" job fails with "Invalid access token" (the `SUPABASE_ACCESS_TOKEN` secret; only the owner can replace it). Even so, production had migrations up to 19 when checked on 14 Dec 2026 (listing suggestions and "Best match" work on the live site): the Supabase GitHub integration (the "Supabase Preview" check) appears to apply them on push to `main`. Assume a pushed migration goes live straight away.
- `.env.local` points at the PRODUCTION Supabase project; there is no staging project. A local dev server or preview therefore reads and writes the live database: don't save anything while testing unless the owner agrees, and remove what you add.
- Only `.github/workflows/ci.yml` runs migration jobs (after the app and database checks pass); `database.yml` was retired on 14 Dec 2026.
- Migrations 16–17 (Abuja areas, search indexes) are applied in production. Their fallbacks were removed in Phase 10: search needs migration 17.
- Migration 18 (discovery: `ranking_settings`, public travel times, `discovery_candidates()`) is written. Until a database has it, `backend/discovery` returns null and the homepage rows fall back to featured-then-newest and newest rentals. The visitor's area is kept in the `ow_area` cookie as a slug only; "use my location" turns coordinates into an area in the browser.
- Migration 19 (`user_preferences`, `search_events`, `ranking_signals()`) is written. Without it, "Best match" on `/properties` falls back to newest (and says so), account tastes are skipped and search outcomes are dropped quietly. The browser's taste profile is in localStorage and mirrored to the `ow_prefs` cookie (`frontend/client/preferences.ts`); homepage ids already shown go in the `ow_seen` session cookie. The server reads both per request and never stores them.
- Migration 20 (media: `media_uploads`, `begin/finish/cancel_media_upload`, `media_cleanup_candidates()`) is written. Uploads go through `backend/media` (signed upload URLs; ADR-0006, architecture D14). Listing photos can only be uploaded to paths the database handed out, and photo rows are added only by `finish_media_upload()`. The old direct-upload fallback was removed in Phase 10. `npm run media:cleanup` (dry run unless `-- --apply`) deletes abandoned uploads and orphaned files.
- Migration 21 (ads: `ad_placements`, `ad_packages`, `ad_campaigns`, `ad_payments`, `ad_events` and their functions) is written (ADR-0003, architecture D15). Owners/admins use `/dashboard/ads`; the team sets packages and reviews in `/dashboard/operations/ads`. Without it, `sponsored_candidates` fails quietly and no sponsored slots appear; the ads pages say ads aren't available. Ad payments reuse `PAYSTACK_SECRET_KEY` and `INSPECTION_PAYMENT_TOKEN`; the Paystack callback is `/dashboard/ads/payment/callback` and the existing webhook handles both kinds.
- Migration 22 (transport: `transport_categories`, `transport_requests`, `arrange_transport`, `set_transport_status`, `mark_transport_refunded`; `hold_inspection` gains `p_transport_category`, `p_passengers`) is written (architecture D16, inspection-scheduling.md). Transport no longer needs a free company vehicle. The team and assistants use `/dashboard/transport`. The eight-argument and single-"Car" fallbacks were removed in Phase 10; with no active vehicle types the transport option is hidden.
- Migration 23 (notifications: `notifications`, `notification_outbox`, triggers, `mark_notifications_read`, `claim_notification_emails`, `finish_notification_email`) is written (architecture D17). Email uses Resend: `RESEND_API_KEY` and `EMAIL_FROM` (server variables) plus the existing `INSPECTION_PAYMENT_TOKEN`; `CRON_SECRET` protects the daily `/api/cron/notifications` (vercel.json). Without the keys, notices appear in-app and emails wait in the outbox. OCHWORLD property assistants are staff: they get notices for their inspections and a "My assignments" page.
- Migration 24 (assistant areas: `inspection_assistants.area_ids`, `inspection_in_my_area`, `inspection_assistant_options`) is written (architecture D18). Without it, the booking page shows no suggestions and "My assignments" shows no area list. Vercel functions run in Dublin (`dub1`, vercel.json) because the Supabase project is in eu-west-1 (Ireland).
- `/privacy` describes what the site collects (cookies `ow_area`, `ow_prefs`, `ow_seen`, `ow_adv`; Supabase, Vercel, Paystack, Resend). Update it in the same change whenever a data flow changes. The team edits `ranking_settings` at `/dashboard/operations/ranking` (no SQL needed).
- Migration 26 (agents per listing: `property_agents`, `organizations.restrict_agents_to_assigned`, `properties.created_by`, `can_work_on_listing`, `my_listing_ids`) is written. Off by default; an owner or admin turns it on in Team and assigns agents on each listing's edit page. Then agents edit, upload photos for, read enquiries of and get notices for only the listings they added or were assigned. Published listings stay public, so dashboard lists filter by `my_listing_ids` as well as RLS. Agents can request ads for their listings; only owners and admins pay. `can_manage_property` now follows the same rule.
- Phone bottom bar (Phase 18, no migration): `frontend/components/layout/app-nav.tsx` is a dark pill floating above the screen edge (safe-area aware) with Home, Rent, Buy, Shortlet, Explore (SnapMap) and Legal (owner, 16 Dec 2026: Rent always before Buy, here, in the ☰ menu and on the laptop row); the current tab is gold (`navSection`). The `(site)` layout reserves `pb-[calc(5.5rem+env(safe-area-inset-bottom))]` for it on phones. It stays hidden on laptops and on property pages (the contact bar takes that space).
- Legal pages (Phase 17, no migration): `/legal-services` has a dark hero with three true facts (free to ask, quote first, plain English) instead of the design's "48 hrs / 100% / ₦0", then `LegalProtectionSteps` (three numbered cards for `property-due-diligence`, `documentation`, `property-litigation`; a card is left out if its service isn't published), then "More legal help". Service pages share the dark hero. Say "independent Abuja property lawyers": no "Chambers", "NBA-accredited" or turnaround promises until they are true.
- Homepage (Phase 16, no migration, 15 Dec 2026 designs): hero with a laptop search bar (GET to `/properties`: `q`, `listing`, `maxPrice`), the "Show homes near" picker, hot deals, affordable packages, offer cards, featured, homes for rent, District Rating, partners, closing cards (landmarks → SnapMap; legal desk / list property). District Rating uses `getHomeDistricts()` in `backend/explore/queries.ts`: the top-rated districts, or the busiest until the team rates any, and says "not rated yet" rather than inventing scores. Retired sections (categories, Explore Abuja, landmarks grid, legal support, list-a-property strip) are in `_to_delete/home-2026-12-16/`.
- Migration 29 (listing pins, owner's choices 16 Dec 2026: approximate for the public; agents place the pin, with an address suggestion when a key is set) is written. The exact pin is in `property_locations` (readable and writable only where `can_manage_property`); the trigger `property_locations_blur` copies it to `properties.map_lat/map_lng` moved 150-350 m in a random direction, kept until the pin moves, and `properties_guard_map_point` stops anyone else writing those columns. The listing form's Location section has the map (`frontend/components/listings/location-picker.tsx`); "Suggest from address" appears only when `GOOGLE_MAPS_API_KEY` is set on the server (Vercel too) and calls Google Geocoding from `backend/integrations/geocoding.ts` for organization members. SnapMap draws published listings with a public point as gold dots (red for hot deals) from zoom 11; tapping one shows a card with "Approximate location". Without migration 29 the map shows no pins and pins aren't saved (logged). Duplicated listings don't copy the pin.
- SnapMap street map (Phase 19, no migration, owner's choice 16 Dec 2026): `frontend/components/explore/street-snap-map.tsx` draws OpenFreeMap's free dark style (`https://tiles.openfreemap.org/styles/dark`: no key, no cookies, commercial use allowed), repainted warm charcoal by `frontend/components/explore/map-style.ts` (owner found plain dark too dark); edge to edge on phones, no frame with `maplibre-gl` (BSD, loaded only on that page; its worker file is emitted by the build via `new URL(..., import.meta.url)`). Our area bubbles, layers, search and strip sit on top. If WebGL is missing or the style can't load within 15 s, `snap-map.tsx` swaps in the Phase 15 drawing (`snap-map-drawing.tsx`). Keep the OpenStreetMap attribution visible. `/privacy` names OpenFreeMap. Listing pins: see migration 29.
- Explore is the map (owner, 16 Dec 2026, no migration): `/areas` is SnapMap with tabs The FCT, All Zones, District Rating, Landmarks, Cadastrals, Parks, Saved, Restaurants, Café (hot deals are red pins on All Zones). Parks, restaurants and cafés come from OpenFreeMap's own `poi`/`landuse` tiles (OpenStreetMap; every place from zoom 14), no extra service. Saved uses `getSavedHomeSlugs()` (RLS: the visitor's own rows). The old hub is `/areas/districts` ("Districts & guides"); `/areas/map` redirects to `/areas`.
- Owner's wording (16 Dec 2026): the top strip says every property is duly verified, and the property page's Legal Due Diligence card says "Verified" (lawyers and a registered surveyor; documents available for inspection) with no request button. The owner confirmed every listing is checked; the earlier "never say verified" rule no longer applies to these two. Unverified agencies can still publish a few listings, so keep publishing rules in line with this claim.
- SnapMap (`/areas/map`, Phase 15, no migration): our own drawing of every area with a centre (`getMapData()` in `backend/explore/queries.ts`, maths in `shared/explore/map.ts`). Bubbles grow with published listings; layers for hot deals (`deal_label`), landmarks (placed in their district: we hold no landmark points) and master-plan phases. No map library, tiles, keys or location.
- Migration 28 (listing details: `properties.title_document`, `land_size_sqm`, `completion_percent`, `development_note`) is written (Phase 14, the property page from the 15 Dec 2026 designs). All optional, entered on the listing form and shown as stated by the agency: the page says OCHWORLD hasn't checked the title, and the Legal Due Diligence card lists what a check covers, never that one was done. No plot/file number is collected.
- Location (owner, 18 Dec 2026, no migration): the homepage "Show homes near" bar is gone (moved to `_to_delete/home-2026-12-18/`). Signed-in users are asked once, after sign-in, "Find properties closer to you" (`frontend/components/location/location-prompt.tsx`, mounted in the site header); the browser's prompt only appears after "Enable Location". The answer (`enabled`/`declined`, nothing else) is kept in the user's own auth metadata (`location_choice`, `setLocationChoice` in `backend/discovery/actions.ts`). The nearest area is worked out in the browser (`find-my-area.ts`) and only its slug is kept (`ow_area`); with location on it is refreshed at most once per browser session, only if the browser already allows it. Users change it at `/dashboard/account` (Account settings: location on/off, area by hand, reset recommendations).
- Explore map-first (owner, 18 Dec 2026, no migration): `/areas` is only the map; lists, the chosen area/home/place, legends and notes are in `frontend/components/explore/map-sheet.tsx` (phones: bottom sheet with peek/half/full, drag or tap the handle, × hides it; laptops: a panel down the left). Home pins load for the part of the map on screen from zoom 12.5 (`loadMapHomes` in `backend/explore/actions.ts` → `findMapHomes`, at most 300, newest first; never cached), with All/Rent/Buy filters. "My location" asks the browser only when tapped and only moves the map (the position is never sent). The Saved tab gets its pins from `getSavedMapHomes()`.
- Migration 31 (inspection modes, owner 18 Dec 2026) is written: only Physical and Virtual inspections (`inspection_types.mode`; Land inactive), the fee set by the team covers the ride (`transport_categories.price_naira` must be 0; ride options Regular = motorcycle, Comfort = car), virtual bookings never get a ride. Booking at `/properties/[slug]/inspect` (owner, 18 Dec 2026, after Hauslet's viewing request) is one short form (Physical/Virtual toggle, date, time, ride, note; each field opens a chooser in `ui/picker-sheet.tsx`), then a booking summary with "Change" on every row, then the booking page (Confirm): `inspection-wizard.tsx`, progress in `booking-steps.tsx`. The listing's sidebar card shows the fee, Physical/Virtual boxes (`?mode=`) and "Book an inspection". If the dates all show as unavailable on the live site, check that at least one property assistant is active (Operations). Migration 32 adds a shared "OCHWORLD team" assistant (all areas, Mon–Sat 09:00–17:00, site phone) only when none is active; it takes one inspection at a time, so add real assistants as staff join. `rls_inspections.test.sql` switches it off because those checks need exactly one assistant.
- Migration 27 (booking notes: `inspection_bookings.customer_note`, `set_inspection_note`) is written (Phase 13, the 3-step booking from the 15 Dec 2026 designs). Booking now lives at `/properties/[slug]/inspect`: step 1 details, step 2 ride (OCHWORLD's own vehicle types, or own transport), then the hold opens the booking page as step 3 (timer and Paystack). No NIN is collected and card details stay on Paystack's page. Without migration 27 the note is skipped (logged) and the booking still goes through. The old `inspection-booker.tsx` is in `_to_delete/`.
- Migration 25 (booking privacy) is written. A listing's organization can no longer read `inspection_bookings` rows (customer name, phone, email, pickup); it gets `organization_inspections(org)` (when, listing, type, status), shown on the dashboard overview.
- Travel times between areas come from `npm run maps:travel-times` (Google, needs `GOOGLE_MAPS_API_KEY` in `.env.local`). It writes a generated migration and never touches a database. After adding any migration run `npm run db:setup-all` (a unit test checks it).
- Tables from migration 13 onward are reached through `untyped()` in `backend/db/untyped.ts`, because `database.types.ts` is handwritten. Generating types is Phase 0 of the plan.
- The owner pushes to GitHub, or approves each push. Never commit `.claude/`. Do not run prettier on the codebase (it is not prettier-formatted). Keep claims on the site true (no "verified", "24/7" or partner names until they exist).
