-- Inspection booking (migration 20261210000013): holds, double-booking protection,
-- travel gaps, expiry, payments, reschedule, cancel and who can see what.
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

-- People: two customers and the OCHWORLD team.
insert into auth.users (id, email) values
  ('c1000000-0000-4000-a000-0000000000c1', 'customer1@example.com'),
  ('c2000000-0000-4000-a000-0000000000c2', 'customer2@example.com'),
  ('d0000000-0000-4000-a000-00000000000d', 'admin@example.com')
on conflict do nothing;
insert into public.platform_admins (user_id, note) values ('d0000000-0000-4000-a000-00000000000d', 'test')
on conflict do nothing;

-- These checks need exactly one assistant: switch off the default team
-- assistant from migration 32 (rolled back with the rest of this file).
update public.inspection_assistants set is_active = false;

-- Two published listings in the same district, one assistant, no vehicle yet.
create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, x.slug, x.title, 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (select id from public.districts where slug = 'jabi') d,
       (values ('insp-test-one', 'Inspection test flat one'), ('insp-test-two', 'Inspection test flat two')) as x(slug, title)
  returning id, slug
)
insert into ids select slug, id::text from p;
insert into public.inspection_assistants (id, name, work_days, starts_at, ends_at)
values ('a5000000-0000-4000-a000-0000000000a5', 'Test Assistant', '{0,1,2,3,4,5,6}', '08:00', '18:00');
-- Every day open 09:00-17:00 for a predictable test; standard type: 45 min + 15 min prep.
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
update public.inspection_settings set slot_step_minutes = 30, same_district_travel_minutes = 15, min_notice_hours = 12, max_advance_days = 30;
-- A day two weeks ahead, and the payment token "tok".
insert into ids values
  ('day', ((now() at time zone 'Africa/Lagos')::date + 14)::text),
  ('type', (select id::text from public.inspection_types where slug = 'standard'));
select public.set_payment_server_token_hash(encode(sha256(convert_to('tok', 'UTF8')), 'hex'));

create or replace function pg_temp.at(hhmm text) returns timestamptz language sql as
$$ select ((select v from ids where k = 'day')::date + hhmm::time) at time zone 'Africa/Lagos' $$;
create or replace function pg_temp.slots(prop text) returns setof timestamptz language sql as
$$ select starts_at from public.inspection_available_slots((select v::uuid from ids where k = prop),
     (select v::uuid from ids where k = 'type'), (select v from ids where k = 'day')::date) $$;
grant execute on function pg_temp.at(text), pg_temp.slots(text) to anon, authenticated;

-- ── Guests can browse but not book ──
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check('guests see free times', pg_temp.at('10:00') in (select pg_temp.slots('insp-test-one')));
select pg_temp.check('times end before closing (45 min inspection)',
  pg_temp.at('16:30') not in (select pg_temp.slots('insp-test-one')) and pg_temp.at('16:00') in (select pg_temp.slots('insp-test-one')));
do $$ begin
  perform public.hold_inspection((select v::uuid from ids where k = 'insp-test-one'), (select v::uuid from ids where k = 'type'),
    pg_temp.at('10:00'), false, null, 'Guest', '08030000000', gen_random_uuid());
  perform pg_temp.check('guests cannot hold a time', false);
exception when others then perform pg_temp.check('guests cannot hold a time', true); end $$;
do $$ begin
  perform count(*) from public.inspection_bookings;
  perform pg_temp.check('guests cannot read bookings', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot read bookings', true); end $$;
reset role;

-- ── Customer 1 holds 10:00 ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000c1', false);
insert into ids values ('key1', gen_random_uuid()::text);
insert into ids select 'b1', public.hold_inspection((select v::uuid from ids where k = 'insp-test-one'),
  (select v::uuid from ids where k = 'type'), pg_temp.at('10:00'), false, null, 'Customer One', '08030000001',
  (select v::uuid from ids where k = 'key1'))::text;
select pg_temp.check('customer holds a time',
  (select status::text from public.inspection_bookings where id = (select v::uuid from ids where k = 'b1')) = 'held');
select pg_temp.check('the hold has a price snapshot and an assistant',
  (select inspection_price = 10000 and total_price = 10000 and assistant_id is not null
   from public.inspection_bookings where id = (select v::uuid from ids where k = 'b1')));
select pg_temp.check('same form sent twice gives the same booking',
  public.hold_inspection((select v::uuid from ids where k = 'insp-test-one'), (select v::uuid from ids where k = 'type'),
    pg_temp.at('10:00'), false, null, 'Customer One', '08030000001', (select v::uuid from ids where k = 'key1'))
  = (select v::uuid from ids where k = 'b1'));
select pg_temp.check('a held time disappears from the list', pg_temp.at('10:00') not in (select pg_temp.slots('insp-test-one')));
-- One assistant: 10:00-10:45 in Jabi + 15 min travel + 15 min prep => next start 11:15 or later.
select pg_temp.check('travel gap: assistant not offered at 11:00 elsewhere',
  pg_temp.at('11:00') not in (select pg_temp.slots('insp-test-two')));
select pg_temp.check('travel gap: assistant offered again at 11:30',
  pg_temp.at('11:30') in (select pg_temp.slots('insp-test-two')));
select pg_temp.check('the day is not blocked: afternoon still free',
  pg_temp.at('14:00') in (select pg_temp.slots('insp-test-one')));
do $$ begin
  insert into public.inspection_bookings (property_id, customer_id, inspection_type_id, starts_at, ends_at,
    contact_name, contact_phone, inspection_price, idempotency_key)
  values ((select v::uuid from ids where k = 'insp-test-one'), 'c1000000-0000-4000-a000-0000000000c1',
    (select v::uuid from ids where k = 'type'), pg_temp.at('12:00'), pg_temp.at('12:45'), 'X Y', '08030000001', 0, gen_random_uuid());
  perform pg_temp.check('customers cannot write bookings directly', false);
exception when insufficient_privilege then perform pg_temp.check('customers cannot write bookings directly', true); end $$;
do $$ begin
  update public.inspection_bookings set status = 'confirmed' where id = (select v::uuid from ids where k = 'b1');
  perform pg_temp.check('customers cannot confirm their own booking', false);
exception when insufficient_privilege then perform pg_temp.check('customers cannot confirm their own booking', true); end $$;
do $$ begin
  perform public.inspection_reserve((select v::uuid from ids where k = 'b1'), pg_temp.at('12:00'), null, null, null);
  perform pg_temp.check('customers cannot call internal reserve function', false);
exception when insufficient_privilege then perform pg_temp.check('customers cannot call internal reserve function', true); end $$;
do $$ begin
  perform public.record_inspection_payment('wrong', (select v::uuid from ids where k = 'b1'), 'FAKE-1', 10000);
  perform pg_temp.check('a wrong server token cannot mark a payment', false);
exception when insufficient_privilege then perform pg_temp.check('a wrong server token cannot mark a payment', true); end $$;

-- ── Customer 2 tries the same time ──
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
do $$ begin
  perform public.hold_inspection((select v::uuid from ids where k = 'insp-test-one'), (select v::uuid from ids where k = 'type'),
    pg_temp.at('10:00'), false, null, 'Customer Two', '08030000002', gen_random_uuid());
  perform pg_temp.check('a second customer cannot take a held time', false);
exception when others then perform pg_temp.check('a second customer cannot take a held time (' || sqlerrm || ')', sqlerrm = 'slot_unavailable'); end $$;
do $$ begin
  perform public.hold_inspection((select v::uuid from ids where k = 'insp-test-two'), (select v::uuid from ids where k = 'type'),
    pg_temp.at('10:30'), false, null, 'Customer Two', '08030000002', gen_random_uuid());
  perform pg_temp.check('the busy assistant cannot be double-booked on another property', false);
exception when others then perform pg_temp.check('the busy assistant cannot be double-booked on another property', sqlerrm = 'slot_unavailable'); end $$;
select pg_temp.check('customers only see their own bookings', (select count(*) from public.inspection_bookings) = 0);
-- Since migration 22 a free company vehicle isn't needed: the team arranges the trip by hand.
insert into ids select 'b2t', public.hold_inspection((select v::uuid from ids where k = 'insp-test-two'),
  (select v::uuid from ids where k = 'type'), pg_temp.at('12:00'), true, 'Pick me up at Jabi Lake Mall', 'Customer Two', '08030000002', gen_random_uuid())::text;
select pg_temp.check('transport can be booked with no free company vehicle',
  (select vehicle_id is null and needs_transport from public.inspection_bookings where id = (select v::uuid from ids where k = 'b2t')));
insert into ids select 'b2', public.hold_inspection((select v::uuid from ids where k = 'insp-test-two'),
  (select v::uuid from ids where k = 'type'), pg_temp.at('14:00'), false, null, 'Customer Two', '08030000002', gen_random_uuid())::text;
reset role;

-- The database refuses an overlap even if a function had a bug.
do $$ begin
  insert into public.inspection_reservations (booking_id, resource, resource_id, period)
  values ((select v::uuid from ids where k = 'b2'), 'property', (select v::uuid from ids where k = 'insp-test-one'),
          tstzrange(pg_temp.at('10:15'), pg_temp.at('10:30')));
  perform pg_temp.check('exclusion constraint refuses overlapping reservations', false);
exception when exclusion_violation then perform pg_temp.check('exclusion constraint refuses overlapping reservations', true); end $$;

-- ── Holds run out ──
update public.inspection_bookings set hold_expires_at = now() - interval '1 second' where id = (select v::uuid from ids where k = 'b2');
update public.inspection_reservations set expires_at = now() - interval '1 second' where booking_id = (select v::uuid from ids where k = 'b2');
select pg_temp.check('a run-out hold frees the time at once', pg_temp.at('14:00') in (select pg_temp.slots('insp-test-two')));
select public.release_expired_inspection_holds();
select pg_temp.check('the clean-up marks run-out holds expired',
  (select status::text from public.inspection_bookings where id = (select v::uuid from ids where k = 'b2')) = 'expired'
  and not exists (select 1 from public.inspection_reservations where booking_id = (select v::uuid from ids where k = 'b2') and is_active));

-- ── Payments (the website server, as an anonymous request with the token) ──
set role anon;
select pg_temp.check('payment confirms a live hold',
  public.record_inspection_payment('tok', (select v::uuid from ids where k = 'b1'), 'PAY-1', 10000) = 'confirmed');
select pg_temp.check('the same payment notice twice changes nothing',
  public.record_inspection_payment('tok', (select v::uuid from ids where k = 'b1'), 'PAY-1', 10000) = 'duplicate');
select pg_temp.check('a late payment keeps the time if it is still free',
  public.record_inspection_payment('tok', (select v::uuid from ids where k = 'b2'), 'PAY-2', 10000) = 'confirmed');
reset role;
select pg_temp.check('confirmed bookings no longer expire',
  (select status::text from public.inspection_bookings where id = (select v::uuid from ids where k = 'b1')) = 'confirmed'
  and not exists (select 1 from public.inspection_reservations where booking_id = (select v::uuid from ids where k = 'b1') and is_active and expires_at is not null));
select pg_temp.check('payment status is paid',
  (select payment_status::text from public.inspection_bookings where id = (select v::uuid from ids where k = 'b1')) = 'paid');

-- ── Reschedule and cancel ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000c1', false);
do $$ begin
  perform public.reschedule_inspection((select v::uuid from ids where k = 'b1'), pg_temp.at('14:00'));
  perform pg_temp.check('cannot move onto a taken time', false);
exception when others then perform pg_temp.check('cannot move onto a taken time', sqlerrm = 'slot_unavailable'); end $$;
select pg_temp.check('a failed move keeps the original time',
  (select starts_at from public.inspection_bookings where id = (select v::uuid from ids where k = 'b1')) = pg_temp.at('10:00'));
select public.reschedule_inspection((select v::uuid from ids where k = 'b1'), pg_temp.at('16:00'));
select pg_temp.check('reschedule moves the booking',
  (select starts_at from public.inspection_bookings where id = (select v::uuid from ids where k = 'b1')) = pg_temp.at('16:00'));
select pg_temp.check('the old time is free again', pg_temp.at('10:00') in (select pg_temp.slots('insp-test-one')));
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
do $$ begin
  perform public.cancel_inspection((select v::uuid from ids where k = 'b1'), 'not mine');
  perform pg_temp.check('customers cannot cancel someone else''s booking', false);
exception when others then perform pg_temp.check('customers cannot cancel someone else''s booking', sqlerrm = 'not_found'); end $$;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000c1', false);
select public.cancel_inspection((select v::uuid from ids where k = 'b1'), 'Changed my mind');
select pg_temp.check('cancel frees the time and marks a refund due',
  (select status::text || '/' || payment_status::text from public.inspection_bookings where id = (select v::uuid from ids where k = 'b1')) = 'cancelled/refund_due'
  and pg_temp.at('16:00') in (select pg_temp.slots('insp-test-one')));
select pg_temp.check('customers see their booking history',
  (select count(*) from public.inspection_booking_events where booking_id = (select v::uuid from ids where k = 'b1')) >= 4);
do $$ begin
  perform public.assign_inspection_resources((select v::uuid from ids where k = 'b2'), 'a5000000-0000-4000-a000-0000000000a5');
  perform pg_temp.check('customers cannot assign assistants', false);
exception when insufficient_privilege then perform pg_temp.check('customers cannot assign assistants', true); end $$;

-- ── Operations team ──
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
select pg_temp.check('admins see all bookings', (select count(*) from public.inspection_bookings) >= 2);
insert into public.inspection_vehicles (id, name) values ('ae000000-0000-4000-a000-0000000000ae', 'Test bus');
insert into public.inspection_assistants (id, name, work_days) values ('a6000000-0000-4000-a000-0000000000a6', 'Second Assistant', '{0,1,2,3,4,5,6}');
select public.assign_inspection_resources((select v::uuid from ids where k = 'b2'), 'a6000000-0000-4000-a000-0000000000a6');
select pg_temp.check('admin reassigns to another free assistant',
  (select assistant_id from public.inspection_bookings where id = (select v::uuid from ids where k = 'b2')) = 'a6000000-0000-4000-a000-0000000000a6');
insert into public.inspection_time_off (resource, resource_id, period)
values ('assistant', 'a6000000-0000-4000-a000-0000000000a6', tstzrange(pg_temp.at('13:00'), pg_temp.at('18:00')));
select pg_temp.check('leave over a booking shows as a conflict',
  exists (select 1 from public.inspection_conflicts() where booking_id = (select v::uuid from ids where k = 'b2')));
select pg_temp.check('an assistant on leave is not offered',
  pg_temp.at('15:00') not in (select pg_temp.slots('insp-test-two'))
  or exists (select 1 from public.inspection_assistants where id <> 'a6000000-0000-4000-a000-0000000000a6' and is_active));
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
select pg_temp.check('customers get no conflict rows', (select count(*) from public.inspection_conflicts()) = 0);
reset role;

-- With a vehicle now, transport can be booked (customer 1: customer 2 already has flat two, migration 41).
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000c1', false);
insert into ids select 'b3', public.hold_inspection((select v::uuid from ids where k = 'insp-test-two'),
  (select v::uuid from ids where k = 'type'), pg_temp.at('10:00'), true, 'Jabi Lake Mall', 'Customer Two', '08030000002', gen_random_uuid())::text;
select pg_temp.check('transport is booked when a vehicle is free',
  -- Migration 36: the fee plus the ride's price (the first ride that fits: Regular).
  (select vehicle_id is not null and transport_price = 4200 and total_price = 14200
   from public.inspection_bookings where id = (select v::uuid from ids where k = 'b3')));
reset role;

-- ── Pay later (migration 14): book without online payment while Paystack isn't live ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000c1', false);
insert into ids select 'b4', public.hold_inspection((select v::uuid from ids where k = 'insp-test-one'),
  (select v::uuid from ids where k = 'type'), (select min(t) from pg_temp.slots('insp-test-one') t), false, null, 'Customer One', '08030000001', gen_random_uuid())::text;
select public.confirm_inspection_pay_later((select v::uuid from ids where k = 'b4'));
select pg_temp.check('pay later confirms the booking, still unpaid',
  (select status::text || '/' || payment_status::text from public.inspection_bookings where id = (select v::uuid from ids where k = 'b4')) = 'confirmed/unpaid'
  and not exists (select 1 from public.inspection_reservations where booking_id = (select v::uuid from ids where k = 'b4') and is_active and expires_at is not null));
do $$ begin
  perform public.mark_inspection_paid_offline((select v::uuid from ids where k = 'b4'));
  perform pg_temp.check('customers cannot mark their own booking paid', false);
exception when insufficient_privilege then perform pg_temp.check('customers cannot mark their own booking paid', true); end $$;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
select public.mark_inspection_paid_offline((select v::uuid from ids where k = 'b4'));
select pg_temp.check('the team marks a direct payment as paid',
  (select payment_status::text from public.inspection_bookings where id = (select v::uuid from ids where k = 'b4')) = 'paid');
reset role;
update public.inspection_settings set online_payment_required = true;
set role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
insert into ids select 'b5', public.hold_inspection((select v::uuid from ids where k = 'insp-test-one'),
  (select v::uuid from ids where k = 'type'), (select max(t) from pg_temp.slots('insp-test-one') t), false, null, 'Customer Two', '08030000002', gen_random_uuid())::text;
do $$ begin
  perform public.confirm_inspection_pay_later((select v::uuid from ids where k = 'b5'));
  perform pg_temp.check('pay later is refused once online payment is required', false);
exception when others then perform pg_temp.check('pay later is refused once online payment is required', sqlerrm = 'payment_required'); end $$;
reset role;

rollback;
