# OCHWORLD architecture proposal: discovery, search, ads, media and transport

Status: **proposal, for the owner's review** (14 Dec 2026). Nothing in it is built yet.

The brief arrived under the name "Hotshot". This document treats Hotshot as OCHWORLD, this repository.

This proposal covers the immediate task in the brief:
- an audit;
- a folder structure and the separation between UI, server and database;
- an algorithms module;
- the ranking, location, advertising, booking, search, media and permission designs;
- a phased plan.

Short decision records live in [docs/adr/](../adr/). Conventions for coding agents live in [AGENTS.md](../../AGENTS.md).

---

## 0. Summary

1. **Keep the stack and keep it a modular monolith.** Next.js on Vercel, Postgres, Auth and Storage on Supabase. No new servers. The "two-part infrastructure" in the brief already exists:
   - Vercel is the application part;
   - Supabase is the data and file part.
2. **Restructure `src/lib` by responsibility, not by rewriting.**
   - Routes stay thin.
   - Server code moves under `src/server/<domain>`.
   - Pure algorithms get their own `src/algorithms/<module>` with no database or framework imports.
   - A small boundary test enforces the rules.
3. **Correctness that needs atomicity stays in Postgres.** The inspection booking engine is already built this way:
   - an exclusion constraint;
   - holds that expire;
   - idempotent payments.

   It stays there. Rewriting it in TypeScript would make it weaker, not cleaner.
4. **Ranking runs in two stages.**
   - Postgres filters and pre-scores a bounded candidate set (about 200) using indexes.
   - A pure TypeScript ranker scores, adds diversity and inserts sponsored slots.
   - The homepage only consumes the result.
5. **Location is a soft signal built on travel time, not distance.**
   - Abuja's district-to-district travel-time table already exists for inspections and is reused.
   - Location raises a score; it never filters results out.
6. **Ads are a separate pipeline.** Sponsored listings fill fixed, labelled slots. They must pass the same moderation and a minimum relevance bar, and they never change organic scores.
7. **Search stays in Postgres.** The pieces are `pg_trgm`, `unaccent`, full-text search and a deterministic query parser. No Elasticsearch, Algolia or LLM.
8. **Fix the delivery pipeline first.** Production is missing migrations 13–15 because the GitHub job's Supabase token is invalid. Until that's fixed, nothing in this plan reaches users.

---

## 1. Audit of the existing repository

### 1.1 Stack

| Layer | What exists |
|---|---|
| App | Next.js 15 App Router, React 19, TypeScript strict, Tailwind, zod, react-hook-form. Hosted on Vercel. |
| Data | Supabase Postgres with RLS on every table, 15 migrations, column-level grants, `SECURITY DEFINER` helpers with `search_path = ''`. |
| Auth | Supabase Auth (email, Google, Apple). The session is refreshed in `src/middleware.ts`. |
| Files | Supabase Storage. `property-images` is public; `verification-documents` is private. |
| Payments | Paystack (inspections). Webhook at `app/api/paystack/webhook` records each reference once. |
| Tests | 72 unit tests (`node --test`). 11 SQL test files (about 244 checks) run on a throwaway Postgres in CI. |
| Delivery | GitHub Actions runs app checks, then database tests, then `supabase db push`. Vercel deploys on push. |

About 200 source files and 17,000 lines. The codebase is small enough to restructure safely now. It would be expensive later.

### 1.2 Current boundaries: what is good

- **Security sits in the database (D1 in `docs/architecture.md`).** Every request reaches Postgres as the signed-in user, and the secret key never touches the website. This is the most valuable property of the codebase, and the proposal keeps it.
- **Each domain already has a `queries.ts` (reads) and `actions.ts` (writes).** For example: `lib/properties`, `lib/inspections`, `lib/onboarding`. Server actions re-validate with the same zod schemas as the forms.
- **Booking correctness is enforced by Postgres** (migration 13):
  - `inspection_reservations` uses `exclude using gist (resource, resource_id, period &&)`, so two bookings can never hold the same property, assistant or vehicle at once, even under concurrency;
  - holds expire (`release_expired_inspection_holds`);
  - travel gaps come from `inspection_travel_times` (district to district);
  - payments are recorded idempotently.
- **Abuse-resistant counting already exists.** `property_views` records one view per visitor per property per day. The same pattern works for ad impressions.

### 1.3 Problems found

| # | Problem | Where | Impact |
|---|---|---|---|
| P1 | **Large mixed files.** `home-sections.tsx` (696 lines) mixes about 12 homepage sections; `listings/actions.ts` (375) and `properties/queries.ts` (356) mix several concerns. | `components/home`, `lib/listings`, `lib/properties` | Hard to change one thing safely. |
| P2 | **No layer between "query" and "page".** Pages call query functions and decide ordering themselves. For example, "featured first", "busiest districts" and `getHotDeals` each sort their own way. | `app/(site)/page.tsx`, `lib/properties/queries.ts` | Ranking is spread across the homepage, which is exactly what the brief forbids. |
| P3 | **Search is `ilike '%text%'`** on title, address and description. There are no text or trigram indexes, so every search scans the table, and typos find nothing. A query that names a district is matched only by exact slug. | `searchProperties` | Slow at scale, unhelpful for misspellings. |
| P4 | **Location model is too thin.** 25 districts with name and slug only: no coordinates, no aliases ("Wuse 2", "Gwarimpa"). Satellite towns from the brief (Gwagwalada, Dutse, Airport Road) are missing. | `districts` | Location recommendations are impossible today. |
| P5 | **Promotion flags are not an ad system.** `is_featured`, `deal_label` and `is_premium_partner` are admin booleans with no duration, budget, approval history, metrics or payment. | migrations 2 and 11 | Can't sell or measure advertising. |
| P6 | **Mixed upload paths.** Two upload flows: property photos (browser resize, then upload) and verification documents (Phase 6). They follow similar rules but share no code. | `photo-manager.tsx`, `document-upload.tsx` | The duplication will grow with each new file type. |
| P7 | **Hand-written database types**, plus an `untyped()` escape hatch for tables added since migration 13. | `lib/supabase/database.types.ts`, `lib/inspections/db.ts` | Type safety is weakest exactly where the newest code is. |
| P8 | **No notifications.** Booking and verification events aren't delivered to anyone. | (none) | Transport coordination needs this. |
| P9 | **No drivers, vehicle categories or transport requests.** Transport is a `needs_transport` flag and a pickup text on the booking. | migration 13 | Part 11 of the brief needs separate records. |
| P10 | **Agents see every listing in their organization.** There is no per-property assignment. | RLS on `properties` | The brief's "agents: assigned properties" doesn't exist yet. |
| P11 | **Production migrations are blocked** (invalid `SUPABASE_ACCESS_TOKEN`). | GitHub Actions | Migrations 13–15 aren't live. |
| P12 | **No lint step and no import-boundary checks.** | `package.json` | Nothing stops structure from decaying again. |

**Logic duplicated between app and database.** Small and deliberate: zod and SQL `check` constraints both validate listings. Keep that, because zod gives friendly messages and the database is the guarantee. The rule going forward: **business decisions are made in exactly one place**, and the other side only mirrors them for messages.

---

## 2. Proposed folder structure

Next.js App Router decides that routes live in `src/app`. So "frontend" and "backend" are separated by folder purpose, not by two applications.

```
src/
  app/                       ROUTES ONLY: thin pages, layouts, route handlers
    (site)/                  public website
    (auth)/                  sign-in, sign-up, invite, onboarding
    dashboard/               one dashboard shell; sections by role:
      (customer)/ saved, enquiries, inspections
      listings/ enquiries/ team/ setup/ promotions/   (organization members)
      assignments/           property assistants and drivers (new)
      operations/            OCHWORLD team (super admin)
    api/                     webhooks and the few JSON endpoints (autocomplete)

  components/                UI ONLY: no database access
    ui/                      primitives (button, input, badge…)
    layout/ brand/ feedback/ shared shells
    <feature>/               home, property, search, listings, inspections, media…

  server/                    SERVER-ONLY CODE ("server-only" import guard)
    db/                      Supabase clients, generated types, error mapping
    auth/                    getAccount, permissions (what to show), tenant resolution
    <domain>/                one folder per business domain:
      properties/ discovery/ search/ listings/ media/ inspections/
      transport/ ads/ onboarding/ notifications/ legal/ explore/ team/ payments/
        queries.ts           reads   (repository role)
        actions.ts           writes  ("use server", validate → call DB → revalidate)
        service.ts           orchestration when a domain needs several steps
        mappers.ts           row → domain type

  algorithms/                PURE TYPESCRIPT: no Supabase, no Next, no React
    ranking/ location/ discovery/ sponsored/ search-intent/
    availability/ assignment/ transport-allocation/ area-intelligence/
      index.ts               the public interface (types + functions)
      config.ts              default weights and limits
      *.ts                   implementation
      README.md              purpose, inputs, outputs, rules
      (tests in tests/unit/algorithms/<module>.test.ts)

  shared/                    usable by client and server
    types/ validation/ format/ config/   (zod schemas, formatters, site config)

supabase/
  migrations/                one migration per change, re-runnable
  tests/                     RLS and function tests
  seed.sql

docs/
  architecture.md            how the system works (kept up to date)
  adr/                       decision records
  plans/                     proposals like this one
AGENTS.md                    rules for coding agents
```

### Layer rules

These are enforced by `tests/unit/architecture.test.ts`, which reads import statements and fails CI on violations. There is no new dependency; ESLint could replace it later.

| From ↓ may import → | app | components | server | algorithms | shared |
|---|---|---|---|---|---|
| **app** | ✓ | ✓ | ✓ | ✓ (types) | ✓ |
| **components** | ✗ | ✓ | actions only¹ | ✓ (pure helpers) | ✓ |
| **server** | ✗ | ✗ | ✓ | ✓ | ✓ |
| **algorithms** | ✗ | ✗ | ✗ | own module + other modules' `index.ts` only | ✓ (types) |
| **shared** | ✗ | ✗ | ✗ | ✗ | ✓ |

¹ Client components may call server actions. That is how React 19 forms work, and it's the only way UI reaches the server.

### Migration approach

Moves happen one domain per pull request, with no behaviour change:
- move the files;
- update the imports;
- run typecheck, the 72 unit tests and the 244 database checks;
- compare the build output.

`lib/` disappears gradually. Oversized files are split along their existing sections, for example `home-sections.tsx` into `components/home/<section>.tsx`.

**Trade-off.** Renaming touches many files, and branches in flight will conflict. It's worth doing now (17k lines) and only once. The alternative, leaving `lib/` and adding `algorithms/` beside it, is cheaper but keeps P2: ranking would stay scattered.

---

## 3. Frontend / backend / middleware separation

| Concern | Where it lives | Why |
|---|---|---|
| Rendering, interaction | `app/` + `components/` | Server components render data; client components only for interaction. |
| Request middleware | `src/middleware.ts` | Refreshes the session and guards `/dashboard`. Kept tiny: it runs on every request. |
| Authorization (real) | **Postgres RLS** + `SECURITY DEFINER` functions | One enforcement point that a forged request cannot bypass (D1). |
| Authorization (display) | `server/auth/permissions.ts` | Decides what to *show*, never what is allowed. |
| Tenant resolution | `server/auth/tenant.ts` | Works out the active organization from `?org=`, the membership and the role. One function, used by every dashboard page. |
| Validation | `shared/validation/*` (zod) | The same schema runs in the form and in the server action. The database `check` constraints are the final guarantee. |
| Business orchestration | `server/<domain>/service.ts` | For example: discovery = fetch candidates, then rank, then insert sponsored slots, then cache. |
| Data access | `server/<domain>/queries.ts` + Postgres functions (RPC) | Multi-row atomic operations are RPCs, single reads are queries. |
| Algorithms | `algorithms/*` | Pure, deterministic and unit-tested. |
| Background jobs | `pg_cron` (in Supabase, free) for database chores; Vercel Cron for jobs that call external APIs | Database chores: expire holds, refresh ranking features, clean up orphaned uploads. External: sending email or WhatsApp from the outbox. |
| External integrations | `server/integrations/<provider>.ts` | Paystack, email and maps sit behind one small interface each. |
| Errors | `server/db/errors.ts` | Maps SQLSTATE and the database's error codes to user messages. Pages show `ErrorState`, and logs keep the detail. |

**Why not a separate REST API or backend service?**
- Server actions plus RPCs already give typed calls with no extra deployment.
- A separate API would duplicate auth and validation and add latency (Vercel to API to Supabase), with no current client that needs it.
- Revisit when a native mobile app or a partner integration exists. ADR-0001 lists the trigger conditions.

---

## 4. The algorithms module

Every module follows the same contract:
- one `index.ts` exporting typed inputs, outputs and functions;
- a `config.ts` of defaults, overridable from a settings table;
- no input/output inside the module, so the server fetches data and passes it in;
- deterministic output for the same input (randomness gets an explicit seed);
- a README and unit tests.

| Module | Responsibility | Input → Output | Runs where |
|---|---|---|---|
| `location` | Turn a visitor's area into travel-time relevance for each district | `{originDistrict, travelMatrix}` → `Map<district, relevance 0–1>` | Server (and client for "near you" labels) |
| `search-intent` | Parse free text into structured filters, plus district fuzzy matching | `"3 bed flat in maitma under 5m"` → `{beds:3, type:'apartment', district:'maitama', maxPrice:5_000_000, confidence}` | Client (instant suggestions) and server (same code) |
| `ranking` | Score organic candidates | `{candidates[], context, weights}` → `{id, score, reasons[]}[]` | Server |
| `discovery` | Build page sections from ranked lists: diversity, de-duplication across sections, limits | `{ranked[], sections config}` → `{section → ids[]}` | Server |
| `sponsored` | Choose eligible campaigns for fixed slots, with frequency caps and pacing | `{campaigns[], organicContext, slots}` → `{slot → campaignId}` | Server |
| `availability` | **Presentation only**: group free slots and explain why a time isn't available. The truth stays in SQL. | `{slots from RPC}` → `{days, times, reasons}` | Server and client |
| `assignment` | Recommend an assistant for a booking (shown to ops; they can override) | `{booking, assistants, schedules, travelMatrix}` → ranked list with reasons | Server |
| `transport-allocation` | Recommend a vehicle and driver | `{request, vehicles, drivers, schedules}` → ranked list with reasons | Server |
| `area-intelligence` | District summaries: ratings, price medians, inventory, demand | aggregates → `DistrictInsight` | Server (cached) |

**Rule.** The homepage, search page and dashboards **never sort or score**. They call `server/discovery` and render what it returns.

---

## 5. Property ranking model

### 5.1 Two-stage pipeline

```
request ─▶ hard filters (what the user asked for: rent/sale, type, price, beds, district if chosen)
        ─▶ Stage 1, Postgres RPC `discovery_candidates`: published + moderated + available,
           indexed filters, cheap pre-score (precomputed quality + freshness + district relevance),
           LIMIT 200
        ─▶ Stage 2, algorithms/ranking: full weighted score, personalisation, explanations
        ─▶ algorithms/discovery: diversity re-rank, section building, de-duplication
        ─▶ algorithms/sponsored: fill labelled slots from eligible campaigns
        ─▶ cache (anonymous contexts) ─▶ page
```

**Why two stages.**
- Ranking thousands of rows in the app would mean fetching thousands of rows.
- Writing the whole model in SQL would make it hard to test, explain and tune.
- Stage 1 keeps the database work indexed and bounded. Stage 2 keeps the model readable and testable.

### 5.2 Hard filters and soft scores

**Hard filters** are things the user explicitly asked for. They are never traded off against a score:
- transaction type, category, maximum budget, minimum bedrooms, a chosen district;
- status `published`, and not archived or hidden by moderation.

**Soft score.** Each component is normalised to 0–1:

```
score = Σ wᵢ · componentᵢ      then × trust multiplier, then diversity re-rank
```

| Component | Initial weight | How it's computed | Why this weight |
|---|---|---|---|
| Location relevance | **0.25** | `max(0.15, exp(−minutes / 25))` from the visitor's area to the listing's district (§6). 1.0 when no location is known. | Location matters most for an Abuja buyer, but the 0.15 floor keeps far areas visible ("influence, not dictate"). |
| Preference match | **0.20** | Closeness to *soft* preferences: price band, type, bedrooms. Uses this session's last searches plus the stored profile. Gaussian on log-price. | Second biggest driver of an enquiry. |
| Listing quality | **0.20** | Completeness: photos (≥5 = full), description length, area, address, features; photo count weighted most. | Stops thin or misleading listings from winning on other signals. |
| Freshness | **0.10** | `exp(−daysSincePublished / 30)`; edits do not reset it (prevents gaming) | New stock matters, but old good homes shouldn't vanish. |
| Engagement | **0.10** | Enquiry rate and save rate over 30 days, Bayesian-smoothed (prior = 3 enquiries per 100 views), **capped**, and only counted if quality ≥ 0.5 | Popularity helps, but can't lift a poor listing; smoothing stops 1-view listings from scoring 100 %. |
| Personal affinity | **0.15** | Similarity to the user's **saved** listings and **enquiries** (strong) and views (weak, 0.2×): district, type, price band | Deliberate actions count more than browsing. |

**Trust multiplier.** Applied after the weighted sum, so it can't be "bought back" with other points:

| Account / listing state | Multiplier |
|---|---|
| Verified organization (Phase 6) | × 1.00 |
| Unverified, exempt legacy account | × 0.90 |
| Unverified | × 0.80 |
| Reported, under moderation | excluded |

A multiplier makes an unverified listing lose to an otherwise equal verified one every time (test scenario 7). A strongly better unverified listing can still appear, which is fair to new landlords.

**All weights live in a `ranking_settings` row.**
- Editable by the super admin.
- Versioned: the version is recorded with ad and analytics events, so results can be compared before and after a change.
- Defaults live in `algorithms/ranking/config.ts`.

These weights are starting points chosen by reasoning, not measurement. §10 explains how they get tuned.

### 5.3 Diversity and repetition

Applied after scoring, greedily, in the style of maximal marginal relevance:
- At most **2 listings from one organization** in any 10 consecutive results, and at most **4 from one district** in the first 10, unless the user filtered to that district.
- **Seen-penalty.** Listing ids shown in this browser session (kept in `sessionStorage` and sent with the request; nothing stored server-side) are multiplied by 0.7 on homepage sections. Returning visitors see something new, but search results aren't reshuffled.
- **Cross-section de-duplication.** A listing appears in only one homepage section.

### 5.4 Cold start

With no history and no location:
- location relevance = 1 and affinity = 0;
- weights are renormalised over quality, freshness, engagement and trust;
- sections lean on **Newly listed**, **Verified**, **Popular**, **Featured (editorial)** and a **curated district rotation** (top-rated districts from `district_ratings`).

Nothing requires history.

### 5.5 Preference learning, with privacy

- **Visitors.** The profile is kept in the browser (`localStorage`): recent districts, price band, type. It's sent as a small hint on discovery requests and never stored on the server.
- **Signed-in users.** A `user_preferences` row holds **aggregates only**: district weights, a price band, type counts. It's recalculated from `saved_properties`, `enquiries` and `property_views`, which already exist. No new raw event log.
- **"Reset my recommendations"** clears both.
- Search keystrokes are never stored. A search is logged only when it leads to an action (§9.6).

---

## 6. Location recommendation model for Abuja

### 6.1 Data

**`districts` gains:**
- `lat` and `lng`: the centroid, public, approximate;
- `kind`: `district` (city phases), `satellite_town` (Kubwa, Gwagwalada, Lugbe, Dutse…) or `corridor` (Airport Road);
- `aliases text[]`: "Wuse 2", "Gwarimpa", "Life camp", "CBD";
- `parent_id`, for estates inside districts later.

Missing areas get added: Gwagwalada, Dutse, Airport Road, Kuje, Karu, Nyanya, Mpape, Idu and others, after the owner reviews the list.

**`inspection_travel_times` is renamed in meaning to "district travel times".** It's the same table, and a view `district_travel_times` exposes it to discovery. It holds typical car minutes between districts, filled once:
- from a maps API batch, or by hand by the operations team;
- off-peak and peak columns.

The booking engine and discovery then agree on what "near" means.

**Cost.**
- A one-off N×N matrix (40 areas = 1,600 pairs) from a distance-matrix API costs a few dollars once, and is refreshed perhaps quarterly.
- Per-request maps calls are **not** needed: they would add cost and latency, and send visitor locations to a third party.
- Distances are asymmetric (one-way roads, traffic), so both directions are stored.

**PostGIS is not needed yet.**
- Listings are located by district, and the exact address is a privacy matter for landlords.
- When listings get map pins, add a `geography(point)` column and a GiST index. At that point "within X km" becomes an indexed query, and only then does the extension earn its place (ADR-0005).

### 6.2 Getting the visitor's area, with consent

1. Default: no location. Sections don't say "near you".
2. A visible **"Choose your area"** control (district list with search), and a **"Use my location"** button that triggers the browser permission prompt only when clicked.
3. With permission, the browser sends the coordinates **once** to `server/discovery/locate`. It returns the nearest district by centroid distance and **discards the coordinates**: never logged, never stored.
4. The chosen district is kept in a cookie (`och_area`, one year). Signed-in users can save it to their profile.
5. If permission is denied, the area picker shows. Nothing breaks.

### 6.3 Relevance function

```
relevance(origin, d) = max(floor, exp(−travelMinutes(origin, d) / τ))     τ = 25 min, floor = 0.15
```

With τ = 25:
- 10 minutes away scores 0.67;
- 25 minutes scores 0.37;
- 45 minutes scores 0.17;
- anything further sits on the 0.15 floor.

**Why this is not a rule table.**
- A Kubwa visitor sees Kubwa, Dutse and Gwarinpa lift *because they are close by road*, not because a rule says so.
- Maitama listings still show up, weighted lower, and win if price and quality match better.
- A visitor who repeatedly saves Maitama homes shifts their affinity, which outweighs proximity.

That is the brief's "influence, not dictate", made mechanical. It's covered by tests (§10).

The model also adds:
- **Commute anchor (optional, later):** "I work in CBD". A second origin is blended in.
- **Neighbourhood preference:** affinity from saves and enquiries (§5.5) and the user's chosen search areas.

---

## 7. Advertising and sponsored listings

### 7.1 Separation principle (ADR-0003)

Organic ranking never reads ad data. Sponsored results are chosen by a separate module and placed into **fixed, labelled slots**:
- positions 3 and 9 of a 20-item section;
- 1 in 6 on search pages;
- never position 1 of search results.

If no eligible campaign exists, the slot holds the next organic listing. Paying changes *visibility in a slot*, never the organic score.

**Editorial vs paid.**
- Today's `is_featured`, `deal_label` and `is_premium_partner` become **editorial** tools: chosen by the OCHWORLD team and labelled "Featured".
- Paid placements are labelled **"Sponsored"**.
- Both are shown honestly and never mixed.

### 7.2 Data model

| Table | Purpose |
|---|---|
| `ad_placements` | Where ads can appear: `home_featured`, `search_results`, `district_page`, `featured_district`, `premium_agency`. Includes the slot rules. |
| `ad_packages` | Admin-defined product: placement, duration (days), price, impression cap, which organization types may buy it. |
| `ad_campaigns` | `organization_id`, `property_id` (or none for agency or district ads), package, `starts_at`, `ends_at`. Plus: `status` (`draft → pending_review → approved → active → paused → ended`, or `rejected` with reason), `impressions_cap`, `created_by`, `approved_by`. |
| `ad_payments` | Same pattern as `inspection_payments`: unique reference, idempotent webhook. |
| `ad_events` | Impression, click, enquiry. Primary key `(campaign_id, visitor_id, kind, day)` for impressions, so a refresh isn't another impression. Clicks and enquiries are recorded once per visitor per day. |
| `ad_campaign_stats` (materialised view, refreshed every 15 min) | Reporting. |

### 7.3 Who may do what

The database enforces this through RLS and functions:
- **Super admin:** packages, prices, placements, approval, policies, all reports.
- **Organization owner/admin** (agency or landlord): create campaigns **only for their own published, verified listings**, pay, see their own stats. Unverified accounts can't buy ads, which matches the Phase 6 rule.
- **Agent:** propose a campaign for a listing they're assigned to (§9). An owner or admin approves the spend.
- **Nobody** can promote another organization's listing. A `check` plus a trigger requires `property.organization_id = campaign.organization_id`.

### 7.4 Choosing which ad fills a slot

`algorithms/sponsored` decides as follows:

1. **Eligibility (hard).**
   - The campaign is active, with now between its start and end.
   - It's paid, and its impressions are under the cap.
   - The listing is still published, moderated and verified.
   - The listing passes the request's **hard filters**. A rental search never shows a sale ad.
2. **Relevance floor.** The listing's organic score for this request must be ≥ 60 % of the median organic score of the page. An irrelevant ad stays out even if paid.
3. **Selection.** Among eligible campaigns, weight = `organicScore × pacing`.
   - `pacing` rises when a campaign is behind its even-delivery schedule and falls when ahead.
   - The pick is weighted-random with a seed per visitor and day, so it's stable during a visit.
   - No auction until there's demand; fixed-price packages are simpler to sell and explain.
4. **Frequency cap.** The same campaign appears at most 3 times per visitor per day, and never twice on one page.

**Measurement.**
- Impressions are counted when the card enters the viewport, using `IntersectionObserver` and one batched request per page.
- Click-through and enquiry rates are reported per campaign.
- Enquiry attribution counts an enquiry if it follows a sponsored click within 7 days.

---

## 8. Booking and resource scheduling, including transport

### 8.1 What already exists and stays

The migration 13 engine already does what parts 6 and 11 of the brief ask for at the core:
- property, assistant and vehicle are separate resources;
- availability checks include working hours, time off, closures and travel time between districts;
- an atomic `hold_inspection` with an idempotency key;
- expiring holds and the GiST exclusion constraint, so simultaneous bookings can't double-book;
- payment recorded once per reference;
- reschedule, cancel and an operations override;
- the inspection tests in `rls_inspections.test.sql`.

**Decision (ADR-0004): booking correctness stays in Postgres.**
- `algorithms/availability` and `algorithms/assignment` add explanation and recommendation on top.
- They are never the source of truth.

### 8.2 Additions for transport (Part 11)

Separate records linked to one booking, as the brief suggests, so changing transport doesn't recreate the inspection.

| Table | Purpose |
|---|---|
| `vehicle_categories` | Car, motorcycle, minibus: seats and pricing rule (base + per-minute, or flat per zone). |
| `inspection_vehicles` (existing) | Gains `category_id`, `plate`, `status` (`active`, `maintenance`, `suspended`), notes. |
| `drivers` | `user_id` (optional), name, phone, licence expiry, working hours, `is_active`. Separate from assistants; the same person may hold both rows. |
| `transport_requests` | `booking_id` (unique), pickup text, pickup district, `category_id`, passengers, quoted price, `status` (`requested → quoted → confirmed → assigned → en_route → completed`, or `cancelled` / `unavailable`), operator notes. |
| `inspection_reservations` (existing) | `resource` enum gains `driver`, so drivers get the same no-overlap guarantee. |

**Workflow.** Each step is one atomic database function, and each writes `inspection_booking_events`:
1. The customer picks a time with "Transport needed".
2. `hold_inspection` holds the property and assistant, and, if available, a tentative vehicle and driver. Then `transport_requests.status = requested`, and an ops notification is queued.
3. An operator reviews the recommendation from `transport-allocation`, adjusts it if needed and confirms (`confirm_transport`). This **re-checks availability inside the transaction**, so an unavailable vehicle or driver can't be confirmed.
4. The customer gets the price and pays. Payment confirms the booking. Notifications go to the driver, the assistant and the customer.
5. Status updates come from the assigned assistant or driver, and only for their own assignments.

**No vehicle free.**
- The booking still proceeds without transport if the customer accepts that.
- Otherwise the system offers the next times when all resources are free. `inspection_available_slots` already returns `transport_available` for each slot; it gains the driver check.

### 8.3 Notifications and the outbox (Part 11C)

- **`notifications`** (in-app): `user_id`, `kind`, `entity`, `entity_id`, `payload jsonb`, `read_at`.
  - The payload is built per recipient role by a function, so a driver row holds pickup place, time, destination and the customer's first name and phone, and nothing else.
  - RLS: a user reads only their own rows.
- **`notification_outbox`**: one row per external delivery (email now; WhatsApp or SMS later) with `attempts`, `next_attempt_at` and `sent_at`.
  - It's written **in the same transaction** as the business change.
  - A Vercel Cron job (every minute) sends pending rows with retry and backoff.
  - If email is down, the booking is still correct, and the message goes out later: Part 15's "payment succeeds but notification fails".
- **Who gets ops notifications:**
  - platform admins with an `operations` flag;
  - for a property in an agency, that agency's owners and admins get *a summary without customer contact details*. Customer details go only to OCHWORLD operations and the assigned assistant or driver.

### 8.4 Assignment recommendation (Parts 6 and 11E)

Start simple, as the brief asks. For each candidate assistant (or vehicle and driver pair) that is **free** according to the SQL checks:

```
cost = travelMinutes(previous job's district → this property)  × 1.0
     + idleMinutesCreated                                       × 0.3
     + (assignmentsToday − teamAverage)                         × 5    (fairness)
```

The lowest cost is recommended, with the reasons shown. The operator can override.

A route optimiser (vehicle-routing heuristics) is **deferred**, until data shows over 20 inspections a day or more than 15 % of assistant time spent travelling.

---

## 9. Multi-tenant permissions matrix

Roles:

| Role | Who |
|---|---|
| **SA** (super admin) | Rows in `platform_admins`. |
| **OO / OA** (organization owner / admin) | Agencies, developers and landlords; a landlord is an owner of a `landlord` organization. |
| **AG** (agent) | Organization members with the `agent` role. |
| **PA** (property assistant) | `inspection_assistants.user_id`. |
| **DR** (driver) | `drivers.user_id`. |
| **CU** (customer) | Any signed-in user. |
| **VI** (visitor) | Not signed in. |

| Capability | SA | OO/OA | AG | PA | DR | CU | VI |
|---|---|---|---|---|---|---|---|
| Browse published listings, search | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Save listings, send enquiries, book inspections, pay | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| Own bookings, payments, history | all | own | own | own | own | own | – |
| Create and edit listings | all | own org | own org¹ | – | – | – | – |
| Delete or archive listings | all | own org | – | – | – | – | – |
| Upload listing photos | all | own org | own org¹ | – | – | – | – |
| See enquiries | all | own org | own org¹ | – | – | own sent | – |
| Bookings on the org's listings | all | own org (no customer phone until confirmed) | same as OO¹ | assigned only | assigned only (trip data only) | own | – |
| Upload inspection evidence | ✓ | – | – | assigned only | – | – | – |
| Team, invitations | all | own org | – | – | – | – | – |
| Verification documents | review | own org | – | – | – | – | – |
| Ad campaigns | approve, all | own org's verified listings | propose for assigned¹ | – | – | – | – |
| Ad performance | all | own org | own campaigns | – | – | – | – |
| Vehicles, drivers, assistants, pricing | ✓ | – | – | – | – | – | – |
| Algorithm weights, settings, audit log | ✓ | – | – | – | – | – | – |
| Operations board, overrides | ✓ | – | – | own schedule | own schedule | – | – |

¹ **Done in Phase 12 (migration 26), opt-in per organization.** Before that, agents saw every listing in their organization. The brief's "assigned properties" needs a `property_agents` table (property id, user id), with RLS tightened for agents.

Recommendation: **add it in the ads phase**, where it first matters (an agent spending on a listing). Make it opt-in per organization (`organizations.restrict_agents_to_assigned`), because small agencies often want everyone to see everything.

Every ✓ is enforced by RLS or a guarded function and covered by an SQL test that tries the forbidden case.

---

## 10. Search and autocomplete (Part 14)

### 10.1 Architecture

```
keystroke ─▶ client: instant local suggestions (district + type dictionaries, fuzzy, 0 ms)
          ─▶ after 250 ms idle: GET /api/search/suggest?q=…  (AbortController cancels stale calls)
                 └▶ RPC search_suggest(q): ≤ 5 listings (id, slug, title, district, price, thumb)
          ─▶ Enter / pick ─▶ search-intent parser → /properties?… (structured filters, URL = state)
```

- **District and type matching happens in the browser.** About 40 areas with aliases, plus about 15 property types, is around 3 KB. Fuzzy matching uses Damerau–Levenshtein with a prefix bonus. "Maitma" finds Maitama, and "Lugbee" finds Lugbe, with no network call.
- **Only listing suggestions hit the database.** The JSON route is cached at the CDN for 60 s per normalised query, since the same prefixes repeat across users.

### 10.2 Query understanding (`algorithms/search-intent`)

A deterministic parser covering:
- **bedrooms:** `3 bed`, `3bd`, `three bedroom`;
- **type:** apartment, flat, duplex, terrace, bungalow, land, plot, office, shop, warehouse;
- **transaction:** rent, let, lease → rent; buy, sale, sell → sale; short let, shortlet → daily;
- **budget:** `under 5m`, `₦5 million`, `below 500k`, `5-10m`;
- **location:** a district or alias, including "near X" and "in X";
- **amenities:** pool, furnished, serviced, gym.

The rest becomes free text. It returns a confidence. Below a threshold, the UI shows "Did you mean…" instead of silently applying filters.

**No LLM.**
- It would add cost, latency and non-determinism.
- Real queries are short and formulaic.
- Revisit if logs show more than 20 % of searches that the parser can't interpret.

### 10.3 Database

Migration "search foundation":
- `create extension pg_trgm, unaccent` (both available on Supabase, no extra cost);
- `properties.search_document tsvector`, **generated** from title (weight A), district name and address (B), and description (C), using the `simple` dictionary, since English stemming mangles place names.

The search RPC:
- hard filters first (they use the existing `properties_search_idx`);
- text match: `search_document @@ websearch_to_tsquery` **or** `title % q` (trigram);
- ranking: `exact title/district match` > `prefix` > `ts_rank` > `similarity`. A weak fuzzy match can never outrank an exact one, because exact match is the first sort key, not a weight;
- keyset pagination `(score, published_at, id)` instead of `OFFSET`, so deep pages stay fast.

Indexes, each justified:

| Index | Serves | Why it's needed |
|---|---|---|
| `GIN (search_document) WHERE status='published'` | Full-text search | Replaces today's `ilike '%…%'` full scan. Partial, because only published listings are searched. |
| `GIN (title gin_trgm_ops) WHERE status='published'` | Typo-tolerant title search and listing suggestions | Trigram `%` and `similarity()` need it. Description is excluded: it's long, and a trigram index on it would be large for little gain. |
| `GIN (lower(name) gin_trgm_ops)` on `districts` | Server-side district fuzzy match (fallback) | The table is tiny; the index is cheap and keeps the RPC uniform. |
| existing `(status, listing_type, district_id, published_at desc)` | Filters and newest sort | Already there. |
| `(status, price)` existing; add `(status, bedrooms)` only if EXPLAIN shows bedroom filters scanning | Price and bed filters | Not added speculatively. |

**Search analytics.**
- Keystrokes are never stored.
- When a search leads to a click, save or enquiry, `search_events` records the parsed filters (not raw text) and the result position.
- That's enough to measure search-to-enquiry conversion and to find queries the parser misses.

---

## 11. Media and file management (Part 12)

### 11.1 Decisions (ADR-0006)

- **Files in Storage, metadata in Postgres.** Already true; kept.
- **Metadata stays in the domain tables** (`property_images`, `verification_documents`, and new ones such as `inspection_evidence` and `organization_logos`), not one polymorphic `files` table.
  - Each row keeps a real foreign key to what it belongs to.
  - RLS reads naturally ("member of this property's organization").
  - A polymorphic `entity_type`/`entity_id` loses referential integrity and makes every policy a `CASE`.
  - The shared behaviour lives in code (`server/media`) and SQL helpers, not in one table.
- **Every media table has the same columns:**
  - `id`, `organization_id` (tenant), `uploaded_by`, `bucket`, `storage_path` (unique), `original_name`;
  - `mime_type`, `size_bytes`, `width`, `height`, `sha256`;
  - `status` (`uploading`, `ready`, `rejected`, `archived`), `visibility` (`public`, `private`), `created_at`.

### 11.2 Buckets and paths

| Bucket | Public | Path | Contents |
|---|---|---|---|
| `property-images` | yes | `{org_id}/{property_id}/{file_id}-{size}.webp` | Approved listing photos and derivatives |
| `org-public` | yes | `{org_id}/logo/{file_id}.webp`, `{org_id}/people/{user_id}/{file_id}.webp` | Logos, agent photos |
| `verification-documents` | **no** | `{org_id}/{file_id}.{ext}` (exists) | ID, CAC, ownership proof |
| `inspection-evidence` | **no** | `{booking_id}/{file_id}.webp` | Assistant photos and reports |
| `platform-public` | yes | `legal-services/{service_id}/{file_id}.webp` | Team-managed images |

**Path rules.**
- The first path segment is always the id the storage policy checks, so policies are one function call each: `is_org_member(...)` or `is_assigned_assistant(...)`.
- File names are random UUIDs, never user filenames; the original name is kept only as metadata.
- Unpredictable names are a convenience, **not** the security. The policies are.

### 11.3 Upload flow

Direct to Storage, never through Vercel:
1. `server/media.createUploadIntent({kind, entityId, mime, size, sha256})` checks permission and validates type and size. It inserts a metadata row with status `uploading` and returns a **signed upload URL** valid for 2 minutes.
   - The same `sha256` on the same entity returns the existing file, which protects against duplicate uploads.
2. The browser resizes images and creates derivatives **before upload**: 1600 px and 480 px WebP. This extends what `photo-manager` already does (strip GPS data, resize).
   - It costs nothing on the server.
   - Supabase's on-the-fly image transformations are a paid-plan feature, and Vercel image optimisation is metered.
3. Uploads run in parallel (max 3), with progress and retry with backoff. Files over 6 MB use resumable (TUS) upload, which Supabase Storage supports.
4. `finalizeUpload(id)` confirms the object exists and sets status `ready`.
5. Cards use the 480 px derivative, galleries the 1600 px one. Neither is the original.

### 11.4 Lifecycle and retention

| Event | Rule |
|---|---|
| Abandoned upload (`uploading` > 24 h) | A `pg_cron` job marks it, and a Vercel Cron job deletes the object. |
| Photo replaced | Old file archived for 30 days, then deleted. |
| Listing archived | Photos kept (relisting is common). |
| Listing deleted | Public photos deleted after 30 days. The metadata row is kept, without the file, for the audit trail. |
| Verification documents | Kept while the approval is valid plus 24 months, then deleted. Rejected requests' files are deleted after 6 months. Deletion is recorded in `audit_log`. |
| Inspection evidence | 12 months. |

The owner should confirm the retention periods with a lawyer (NDPA 2023).

---

## 12. Infrastructure (Part 13)

**Current stage: no change.**
- Vercel = application part. It runs pages, server actions, the API, cron and the algorithms.
- Supabase = data and file part. It runs Postgres, Auth, Storage, daily backups and `pg_cron`.

**To check: regions.**
- Vercel functions should run in the same region as the Supabase project, to avoid a cross-region hop on every query. Set the function region in `vercel.json`.
- Measure latency from Abuja before choosing. Nigerian users reach European regions faster than US ones.

**When to add infrastructure.** Document each trigger, don't pre-build:

| Add | When |
|---|---|
| Supabase Pro (point-in-time recovery, image transforms, more connections) | Real customers and payments in production. **Likely the first spend.** |
| Separate job worker (for example a small container or Supabase Edge Functions on a queue) | Cron jobs run over 60 s, or the outbox exceeds a few thousand messages a day. |
| Dedicated search (Meilisearch or Typesense) | Search p95 > 300 ms after indexing, or more than about 500k listings, or a need for features Postgres can't do well. |
| External object storage and CDN (Cloudflare R2) | Storage egress costs exceed the Supabase plan. |
| Recommendation service | The ranking model needs heavy machine learning (embeddings, learning-to-rank) that doesn't fit within about 50 ms in a function. |
| Analytics warehouse | Reporting queries slow down the production database. |

**Monitoring now:**
- Vercel logs plus Supabase logs;
- add Sentry (free tier) for errors, and log the ranking `version` and timings for discovery requests.

---

## 13. Testing and evaluation

### 13.1 Unit tests for algorithms

These use fixture inventories in `tests/fixtures/abuja-inventory.ts`: about 150 synthetic listings across real districts, with a fixed travel matrix. Scenarios from Part 9, each with a measurable assertion:

| Scenario | Assertion |
|---|---|
| Kubwa visitor, rental apartment | ≥ 60 % of the top 20 are within 30 min, **and** ≥ 3 other districts appear |
| Gwagwalada visitor, house | Gwagwalada and Lugbe lead, but a better-matching Lugbe house beats a worse Gwagwalada one |
| No location | Results identical to cold start; no "near you" section |
| New visitor | All sections filled; no section empty if inventory exists |
| Saves 5 Jabi homes | Jabi share in the top 20 rises, without exceeding the diversity cap |
| Listing becomes unavailable | Gone from every section on the next request; the cache tag is invalidated |
| Unverified vs verified, otherwise equal | Verified ranks higher 100 % of the time |
| Sponsored vs organic | Sponsored only in its slots; never above the relevance floor rule; an organic score is unchanged with or without campaigns |
| Search-intent table | 60+ phrases → expected filters ("3 bed flat in maitma under 5m", "land for sale lugbe", "shortlet wuse 2") |

### 13.2 SQL tests

These extend the 244 checks:
- two concurrent holds on the same assistant or vehicle or driver (exclusion constraint);
- expired holds;
- duplicate webhooks;
- rescheduling into an occupied slot;
- transport confirmation when a driver is unavailable;
- cross-tenant reads of every new table and bucket;
- an agent promoting another org's listing;
- an assistant uploading to an unassigned booking.

### 13.3 Production evaluation

The weights are a hypothesis. Metrics, per homepage section and per ranking version:
- click-through rate and save rate;
- **search-to-enquiry conversion**;
- geographic spread (share of results within 30 min of the visitor's area);
- diversity: distinct organizations and districts in the top 20;
- ads: click-through, enquiry rate and fill rate;
- bookings: conflict rate (should be 0), completion rate, assistant utilisation.

Weight changes are compared over 2 weeks. An A/B split by visitor id comes later, once traffic allows a significant result.

---

## 14. Phased plan

I've adjusted the brief's two suggested orders because of dependencies.
- **Search before discovery.** Discovery reuses the district dictionary, aliases, location data and query parser. Search is also the most visible customer win.
- **Media before ads.** Listing quality (photos) feeds ranking, and derivatives speed up every card.

| Phase | What | Database | Why this order |
|---|---|---|---|
| **0** | **Unblock delivery.** The owner replaces the GitHub `SUPABASE_ACCESS_TOKEN`; migrations 13–15 apply (done: the Supabase GitHub integration applies them); merge the two workflows that both push migrations (done in Phase 10: only `ci.yml` remains); generate database types (`supabase gen types`) and remove `untyped()`. | none new | Without it nothing reaches production; generated types make every later phase safer. |
| **1** ✓ | **Architecture restructure** (done 14 Dec 2026; `service.ts` files and the `server-only` guard come with the first domain that needs them). `server/`, `algorithms/` and `shared/` skeletons; move domains one by one; split `home-sections.tsx`; boundary test; AGENTS.md; ADRs. | none | Foundation; no behaviour change. |
| **2** ✓ | **Location data + search foundation** (done 14 Dec 2026, except: travel times wait for the owner's Google key; keyset pagination moved to Phase 3, where ranked results replace page numbers; `unaccent` dropped because it can't be used in a stored column). District coordinates, kinds, aliases and missing areas; travel matrix filled; `pg_trgm`/`unaccent`/full-text index; `search-intent` parser; autocomplete UI; keyset pagination. | migrations 16–17 (+ generated travel times) | Customer-visible; feeds phases 3–4. |
| **3** ✓ | **Discovery engine** (done 14 Dec 2026, except: the homepage's Featured and Homes for Rent rows are ranked, but `/properties` keeps its sort options; keyset pagination moves to Phase 4 with ranked search results; there is no admin screen for `ranking_settings` yet, so weights change by SQL). `discovery_candidates` RPC; `ranking`, `discovery` and `location` modules; area picker and "use my location" (the nearest area is found in the browser, so coordinates never reach the server); homepage sections fed by the service; `ranking_settings`; evaluation tests. | migration 18 | The core of the brief. |
| **4** ✓ | **Preference learning** (done 14 Dec 2026, except: keyset pagination not added. "Best match" ranks at most the 500 newest matches in memory, so there is no deep `OFFSET` to speed up; the other sorts keep page numbers until stock is in the thousands. The browser profile reaches the server as a small cookie, read on each request and never stored). Browser profile, `user_preferences`, reset control, seen-penalty, `search_events`; ranked `/properties` results ("Best match", the new default). | migration 19 | Needs phase 3. |
| **5** ✓ | **Media module** (done 14 Dec 2026, except: the `org-public` bucket waits for a logo or agent-photo screen, which doesn't exist yet; cleanup is an admin script (`npm run media:cleanup`) rather than a cron job, because deleting other people's files needs the secret key, which the website must never hold; removed photos are still deleted at once rather than kept 30 days, since there is no undo and the bucket is public; document and evidence retention waits for the owner's decision (§11.4); resumable uploads aren't needed while photos are under 5 MB after resizing). `server/media`; upload intents (`media_uploads`, `begin/finish/cancel_media_upload`); signed upload URLs; 1600/480 px derivatives made in the browser; duplicate detection; storage paths limited to live intents; parallel uploads with retry. | migration 20 | Quality signal + speed; prerequisite for logos, agent photos and evidence. |
| **6** ✓ | **Ads** (done 14 Dec 2026, except: `property_agents` is deferred at the owner's request, so agents can't buy ads; owners and admins can. No per-visitor frequency cap across pages; no auctions; sponsored slots appear in "Best match" search and the ranked homepage only, not in the other sorts or the fallback rows; refunds are handled by hand in Paystack). Placements, packages set by the team, campaigns with review, Paystack payment, view/click/enquiry counts, `sponsored` module, results per campaign. | migration 21 | Needs discovery slots and verification (Phase 6, done). |
| **7** ✓ | **Transport** (done 14 Dec 2026, scaled to the owner's choices: flat price per vehicle type, pay at booking, transport never blocks a time, drivers arranged by hand by the team or the booking's assistant. So there is no `drivers` table, `driver` reservation or driver/vehicle recommendation; `transport-allocation` suggests a vehicle type and orders the team's work list. The booking row's `pickup_details` is still readable by the listing's organization, as before). Vehicle types, `transport_requests`, arrange and status functions, refunds, Transport page, customer sees the driver. | migration 22 | Extends the existing booking engine. |
| **8** ✓ | **Notifications** (done 14 Dec 2026, except: inspection evidence upload waits for the owner's retention decision (§11.4); no driver view, as drivers aren't accounts (Phase 7); no per-person email settings yet; WhatsApp/SMS later. The cron runs daily (Vercel Hobby limit); emails normally go out straight after the action or the next page view). In-app notifications and a header bell; email outbox with Resend; triggers for bookings, trips, ads, verification and enquiries; "My assignments" for OCHWORLD assistants. | migration 23 | Needed to run transport in practice. |
| **9** ✓ | **Assignment recommendations + performance** (done 14 Dec 2026, except: no vehicle suggestions, as company vehicles were dropped in Phase 7; Sentry waits until there are real customers (owner's choice); materialised ranking features and cache tags wait for real traffic to measure, as this row says). Assistant areas chosen by the owner; automatic pick prefers the area's assistant; area assistants see bookings in their areas; ranked suggestions with reasons for the team; Vercel functions moved to Dublin (`dub1`) next to the Supabase project (eu-west-1, Ireland). | migration 24 | Optimise once real usage exists. |
| **10** ✓ | **Clean-up and safety** (done 14 Dec 2026, owner's choice). Removed the fallbacks for migrations 16–17 (old ILIKE search, area-only suggestions), 20 (direct uploads, `addListingPhoto`, `recordVerificationDocument`) and 22 (eight-argument hold, single "Car"); listing organizations no longer read booking rows, and get a summary without customer details instead (§8.3); `database.yml` retired so only the tested `ci.yml` applies migrations. Other "not applied yet" guards (migrations 18–19, 21, 23–25) stay: they only hide features quietly. | migration 25 | Smaller code, and the plan's privacy promise kept. |
| **11** ✓ | **Privacy page + ranking settings** (done 14 Dec 2026, owner's choice; the privacy text should be checked by a lawyer, and fixed retention periods still need the owner's decision, §11.4). `/privacy` in plain language, linked in the footer, matching what the code collects; `/dashboard/operations/ranking` lets the team change ranking weights, trust and variety rules (the Phase 3 gap), saved as new versions through the existing admin-only grants. | none | Keeps the site's claims true; the team can tune ranking without SQL. |
| **12** ✓ | **Agents per listing** (done 14 Dec 2026, owner's choices: each organization opts in, agents request ads and owners pay). `property_agents`, `organizations.restrict_agents_to_assigned`, `properties.created_by`; listings, photos, enquiries, enquiry notices and ad requests follow `can_work_on_listing`. Not limited: the dashboard's inspection list (date, listing, status only) and listing view counts. | migration 26 | None. |

Each phase ends with the brief's report: what changed and why, files, database changes, tests run, remaining issues, next phase.

Each phase is small enough to review and push on its own, and nothing breaks between phases.

### Decisions needed from the owner before Phase 2

1. The list of areas to add (Gwagwalada, Dutse, Airport Road, Kuje, Karu, Nyanya, Mpape, Idu, Lokogoma is already there…), and who fills the travel-time matrix: an API batch (a few dollars) or the operations team by hand.
2. Retention periods for documents and evidence (§11.4), ideally checked by a lawyer.
3. Whether agents should be limited to assigned listings (§9, opt-in per organization).
4. Ad prices and placements to start with (Phase 6, can wait).
