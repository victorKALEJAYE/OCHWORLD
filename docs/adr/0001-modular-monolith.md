# 0001. Modular monolith on Vercel + Supabase

**Status:** Proposed (14 Dec 2026)

## Context
The brief asks for clear frontend, backend, algorithm and infrastructure boundaries, and low cost now with room to grow. The app is one Next.js project (about 17k lines) on Vercel, using Supabase for Postgres, Auth and Storage.

## Decision
Keep one deployable application and separate responsibilities by folder and import rules:
- `app/`: routes only;
- `components/`: UI only;
- `server/<domain>`: server-only reads, writes and orchestration;
- `algorithms/<module>`: pure TypeScript;
- `shared/`: types, validation, formatting.

A unit test checks the import rules in CI. Atomic multi-row operations remain Postgres functions called by RPC.

## Alternatives
- **Separate REST API service.** Duplicates auth and validation, adds a network hop and a second deployment, and has no consumer today.
- **Microservices.** Operational cost far above current needs.
- **Leave `lib/` as is and only add `algorithms/`.** Cheaper, but keeps ranking and ordering scattered across pages.

## Revisit when
- a native mobile app or partner API needs a stable public contract;
- background work exceeds serverless time limits;
- separate teams own separate domains.
