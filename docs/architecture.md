# OCHWORLD architecture

How the system is built, why, and the rules for changing it. Read this before
adding a feature. Status and open items live in [project-status.md](project-status.md);
visual rules in [design-system.md](design-system.md).

## 1. What the system is

A multi-tenant property marketplace for Abuja (FCT). Three kinds of user:

| Who | What they do |
|---|---|
| **Visitors / seekers** | Search and view published listings, save favourites, send enquiries |
| **Organizations** (estate agencies, landlords, developers) | Manage their own listings, photos, enquiries and team |
| **Platform admins** | Moderate everything (Phase 6) |

An **organization is the tenant**. Users join organizations as `owner`, `admin`
or `agent`. One user can belong to several organizations.

## 2. System overview

```
 Browser / phone
      │  HTTPS
      ▼
 ┌──────────────────────── Vercel: Next.js 15 (App Router) ─────────────────────┐
 │ middleware.ts   refreshes the session cookie; guards /dashboard, /onboarding │
 │                                                                              │
 │ app/            routes: (site) public · (auth) sign-in/up/invite ·           │
 │                 dashboard/ members · auth/ callbacks                         │
 │      │                                                                       │
 │ components/     UI only: ui/ primitives → feature folders                    │
 │      │                                                                       │
 │ server/<domain> queries.ts (reads) · actions.ts (writes, "use server")       │
 │ server/db       the only place server database clients are created           │
 │ shared/         zod rules, types, formatters used by both sides              │
 │ client/         the browser's database client (uploads, auth forms)          │
 │ algorithms/     pure ranking/search/assignment logic (from Phase 2)          │
 └───────────────────────────────┬──────────────────────────────────────────────┘
          runs as the signed-in  │  user (publishable key + their session)
                                 ▼
 ┌────────────────────────────── Supabase ──────────────────────────────────────┐
 │ Postgres + Row Level Security   ← the security boundary                      │
 │ Auth (email/password, Google, Apple)                                         │
 │ Storage: property-images/<organization_id>/<property_id>/<file>              │
 └──────────────────────────────────────────────────────────────────────────────┘

 GitHub ──push──▶ GitHub Actions: app checks + database tests ──pass──▶ supabase db push
        └──push──▶ Vercel build + deploy
```

## 3. Core decisions (and why)

Short decision records. Change one only with a reason written here.

**D1. The database enforces security, not the app.**
Every request reaches Postgres as the signed-in user (or anonymous), never with
an admin key, so Row Level Security (RLS) policies decide what each person can
read or write. A bug in a page or a forged request cannot reach another
tenant's data. The app's own role checks (`backend/auth/permissions.ts`) only
decide what to *show*. The secret key is used only by local admin scripts
(`scripts/`), never by the website.

**D2. Organizations are the tenancy boundary.**
Listings, photos, enquiries and invitations all hang off `organization_id`.
Membership (`organization_members`) and platform admins (`platform_admins`)
are tables, not user metadata, because users can edit their own metadata.
Policies use small `SECURITY DEFINER` helpers (`is_org_member`,
`has_org_role`, `is_platform_admin`) so they stay readable and don't recurse.

**D3. Server-rendered pages, server actions for writes.**
Pages are React Server Components that read data on the server; writes are
Next.js server actions that validate input again with the same zod schema
the form uses. Only interactive bits (forms, hearts, photo uploads) are client
components. Result: little JavaScript on phones, no separate REST API to
maintain.

**D4. The URL is the state for search.**
Filters live in query parameters (`/properties?listing=rent&district=jabi`),
parsed forgivingly by `shared/properties/filters.ts`. Results are shareable,
bookmarkable and work without JavaScript. Text typed in the search box is read
by `algorithms/search-intent` ("3 bed flat in maitma under 5m"), and the search
page redirects to the same search with real filters, so the URL, heading and
filter bar show what was understood. Leftover words use the full-text and
trigram indexes from migration 17; suggestions while typing come from
`/api/search/suggest` (250 ms debounce, stale requests cancelled, nothing logged).

**D5. View-models between database and UI.**
Components receive types from `shared/*/types.ts` (e.g. `PropertyCardData`), built
by mapper functions. A schema change touches a mapper, not every screen.

**D6. Schema as code, applied by CI.**
The database is defined by numbered files in `supabase/migrations/`. CI builds
a fresh database from them and runs the security tests on every push; only
then does it apply new migrations to production. Nobody edits the live schema
by hand.

**D7. Photos upload directly from the browser to Storage.**
The browser resizes to 2000px JPEG (saves Nigerian mobile data, strips GPS
metadata) and uploads into the organization's folder; Storage policies allow
only that organization's members. The server action then checks the path and
records it. Files never pass through our server.

**D8. Invitations are links, not emails.**
Owners/admins create a single-use, 14-day link tied to an email address and
share it however they like (WhatsApp is common). No email provider needed; the
invitee must sign in with the invited email to accept.

**D9. Privacy by default.**
Enquirer details are visible only to the receiving organization. Private
landlords' phone numbers are never public (`organization_contacts` view).
Emails are never public.

**D10. Inspection payments are recorded with a narrow server token, not the secret key.**
Paystack has no user session when its webhook arrives, but D1 keeps the
secret key off the website. So `record_inspection_payment` accepts an
anonymous call only with a server-only token (`INSPECTION_PAYMENT_TOKEN`)
whose SHA-256 hash is stored in `private.payment_server_token`. The token can do
exactly one thing (record a payment that the server has already confirmed with
Paystack's verify API); it can't read or change anything else.

**D11. Scheduling conflicts are prevented in Postgres.**
Inspection reservations carry an exclusion constraint (no overlapping live
reservation of one property, assistant or vehicle), and every reserving
function takes one advisory lock so travel-gap checks and inserts can't
interleave. See [inspection-scheduling.md](inspection-scheduling.md).

**D12. Homepage listings are ranked in two stages.**
Postgres (`discovery_candidates()`, migration 18) applies hard filters and
returns up to 300 published listings with ranking signals (photo count, text
length, organization trust, 30-day views, enquiries and saves as counts).
`algorithms/ranking` scores them: location, quality, freshness and engagement,
times a trust multiplier, with weights from `ranking_settings`.
`algorithms/discovery` then spreads results across agencies and areas and fills
rows without repeats. `backend/discovery/service.ts` runs these steps; pages only render
the result. Location raises nearby homes but never hides others. The visitor's
area is a slug in the `ow_area` cookie; "use my location" picks the nearest
area in the browser, so coordinates never reach the server. No advertising data
is read (ADR-0003).

**D13. Tastes are aggregates, learned mostly on the device.**
`algorithms/preferences` turns searches (filters only) and viewed, saved or
enquired listings into a few weights and a price centre. Guests' tastes live in
the browser and reach the server as the `ow_prefs` cookie, which is read and
discarded. Signed-in users also get `user_preferences`, recalculated in
Postgres from their own saves and enquiries. "Reset recommendations" clears
both. `/properties` defaults to "Best match", ranked by the same engine (no
seen-penalty). `search_events` records only searches that led to a click,
save or enquiry: filters, position and ranking version, with no user or text.

**D14. Uploads go through upload intents.** `backend/media.startUpload` asks
Postgres (`begin_media_upload`) to check permission, type, size and limits; it
names the files and records an intent in `media_uploads`. The server signs
upload URLs for exactly those paths and the browser sends the files straight
to Storage. `finishUpload` checks they arrived and writes the row in the
owning table (`property_images`, `verification_documents`; ADR-0006). The
storage policy for listing photos accepts only paths with a live intent, and
members can no longer insert photo rows or change their URLs. Photos are
resized on the device into a 1600 px gallery file and a 480 px card file
(WebP, or JPEG where the browser can't make WebP); cards and thumbnails use
the small one. The same file (SHA-256) isn't stored twice on a listing.
Expired intents are cleared when the uploader next uploads, and
`npm run media:cleanup` deletes the rest and orphaned files.

**D15. Sponsored listings sit in fixed slots (ADR-0003).** The OCHWORLD team
sets packages (placement, days, price, optional view cap, account types) in
`/dashboard/operations/ads`; nothing is on sale until one is switched on.
Owners and admins of a verified organization ask to promote a published
listing (`create_ad_campaign`), the team approves or rejects with a reason,
and the organization pays with Paystack (`begin_ad_payment`, then
`record_ad_payment` with the server token, from the callback or the webhook).
Payment starts the campaign for its days. `sponsored_candidates()` lists live
campaigns; `backend/ads` scores their listings with the same organic ranking as
the page (ads never change organic scores) and `algorithms/sponsored` picks
which fill the slots. Views (half the card on screen for a second), clicks and
enquiries within 7 days of a click are counted once per random daily visitor
id (`record_ad_events`); no account or location is attached.

**D16. Transport is a request on the booking, arranged by people.** Each
booking with transport has one `transport_requests` row (vehicle type and
price snapshot, passengers, pickup, status, driver details). Vehicle types
(`transport_categories`) have flat prices set by the team. Transport never
blocks a time; the team or the booking's assistant records the driver
(`arrange_transport`) and moves the trip along (`set_transport_status`), and
the customer sees the driver on their booking. Drivers aren't accounts or
scheduled resources yet, so there is no `driver` reservation (proposal §8.2
deferred). See inspection-scheduling.md.

**D17. Notifications are written by the database; email goes through an
outbox.** Triggers on bookings, trips, ads, verification and enquiries write
`notifications` (in-app, one row per person, read only by them) and, in the
same transaction, `notification_outbox` emails. The words are chosen per
recipient in SQL, so a listing's organization never gets customer contact
details, and emails carry a short summary and a link only. The website sends
due emails with Resend (`backend/integrations/email.ts`), proving itself with
the server token through `claim_notification_emails` /
`finish_notification_email` (leases, retries after 1, 5, 30 min, 2 h, 12 h,
then gives up). Sending happens straight after page views and actions
(`after()`, throttled) and once a day from Vercel Cron as a backstop. Without
RESEND_API_KEY/EMAIL_FROM, notices still appear in-app and emails wait.

**D18. Assistants look after areas; the database picks, the team can
override.** Owner's decision (14 Dec 2026): property assistants are office
staff with areas. `inspection_assistants.area_ids` lists their districts. The
automatic pick at booking time (`inspection_pick_assistant`) prefers the
area's assistant, then one with no fixed areas, then anyone free, so a
booking is never refused because the area's assistant is busy. Assistants can
read confirmed bookings in their areas (RLS, `inspection_in_my_area`). For
the team, `inspection_assistant_options(booking)` measures every active
assistant (free?, area, drive from their previous job, wait, jobs that day)
and `algorithms/assignment` ranks them with reasons on the booking page;
assigning still goes through `assign_inspection_resources`, which re-checks.

## 4. Code layout

```
src/
  app/                    routes only: fetch data, compose components, handle params
    (site)/               public marketplace (home, properties, areas, agents)
    (auth)/               sign-in, sign-up, onboarding, password, invite/[token]
    dashboard/            signed-in area: overview, listings, enquiries, team
    auth/                 OAuth callback, sign-out (route handlers)
  components/
    ui/                   design-system primitives (button, input, badge…), no data
    brand/ feedback/ layout/      logo, loaders, empty/error states, header/footer
    <feature>/            property, search, home, listings, dashboard, auth…
  server/                 server-only: reads, writes, orchestration (one folder per domain)
    db/                   server client, middleware helper, DataLoadError, untyped()
    auth/                 account (who is signed in), permissions (what to show)
    properties/ listings/ enquiries/ team/ dashboard/ explore/ legal/
    inspections/ onboarding/      queries.ts, actions.ts, mappers.ts
    integrations/         Paystack
  shared/                 usable on client and server: no database access
    validation/           zod schemas shared by forms and server actions
    properties/ inspections/ onboarding/ explore/ legal/  types, constants, filters
    auth/errors.ts database.types.ts format.ts utils.ts
  client/supabase.ts      the browser database client
  algorithms/             pure TypeScript decision logic (see its README)
  config/site.ts          name, navigation, locale
supabase/
  migrations/             schema + RLS, applied in order (by CI)
  tests/                  SQL security tests + plain-Postgres shim
  seed.sql                local test data only
scripts/                  admin scripts (secret key, run locally) + test-db.sh
tests/unit/               app unit tests (Node test runner)
```

**Dependency direction:** `app → components → server → shared`, with
`algorithms` pure and `shared` importing nothing but `config`/`content`. Client
components may import `shared`, server actions and *types* (`import type`), but
never call `backend/*/queries.ts` functions (those need the server's cookies).
`tests/unit/architecture.test.ts` checks these rules.

## 5. Conventions

- **Reads** go in `backend/<domain>/queries.ts`, are server-only, throw
  `DataLoadError` on failure, and return view-models, not raw rows.
- **Writes** go in `backend/<domain>/actions.ts` with `"use server"`. They validate
  with zod, return a typed result (`{ ok: false, message }` or a form state),
  log the technical error with `console.error`, and show a friendly message.
- **Pages** catch load errors and render `ErrorState`; empty lists render
  `EmptyState` with a next step.
- **Forms** share their zod schema with the action (`shared/validation`).
- **Styling** uses design tokens only (no raw colours, no gradients); see the
  design system.
- **Naming**: files `kebab-case.tsx`, components `PascalCase`, database
  `snake_case`.

## 6. Data model (summary)

```
auth.users ─1:1─ profiles (full_name, phone, onboarded_at)
     │
     ├─< organization_members >─ organizations (agency | landlord | developer)
     │        role: owner | admin | agent           │
     ├─< platform_admins                            ├─< properties ─< property_images
     ├─< saved_properties >─ properties             ├─< enquiries (status: new/responded/closed)
     └─ (accepts) organization_invitations >────────┘
districts (25 Abuja districts) ─< properties
```

Full definitions and policies: `supabase/migrations/`.

## 7. Testing

| Layer | What | Where | Runs |
|---|---|---|---|
| Database security | 100+ RLS checks: tenant isolation, roles, invitations, privacy, constraints | `supabase/tests/*.test.sql` via `scripts/test-db.sh` | CI on every push |
| App logic | URL filters, redirect safety, validation schemas, formatting | `tests/unit/*.test.ts` (`npm test`) | CI + locally |
| Types | Whole codebase, strict mode | `npm run typecheck` | CI + locally |
| Build | Production build succeeds | `npm run build` | CI + Vercel |

Not yet covered (Phase 7): browser end-to-end tests, accessibility audit,
linting/formatting (needs ESLint + Prettier installed).

## 8. Delivery pipeline

Two environments, each with its own website and its own database:

| | Staging | Production |
|---|---|---|
| Git branch | `staging` | `main` |
| Website | Vercel preview link for the `staging` branch | Live site |
| Database | Supabase project `ochworld-staging` | Supabase project `rtosuaubgdeilywnefla` |
| Data | Test accounts, sample listings, anything | Real users and listings only |
| Who uses it | You and testers | The public |

```
 work ──push──▶ staging ──CI checks──▶ staging DB + staging site ──you test──┐
                                                                            │ merge
 live site + live DB ◀──CI checks── main ◀──────────────────────────────────┘
```

1. Work locally (`npm run dev`, `npm test`). `.env.local` points at **staging**.
2. Push to `staging`. **CI** (`.github/workflows/ci.yml`) runs app checks and
   database tests; if they pass it applies migrations to the staging database,
   and Vercel deploys the staging link.
3. Test on the staging link.
4. Merge `staging` into `main` on GitHub (pull request). CI runs again and
   applies migrations to production; Vercel deploys the live site.

Safety nets: migrations never run if checks fail; each GitHub environment has
its own secrets, and the pipeline refuses to run if staging's secrets point at
the production project (or the reverse); the admin scripts in `scripts/` refuse
to write to production without an explicit `--production`.

### Changing the database

1. Add a **new** file: `supabase/migrations/<YYYYMMDDhhmmss>_<what>.sql`.
   Never edit a migration that has already run.
2. Write it to be safe to run twice (`if not exists`, `create or replace`,
   `drop policy if exists` before `create policy`).
3. Add checks to `supabase/tests/` for any new table or policy.
4. Update `src/shared/database.types.ts`.
5. Push to `staging`, test, then merge to `main`.

## 9. Environments and secrets

| Where | Values | Notes |
|---|---|---|
| `.env.local` (your computer, git-ignored) | **Staging** URL, publishable key, `SUPABASE_SECRET_KEY` | Local dev and admin scripts use staging |
| Vercel → Preview (branch `staging`) | Staging URL + publishable key, staging site URL | |
| Vercel → Production | Production URL + publishable key, live site URL, `PAYSTACK_SECRET_KEY`, `INSPECTION_PAYMENT_TOKEN` (server-only, not `NEXT_PUBLIC_`) | **Never** the Supabase secret key |
| GitHub → Environments → `staging` | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID` (staging) | Used by the migrate job |
| GitHub → Environments → `production` | Same three, for production | Used by the migrate job |

## 10. Known gaps

Tracked in [project-status.md](project-status.md). Main ones: generated
database types (currently hand-written, with a client cast for an
`@supabase/ssr` typing mismatch), enquiry rate limiting, a script CSP with
nonces, ESLint/Prettier, and end-to-end tests.
