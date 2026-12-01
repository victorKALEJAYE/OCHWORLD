# OCHWORLD Web: agent and contributor guide

Read this file before changing the application. `README.md` covers setup and routes; `docs/architecture.md` records design decisions; `docs/project-status.md` and `docs/roadmap.md` track planned work; `docs/design-system.md` defines visual conventions. When those documents disagree with current code, inspect the implementation and point out the mismatch rather than silently assuming either is current.

## Project overview

OCHWORLD is an Abuja property marketplace built as a single Next.js web app. It uses the Next.js 15 App Router, React 19, TypeScript with strict mode, Tailwind CSS 3, shadcn-style/Radix UI primitives, Zod validation, and Supabase (Postgres, Auth, and Storage). There is no separate application server or REST API: server-rendered routes read data through Supabase, server actions perform most writes, and two route handlers implement auth callback and sign-out.

Supabase Postgres is the source of truth. Row Level Security (RLS), grants, triggers, and database functions are security boundaries; frontend visibility and TypeScript role checks are not authorization. Browser and server Supabase clients use the user's session and public/publishable key. The website must never use a service-role/secret key. `scripts/` contains local administrative utilities that may use secrets; treat those separately and verify their target safeguards before running them.

## Structure and request flow

- `src/app/`: App Router layouts and pages. `(site)` contains public marketplace pages (home, properties, areas, agents, legal services, list-property); `(auth)` contains sign-in, sign-up, onboarding, password reset, and invite acceptance; `dashboard` contains signed-in overview, listing management, enquiries, and team; `auth` contains callback/sign-out route handlers. Route groups do not add URL segments.
- `src/components/`: UI. `ui/` holds reusable primitives; `layout/`, `brand/`, and `feedback/` hold shared shell, brand, loading, empty, and error UI; the remaining folders group feature components. Keep data fetching out of presentation components where practical.
- `src/lib/`: server/data and domain logic. Domain folders (`properties`, `listings`, `enquiries`, `team`, `dashboard`, `legal`, `explore`, `auth`) contain queries, actions, types, and helpers. `validations/` contains shared Zod schemas. `supabase/` is the only place that creates Supabase clients and holds the handwritten database types.
- `src/content/` and `src/config/`: curated Explore content, site settings, and generated photo configuration.
- `supabase/migrations/`: ordered, append-only schema, policy, function, grant, trigger, and storage changes. `setup-all.sql` is a convenience bootstrap; `seed.sql` is development/staging fixture content. `supabase/tests/` contains SQL security tests and a plain-Postgres compatibility shim.
- `tests/unit/`: Node built-in runner tests for app logic. `tests/support/` configures TypeScript imports for the runner.
- `scripts/`: database test harness and photo/sample/test-account utilities. Some scripts write to Supabase; inspect their target selection and safeguards before use.
- `docs/`: architecture, visual system, roadmap, status, and product reference material. `.github/workflows/`: CI and database deployment automation.

Normal data flow: browser submits a form or interaction -> server component/action -> `lib/<domain>` -> session-bound Supabase client -> Postgres policy/function/trigger. Search filters are URL query parameters parsed in `lib/properties/filters.ts`. Listing images are resized in the browser and uploaded directly to Supabase Storage; a server action validates the listing/path and stores metadata. Auth cookies are refreshed by `src/middleware.ts` through `lib/supabase/middleware.ts`.

## Data model and security

The migrations define profiles; organizations and organization memberships; platform admins; districts; properties and property images; enquiries and saved properties; organization invitations; legal requests and service catalogue; district ratings; and homepage-related listing/partner fields. Organization membership is tenancy: properties and operational records are scoped by `organization_id`. Membership roles are owner/admin/agent; platform administration is represented separately. Public listing reads are limited to published records. Contact information is exposed through a restricted view rather than broad public organization access. Storage paths are organized by organization and listing.

Before changing database-backed behavior:

1. Read the relevant migration(s), RLS policies, grants, trigger/function definitions, generated/manual types, queries, actions, and SQL tests together.
2. Add a new timestamped migration for schema changes. Never edit a migration that may have been applied. Keep `setup-all.sql` in sync if the repository's workflow expects it to be a bootstrap equivalent.
3. Preserve least privilege at both row and column level. Test anonymous, authenticated, cross-tenant, and role-specific access. Never rely only on UI checks.
4. Do not use a secret/service-role client in website code. Do not expose private contact details or enquiry data through public queries, logs, or view models.
5. If schema changes, update `src/lib/supabase/database.types.ts` and any mappers/view models that depend on the changed columns. It is currently handwritten, despite the generation command documented in its header.
6. Keep migrations, bootstrap SQL, seed data, types, and tests consistent. Do not run database mutation scripts unless explicitly requested.

## Coding conventions

- Keep dependency direction `app -> components -> lib`; `lib` must not import from `app` or `components`. Client components may use shared validation, server actions, and type-only imports, but must not call server query functions.
- Put reads in domain `queries.ts` files and writes in domain `actions.ts` files marked `"use server"`. Validate action inputs on the server with the shared Zod schemas; client validation is for feedback, not trust.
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

CI in `.github/workflows/ci.yml` runs typecheck, unit tests, build, and database security tests; migration deployment is gated on the checks for main/staging. Read workflow files before changing deployment behavior. There is also `.github/workflows/database.yml`; check for overlap with `ci.yml` before modifying migration automation. The SQL test README documents direct Supabase CLI and plain-Postgres approaches. No browser end-to-end or accessibility test suite, lint command, or formatter is currently configured. Do not claim checks passed unless they were actually run.

For debugging, start with the relevant route, its domain query/action, Supabase client and auth context, and corresponding migration/policy. Check server logs for action/query error details while keeping user errors generic. Reproduce permissions with the SQL RLS tests rather than weakening policies to make a page work.

## Preserve existing behavior

- Do not rewrite or remove existing routes, flows, policies, data, or UI behavior as incidental cleanup. Make the smallest focused change and describe intentional behavior changes.
- Do not change the database or run migrations/seeds/admin scripts unless the user explicitly asks for that work. Do not install dependencies unless needed and authorized.
- Preserve URL-driven property search, public browsing without sign-in, auth redirects, onboarding, tenant isolation, enquiry privacy, and direct image upload rules.
- Do not start unrelated roadmap work. The user must approve implementation work separately when the task is an audit or initialization.
- Before concluding, summarize affected files, verification actually performed, known limitations, and documentation discrepancies that matter.

## Current audit notes (2026-12-01)

- `docs/project-status.md` says the super-admin dashboard is not started, while current routes include admin-capable district-rating UI and migrations include legal services, legal request administration policies, ratings, and homepage controls. The roadmap is newer and describes several of these; reconcile status docs when product scope is next reviewed.
- `docs/roadmap.md` and `docs/project-status.md` use different phase numbering/statuses, and `README.md`'s short feature summary is older than the current routes and migrations (legal services/Explore and homepage layers). Verify documentation against code before relying on those summaries.
- The two GitHub workflow files both appear to apply migrations to Supabase on `main`; `ci.yml` also has gated staging/production migration jobs. Review possible duplicate/concurrent deployment behavior before changing CI or database workflows.
- Project documentation identifies no enquiry/legal-request rate limiting, no `/terms` or `/privacy` routes, and pending admin UI for homepage hot deals/premium partners. The architecture docs also identify a full script CSP, browser end-to-end tests, accessibility audit, linting, and formatting as future work.
- Database type definitions are handwritten; keep them synchronized with migrations and consider generation as a separately reviewed maintenance task.

