# 0004. Booking correctness stays in Postgres

**Status:** Proposed (14 Dec 2026), confirming the design of migration 13.

## Context
Inspections reserve a property, an assistant, and optionally a vehicle (and later a driver). Simultaneous requests must never double-book. Holds expire, and payments may arrive twice.

## Decision
These guarantees stay in the database:
- the `inspection_reservations` GiST exclusion constraint;
- atomic hold, confirm, reschedule and cancel functions with idempotency keys;
- unique payment references.

TypeScript modules (`availability`, `assignment`, `transport-allocation`) only present results and recommend assignments. They are never the source of truth.

New resources (drivers) join the same reservation table, and transport is a separate `transport_requests` record linked to the booking.

## Alternatives
- **Application-level locking or checks.** These race under concurrency and on serverless.
- **A separate scheduling service.** Adds a distributed transaction problem.

## Revisit when
Route optimisation across many assistants is needed. That would be an advisory layer on top of this, not a replacement.
