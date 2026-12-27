# Inspection booking and scheduling

Status: **built 10 Dec 2026** (migrations `20261210000013_inspection_booking.sql` and `20261210000014_inspection_pay_later.sql`). Customers book and pay for a property inspection with an OCHWORLD property assistant, with optional transport.

## Switching it on

1. **Database:** CI applies migration 13 to production on push. Note the "Apply migrations" step was failing on 10 Dec 2026, so check it actually ran. The property page simply hides the booking panel until the tables exist.
2. **Operations setup** (Dashboard → Operations → Settings, platform admins only):
   - Set the real **fees** under **Operations → Settings → Inspection fees**: Physical (₦10,000 to start) and Virtual (starts at the same amount). Since migration 31 the fee includes the ride; ride options (Regular, Comfort) have no price of their own.
   - Check opening hours: Mon–Fri 9:00–17:00, Sat 10:00–15:00, Sun closed.
   - Add at least one **property assistant**: no assistant means no free times are shown.
   - Company **vehicles** are optional: since migration 22 transport never blocks a time. A free company vehicle is still reserved if there is one; otherwise the trip is arranged by hand (see Transport below).
3. **Pay later (the default, migration 14):** while Paystack isn't registered, "Require online payment" stays **off** in Operations → Settings. Customers then hold a time and press **Confirm booking**, and the team arranges payment directly (transfer or cash). In Operations, each confirmed unpaid booking has a **Mark paid** button. Turn the setting on only after step 4 is done.
4. **Payments (Paystack, later):**
   - Put `PAYSTACK_SECRET_KEY` (start with `sk_test_…`) in `.env.local` and in Vercel's server variables. **Never** use a `NEXT_PUBLIC_` variable for it.
   - Run `npm run payments:token` (add `-- --production` for the live database). Put the printed token in `INSPECTION_PAYMENT_TOKEN`, in the same places.
   - In Paystack, set the webhook URL to `https://<site>/api/paystack/webhook`.
   - Until both variables are set, a paid booking can be held but shows "Online payment isn't switched on yet". Free inspection types (price 0) work without Paystack.

Since migration 23 everyone involved gets in-app notices (the bell) and, once Resend is set up, emails. SMS and WhatsApp are not sent. Customers see everything under **Dashboard → Inspections**, and the team sees it under **Operations**.

## How it works

The **database decides availability**, not the browser:

1. **Browsing writes nothing.** `inspection_available_days` and `inspection_available_slots` are read-only. They return only the times when:
   - the property is free;
   - a suitable assistant is free (working that day and time, not on leave, and the travel gap to their other jobs fits);
   - (since migration 22, transport is offered at every free time while a vehicle type is on offer: `transport_available`).
2. **Choosing a time creates a short hold.** `hold_inspection` re-checks everything and, in one transaction, reserves:
   - the property;
   - the best-matching assistant (one who looks after the property's area first (migration 24), then fewest nearby jobs, then shortest drive from their base district); the team sees ranked suggestions on the booking page and can reassign;
   - a company vehicle, if transport was asked for and one is free; and it records a transport request (vehicle type, passengers, pickup, price).

   The hold lasts `hold_minutes` (default 15). The price is frozen on the booking at this moment.
3. **Paying confirms it.**
   - The customer pays on Paystack.
   - The website hears about the payment twice: when Paystack sends the customer back (`/inspections/payment/callback`), and from the webhook.
   - Either way it checks the payment **with Paystack directly**, then calls `record_inspection_payment`.

### No double bookings

- **Exclusion constraint:** `inspection_reservations` has `EXCLUDE USING gist (resource =, resource_id =, period &&) WHERE (is_active)`. Postgres refuses two overlapping live reservations for the same property, assistant or vehicle, even if a function had a bug.
- **One lock:** every function that reserves takes the same transaction-level advisory lock. Availability checks (including travel gaps, which a constraint can't express) and inserts therefore never interleave. Two people pressing "Reserve" at once means one wins; the other gets "that time was just taken" and the list refreshes.
- **Locked down:** customers cannot write the booking tables at all. Only the functions can, and the internal helpers aren't callable by customers.

### Time blocked per resource

| Resource | Blocks |
|---|---|
| Property | start → end (not blocked at all if group inspections are allowed) |
| Assistant | (start − prep) → end, plus a travel gap to their jobs before and after. The gap uses `inspection_travel_times` or the default buffers. A 10:00 job never blocks their afternoon. |
| Vehicle | (start − pickup drive) → (end + return drive) |

### Statuses

`held` → `confirmed` → `completed` / `no_show`. Also `cancelled`, plus `expired` (the hold ran out). Payment has its own status: `unpaid`, `pending`, `paid`, `refund_due`, `refunded` or `not_required`.

| Situation | Handling |
|---|---|
| Abandoned checkout | Expired holds are ignored at once by availability. They are marked `expired` and freed on the next booking call and by a `pg_cron` job every minute (where pg_cron is enabled). |
| Double click / resent form | Each attempt carries an idempotency key, so a repeat returns the same booking. |
| Payment after the hold ran out | Same time kept if still free. Otherwise the booking is flagged `paid_needs_new_time`, and the customer picks a new time or cancels for a refund. Nothing moves without them. |
| Duplicate webhook | Each payment reference is recorded once (`duplicate`). |
| Paid twice / underpaid / paid after cancelling | Flagged in "Needs attention" on the operations page. |
| Reschedule | The new time is reserved before the old one is released, in one transaction. If the new time is taken, nothing changes. Customers can change until `cancellation_cutoff_hours` before; admins any time. |
| Reassign assistant or vehicle | The same reserve-then-release step, and only to someone actually free. |
| Leave added over a booking | Shown as a conflict on the operations page until reassigned. |
| Cancel | Reservations freed at once; a paid booking becomes `refund_due`. Refunds are made in Paystack by the team, then marked "refunded". |

Every change is written to `inspection_booking_events`, which the customer and admins can read.

## Who sees what (RLS)

- **Customers:** their own bookings, payments and history.
- **Assistants with a linked account:** their assigned bookings (a "My jobs" screen isn't built yet).
- **The listing's organization:** bookings on its listings (read only).
- **Platform admins:** everything, including the settings tables.

## Code

| Where | What |
|---|---|
| `supabase/migrations/20261210000013_inspection_booking.sql` | Tables, constraint, functions, RLS, cron |
| `supabase/tests/rls_inspections.test.sql` | 41 checks: holds, double booking, travel gaps, expiry, payments, reschedule, cancel, permissions |
| `src/lib/inspections/` | Queries, actions (customer + admin), date formatting in Abuja time |
| `src/lib/payments/paystack.ts`, `src/app/api/paystack/webhook`, `src/app/inspections/payment/callback` | Paystack |
| `src/frontend/components/inspections/` | Booking panel, slot picker, booking actions, operations controls and settings forms |
| `src/app/dashboard/inspections`, `src/app/dashboard/operations` | Customer and operations pages |
| `scripts/payment-token.mjs` | Payment server token |

## Not built yet

- Email/SMS notifications and reminders.
- An assistant's own "My jobs" page.
- A drive-time editor for district pairs (migration 39 fills the table from OpenStreetMap roads; a pair can be corrected in SQL with `source = 'manual'`, which later runs keep).
- Automatic refunds through Paystack's API.

The simultaneous-booking guarantee comes from the constraint and the lock. The test suite checks the constraint and the rules in one session; it does not fire truly parallel requests.

## Transport (migration 22, Phase 7)

Owner's choices (14 Dec 2026): a flat price per vehicle type (Car, up to 4, to start); the customer pays with the booking; transport never blocks a time; drivers aren't accounts.

**Changed by migration 31 (owner, 18 Dec 2026):** only two inspection types, Physical and Virtual (`inspection_types.mode`; Land is inactive and hidden). A virtual inspection is a live video call with an assistant at the booked time; it uses time slots but never gets a ride (`hold_inspection` ignores a ride request for it). The ride is included in the inspection fee: `transport_categories.price_naira` must be 0 (check constraint) and bookings get `transport_price = 0`. The two ride options are **Regular** (motorcycle, 1 person) and **Comfort** (car, up to 4), in `transport_categories.vehicle`; the choice is still stored in `transport_requests` for the team. The booking page (owner, 18 Dec 2026, modelled on Hauslet's viewing request) is one short form — Physical/Virtual, date, time, ride (physical only), note, each opening its own chooser — then a booking summary with "Change" on every row, name and phone, and the total, then Confirm (the booking page). Bookings made before keep their old prices.

- **Booking:** the customer ticks "I need transport", says how many people are travelling and, if there is more than one type, picks a vehicle (the cheapest that fits is suggested). `hold_inspection` takes `p_transport_category` and `p_passengers`, freezes the price and creates a row in `transport_requests`.
- **Arranging:** under **Dashboard → Transport**, the team (all trips) or the booking's assistant (their own) records the driver's name, phone, car and a message (`arrange_transport`), then marks the trip on its way and completed (`set_transport_status`). The list is ordered by urgency (`algorithms/transport-allocation`): refunds and missed pickups first, then trips within 24 hours with no driver.
- **No car found:** "No car available" drops the transport charge on an unpaid booking, or marks the transport part for refund on a paid one; the team refunds it in Paystack and presses "Refunded" (`mark_transport_refunded`).
- **Changes:** a new time sends an arranged trip back to "being arranged"; cancelling the booking cancels the trip.
- **Privacy:** only the customer, the booking's assistant and the team can read a trip. The listing's organization can't see driver details in `transport_requests`. The booking row's own `pickup_details` is still readable by the listing's organization, as before migration 22 (the page no longer shows it to them); restricting that column is a later change.
- The old `inspection_settings.transport_price` is no longer used.


## Several homes, Start/End, ratings, Keke (migration 40, 27 Dec 2026)

- **Several homes in one trip:** up to 5 published homes in the same district, physical inspections only. The first home stays in `inspection_bookings.property_id`; the others are in `inspection_extra_homes` with their own times. Trip length = homes × type duration + drives × `same_district_travel_minutes`. The assistant is reserved for the whole trip, each home only for its own part. The ride is charged once. Availability, holding and rescheduling all use the whole trip.
- **Price rule:** the super admin (platform admin) chooses it in **Operations → Settings → Several homes in one trip** (`extra_homes_pricing`): `off` (the start: customers don't see the option), `extra_fee` (`extra_home_price` each), `full_fee` or `one_fee`. `hold_inspection` works out and freezes the price (`inspection_price`, of which `extra_homes_price`).
- **Start and End:** `start_inspection` (from an hour before, confirmed bookings) and `end_inspection` (marks it completed), for the booking's assistant or the team. Once started, the customer can't cancel or move it.
- **Ratings:** `rate_inspection`, once per completed booking, by its customer. `inspection_ratings` is readable only by platform admins (**Operations → Agent ratings**) and the customer who wrote it.
- **Keke Napep:** a third ride (`transport_categories.vehicle = 'tricycle'`, up to 3 people), switched off with no price until the super admin prices it and ticks "On offer" on **Transport**.
- **Executive** (migration 42, 28 Dec 2026): a fourth ride, a car for up to 4, also off with no price. Rides and prices come first on the Transport page (`/dashboard/transport#rides`).
- **Starting prices** (migration 43): Keke ₦5,000, Executive ₦9,000, each extra home ₦5,000, all on. Set only where nobody had priced them; the super admin changes them.
- A listing's organization sees and hears about its own home and time only. Deleting or hiding a listing also looks at trips it is an extra home on.
- Tests: `rls_inspection_trips.test.sql`.

## One booking per home, and refund notices (migration 41, 28 Dec 2026)

- A customer can't book a home (alone or in a trip) while they have a booking to come that includes it: `hold_inspection` raises `already_booked`, and the booking page shows the first booking instead of the form. Cancelled and past bookings don't count; an unfinished hold is replaced as before.
- Cancelling a paid booking tells the team ("Refund to make", or "Late cancellation: decide on the refund" inside the cut-off) and the customer. "Mark refunded" tells the customer. Refunds are still made by hand in Paystack.
- Tests: `rls_booking_guards.test.sql`.

## Reliability (migration 33, 18 Dec 2026)

What protects a time, all in the database (the website only explains):

- **Same time twice:** every booking change takes one lock (`inspection_lock`), and the exclusion constraint on `inspection_reservations` refuses two live reservations for the same property, assistant or vehicle at overlapping times. A clash is reported as "taken", never as a raw error, including against a hold that ran out but wasn't released yet.
- **Holds:** a hold lasts `inspection_settings.hold_minutes`; run-out holds are released before any new hold, reschedule, team change or payment is judged. One live hold per customer.
- **Double clicks and retries:** the same idempotency key returns the same booking. A taken time gets a fresh key, fresh times and the owner's message; the rest of the form is kept.
- **Payments:** a repeated Paystack notice (same reference) is ignored; a payment after the hold ran out confirms the same time if it is still free, otherwise the booking is flagged `paid_needs_new_time`; paying a cancelled booking flags a refund; underpaying or paying twice is flagged.
- **Cancel and reschedule:** both release or move the reservations under the lock; a new time sends an arranged trip back to "requested".
- **Drivers:** one driver (last 10 phone digits) can't have two arranged trips whose times overlap (`transport_requests_driver_no_overlap`).
- **Team changes:** assigning an assistant or vehicle must fit (`resource_unavailable` otherwise); deactivated assistants and time off show in `inspection_conflicts()`.
- **History:** `inspection_booking_events` records holds, status (with the cancel reason), moves, assistant, vehicle, payment, transport and "needs attention" changes.
- Availability is read live each time; it is never cached.
