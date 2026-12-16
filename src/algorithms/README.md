# src/algorithms

Pure, deterministic TypeScript for OCHWORLD's decision logic: ranking, location relevance, search-intent parsing, sponsored-slot selection, and assignment recommendations. See the proposal in `docs/plans/2026-12-architecture-proposal.md` §4 and ADR-0002 to ADR-0005.

Modules are added in the phase that needs them (search intent and location in Phase 2, ranking and discovery in Phase 3…). Empty placeholders aren't created ahead of time.

## Contract for every module (`src/algorithms/<module>/`)

| File | Contents |
|---|---|
| `index.ts` | The public interface: input/output types and functions. Other modules and `backend/` import **only** this file. |
| `config.ts` | Default weights, limits and thresholds. Values an admin may tune are overridden from a settings table by the caller, not read here. |
| `*.ts` | Implementation. |
| `README.md` | Responsibility, inputs, outputs, business rules, and how it is evaluated. |
| `tests/unit/algorithms/<module>.test.ts` | Unit tests, including the scenario table from the proposal. |

## Rules (checked by `tests/unit/architecture.test.ts`)

- No React, Next.js or Supabase imports, and nothing from `app/`, `frontend/components/`, `backend/` or `frontend/client/`. Only *types* from `shared/`.
- No I/O. The caller (`backend/<domain>/service.ts`) fetches data, passes it in and stores or renders the result.
- Same input, same output. Randomness takes an explicit seed.
- Return reasons alongside scores, so results can be explained and debugged.
- Booking correctness is **not** decided here (ADR-0004). Availability and assignment modules explain and recommend on top of the database functions.
