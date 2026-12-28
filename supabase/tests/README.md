# Database tests

Two suites, each printing `PASS`/`FAIL` per check:

- `rls_listings.test.sql`: public access to listings, enquiries, saved properties, contact privacy and data constraints (migration 2).
- `rls_management.test.sql`: listing management, featuring, invitations and team list (migration 5).
- `rls_inspections.test.sql`: inspection booking: holds, double-booking protection, travel gaps, expiry, payments, reschedule, cancel and who sees what (migration 13).
- `rls_onboarding.test.sql`: profile step, private verification documents, submit/approve/reject, review queue, append-only audit log and the unverified publish limit (migration 15).
- `rls_tenancy.test.sql`: tenant isolation and roles across two organizations, an agent, a seeker and a platform admin; onboarding; storage uploads (migration 3).
- `rls_booking_map.test.sql`: exact locations only for the customer and assistant of a confirmed physical booking; pickup spots: who sets, sees and when they are deleted (migration 44).
- `rls_media.test.sql`: upload intents: who may start, upload, finish and cancel; storage paths; duplicates; limits; expiry and the cleanup list (migration 20).
- `rls_ads.test.sql`: sponsored listings: packages (team only), who may request, cancel and pay; review and pause; payment outcomes (activated, duplicate, underpaid, needs attention) with the server token; what the public candidate list exposes; view/click counting limits; organic ranking functions never read ad tables (migration 21).
- `rls_transport.test.sql`: vehicle types and prices; transport requests created with bookings; who can see pickup and driver details (customer, the booking's assistant, the team; not the listing's organization or other assistants); arranging, status steps, unavailable with and without payment, refunds; reschedule and cancel (migration 22).
- `rls_notifications.test.sql`: who is notified of bookings, moves, cancellations, trips, enquiries, ads and verification; what each notice may contain (no customer details for listing owners, no enquiry text in emails); reading and marking only one's own; the email outbox with the server token, leases, retries and giving up (migration 23).
- `rls_assistant_areas.test.sql`: the automatic pick prefers the area's assistant and falls back when they are busy; area assistants see confirmed bookings in their areas (not others' holds, not other areas); only the team gets assignment options; assistants can't change their own areas (migration 24).
- `rls_booking_privacy.test.sql`: the listing's organization can't read booking rows or history, gets a summary with no customer details, and outsiders and guests get nothing (migration 25).

 Each run is wrapped in a transaction and rolled back, so it leaves no data behind.

## With the Supabase CLI (recommended)

```bash
supabase db reset                      # applies migrations + seed.sql locally
psql "$(supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '\"')" \
  -f supabase/tests/rls_listings.test.sql -f supabase/tests/rls_tenancy.test.sql -f supabase/tests/rls_management.test.sql | grep -E "PASS|FAIL"
```

## With plain PostgreSQL 15+

`plain-postgres-shim.sql` creates the minimum Supabase pieces the migrations
need (`anon`/`authenticated` roles, `auth.users`, `auth.uid()`,
`storage.buckets`, `storage.objects`). **Test databases only.**

```bash
createdb och_test
for f in supabase/tests/plain-postgres-shim.sql supabase/migrations/*.sql supabase/seed.sql; do
  psql -d och_test -v ON_ERROR_STOP=1 -q -f "$f"
done
psql -d och_test -q -f supabase/tests/rls_listings.test.sql -f supabase/tests/rls_tenancy.test.sql -f supabase/tests/rls_management.test.sql 2>&1 | grep -E "PASS|FAIL"
```

Last run (Phase 5, PostgreSQL 16): listings 27/27, tenancy 49/49, management 30/30 passed.
