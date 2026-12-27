-- Transport for inspections (migration 22): vehicle types and prices, transport
-- requests, who may arrange trips and who may see pickup and driver details.
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

-- People: two customers, the team, an assistant with an account, another
-- assistant's account, and an owner of the listing's organization.
insert into auth.users (id, email) values
  ('c1000000-0000-4000-a000-0000000000c1', 'tr.customer1@example.com'),
  ('c2000000-0000-4000-a000-0000000000c2', 'tr.customer2@example.com'),
  ('d0000000-0000-4000-a000-00000000000d', 'tr.admin@example.com'),
  ('e1000000-0000-4000-a000-0000000000e1', 'tr.assistant@example.com'),
  ('e2000000-0000-4000-a000-0000000000e2', 'tr.other.assistant@example.com'),
  ('f1000000-0000-4000-a000-0000000000f1', 'tr.owner@example.com')
on conflict do nothing;
insert into public.platform_admins (user_id, note) values ('d0000000-0000-4000-a000-00000000000d', 'test')
on conflict do nothing;
insert into public.organization_members (organization_id, user_id, role)
values ('00000000-0000-4000-a000-000000000001', 'f1000000-0000-4000-a000-0000000000f1', 'owner')
on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, 'transport-test-flat', 'Transport test flat', 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (select id from public.districts where slug = 'jabi') d
  returning id
)
insert into ids select 'prop', id::text from p;
-- Only one assistant works, so every booking here goes to them.
update public.inspection_assistants set is_active = false;
insert into public.inspection_assistants (id, user_id, name, work_days, starts_at, ends_at) values
  ('a5000000-0000-4000-a000-0000000000a5', 'e1000000-0000-4000-a000-0000000000e1', 'Transport Assistant', '{0,1,2,3,4,5,6}', '08:00', '18:00');
insert into public.inspection_assistants (id, user_id, name, is_active) values
  ('a6000000-0000-4000-a000-0000000000a6', 'e2000000-0000-4000-a000-0000000000e2', 'Inactive Assistant', false);
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false;
insert into public.transport_categories (id, name, seats, price_naira, sort_order)
values ('7c000000-0000-4000-a000-00000000007c', 'Test minibus', 12, 3000, 9);
insert into ids values
  ('day', ((now() at time zone 'Africa/Lagos')::date + 14)::text),
  ('type', (select id::text from public.inspection_types where slug = 'standard')),
  ('car', (select id::text from public.transport_categories where name = 'Comfort'));
select public.set_payment_server_token_hash(encode(sha256(convert_to('tok', 'UTF8')), 'hex'));

create or replace function pg_temp.at(hhmm text) returns timestamptz language sql as
$$ select ((select v from ids where k = 'day')::date + hhmm::time) at time zone 'Africa/Lagos' $$;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.at(text), pg_temp.id(text) to anon, authenticated;

-- Migration 31: Regular (motorcycle) and Comfort (car); migration 36 gives them prices.
select pg_temp.check('Regular and Comfort are the ride options, with their prices',
  (select seats = 4 and price_naira = 5800 and vehicle = 'car' and is_active from public.transport_categories where name = 'Comfort')
  and (select seats = 1 and price_naira = 4200 and vehicle = 'motorcycle' and is_active from public.transport_categories where name = 'Regular'));
select pg_temp.check('free times offer transport while a type is on offer',
  (select bool_and(transport_available) from public.inspection_available_slots(pg_temp.id('prop'), pg_temp.id('type'), (select v from ids where k = 'day')::date)));

-- ── Guests ──
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check('guests see active vehicle types and prices', (select count(*) from public.transport_categories where name = 'Comfort') = 1);
do $$ begin
  perform count(*) from public.transport_requests;
  perform pg_temp.check('guests cannot read transport requests', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot read transport requests', true); end $$;
do $$ begin
  insert into public.transport_categories (name, seats, price_naira) values ('Guest car', 4, 1);
  perform pg_temp.check('guests cannot add vehicle types', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot add vehicle types', true); end $$;
reset role;

-- ── Customer 1 books with a minibus for 6 ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000c1', false);
insert into ids select 'b1', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), pg_temp.at('10:00'), true,
  'Jabi Lake Mall gate 2', 'Customer One', '08030000001', gen_random_uuid(), '7c000000-0000-4000-a000-00000000007c', 6)::text;
select pg_temp.check('the ride''s price is added to the booking price',
  (select transport_price = 3000 and total_price = inspection_price + 3000 from public.inspection_bookings where id = pg_temp.id('b1')));
select pg_temp.check('a transport request is created with a snapshot',
  (select category_name = 'Test minibus' and passengers = 6 and price_naira = 3000 and status = 'requested'
     and pickup_details = 'Jabi Lake Mall gate 2'
   from public.transport_requests where booking_id = pg_temp.id('b1')));
insert into ids select 'r1', id::text from public.transport_requests where booking_id = pg_temp.id('b1');
do $$ begin
  perform public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), pg_temp.at('14:00'), true,
    'Wuse 2', 'Customer One', '08030000001', gen_random_uuid(), pg_temp.id('car'), 5);
  perform pg_temp.check('more passengers than seats is refused', false);
exception when others then perform pg_temp.check('more passengers than seats is refused', sqlerrm = 'invalid_details'); end $$;
do $$ begin
  perform public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), pg_temp.at('14:00'), true,
    '   ', 'Customer One', '08030000001', gen_random_uuid());
  perform pg_temp.check('transport needs a pickup place', false);
exception when others then perform pg_temp.check('transport needs a pickup place', sqlerrm = 'invalid_details'); end $$;
do $$ begin
  update public.transport_requests set price_naira = 0 where id = pg_temp.id('r1');
  perform pg_temp.check('customers cannot change their transport request', false);
exception when insufficient_privilege then perform pg_temp.check('customers cannot change their transport request', true); end $$;
do $$ begin
  perform public.arrange_transport(pg_temp.id('r1'), 'Myself', '08030000001');
  perform pg_temp.check('customers cannot arrange their own trip', false);
exception when insufficient_privilege then perform pg_temp.check('customers cannot arrange their own trip', true); end $$;
select public.confirm_inspection_pay_later(pg_temp.id('b1'));
reset role;

-- ── Customer 2: no type given, cheapest that fits; other people's trips are hidden ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
select pg_temp.check('customers cannot see other customers'' trips', (select count(*) from public.transport_requests) = 0);
insert into ids select 'b2', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), pg_temp.at('14:00'), true,
  'Garki Area 11', 'Customer Two', '08030000002', gen_random_uuid(), null, 3)::text;
select pg_temp.check('without a type, the first option that fits is used',
  (select category_name from public.transport_requests where booking_id = pg_temp.id('b2')) = 'Comfort');
insert into ids select 'r2', id::text from public.transport_requests where booking_id = pg_temp.id('b2');
reset role;

-- ── The listing's organization sees neither the booking row nor the trip (migration 25) ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'f1000000-0000-4000-a000-0000000000f1', false);
select pg_temp.check('the listing owner cannot read the booking row (customer details)',
  not exists (select 1 from public.inspection_bookings where id = pg_temp.id('b1')));
select pg_temp.check('the listing owner cannot see pickup or driver details', (select count(*) from public.transport_requests) = 0);
do $$ begin
  perform public.arrange_transport(pg_temp.id('r1'), 'Owner Driver', '08030000009');
  perform pg_temp.check('the listing owner cannot arrange trips', false);
exception when insufficient_privilege then perform pg_temp.check('the listing owner cannot arrange trips', true); end $$;
reset role;

-- ── Another assistant sees nothing ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'e2000000-0000-4000-a000-0000000000e2', false);
select pg_temp.check('an assistant not on the booking sees no trips', (select count(*) from public.transport_requests) = 0);
do $$ begin
  perform public.arrange_transport(pg_temp.id('r1'), 'Some Driver', '08030000009');
  perform pg_temp.check('an assistant not on the booking cannot arrange it', false);
exception when insufficient_privilege then perform pg_temp.check('an assistant not on the booking cannot arrange it', true); end $$;
reset role;

-- ── The booking's assistant arranges and runs the trip ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'e1000000-0000-4000-a000-0000000000e1', false);
select pg_temp.check('the booking''s assistant sees its trip', exists (select 1 from public.transport_requests where id = pg_temp.id('r1')));
do $$ begin
  perform public.arrange_transport(pg_temp.id('r2'), 'Driver Two', '08030000022');
  perform pg_temp.check('a trip on a booking that is only held cannot be arranged', false);
exception when others then perform pg_temp.check('a trip on a booking that is only held cannot be arranged', sqlerrm = 'cannot_change'); end $$;
do $$ begin
  perform public.arrange_transport(pg_temp.id('r1'), 'X', '1');
  perform pg_temp.check('driver name and phone are required', false);
exception when others then perform pg_temp.check('driver name and phone are required', sqlerrm = 'invalid_details'); end $$;
select public.arrange_transport(pg_temp.id('r1'), 'Musa Driver', '08031112222', 'White Toyota Hiace ABC-123', 'Driver calls 30 minutes before');
select pg_temp.check('the trip is arranged with driver details',
  (select status = 'arranged' and driver_name = 'Musa Driver' and vehicle_details = 'White Toyota Hiace ABC-123' and arranged_by is not null
   from public.transport_requests where id = pg_temp.id('r1')));
do $$ begin
  perform public.set_transport_status(pg_temp.id('r1'), 'completed');
  perform pg_temp.check('a trip cannot jump from arranged to completed', false);
exception when others then perform pg_temp.check('a trip cannot jump from arranged to completed', sqlerrm = 'cannot_change'); end $$;
select public.set_transport_status(pg_temp.id('r1'), 'en_route');
select pg_temp.check('the trip is on its way', (select status::text from public.transport_requests where id = pg_temp.id('r1')) = 'en_route');
reset role;

-- ── The customer sees the driver ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000c1', false);
select pg_temp.check('the customer sees who is driving',
  (select driver_name = 'Musa Driver' and driver_phone = '08031112222' from public.transport_requests where id = pg_temp.id('r1')));
select pg_temp.check('the booking history records transport changes',
  (select count(*) from public.inspection_booking_events where booking_id = pg_temp.id('b1') and event = 'transport') >= 2);
reset role;

-- ── Reschedule sends the trip back for re-checking; cancel cancels it ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
select public.reschedule_inspection(pg_temp.id('b1'), pg_temp.at('11:00'));
select pg_temp.check('a new time sends the trip back to "requested"',
  (select status::text from public.transport_requests where id = pg_temp.id('r1')) = 'requested');
select pg_temp.check('an unarranged trip on a confirmed booking shows as a conflict',
  exists (select 1 from public.inspection_conflicts() where booking_id = pg_temp.id('b1') and reason = 'Transport not arranged yet'));
-- No car found, booking unpaid: the transport price is dropped.
select public.set_transport_status(pg_temp.id('r1'), 'unavailable');
select pg_temp.check('unavailable on an unpaid booking drops the transport price',
  (select transport_price = 0 and total_price = inspection_price from public.inspection_bookings where id = pg_temp.id('b1'))
  and (select status = 'unavailable' and refund_status = 'none' from public.transport_requests where id = pg_temp.id('r1')));
reset role;

-- ── Paid booking: unavailable means a refund is due ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
select public.confirm_inspection_pay_later(pg_temp.id('b2'));
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
select public.mark_inspection_paid_offline(pg_temp.id('b2'));
select public.set_transport_status(pg_temp.id('r2'), 'unavailable');
select pg_temp.check('unavailable on a paid booking marks a refund due',
  (select refund_status::text from public.transport_requests where id = pg_temp.id('r2')) = 'due'
  and (select needs_attention from public.inspection_bookings where id = pg_temp.id('b2')) = 'transport_refund_due');
select pg_temp.check('a refund due shows as a conflict',
  exists (select 1 from public.inspection_conflicts() where booking_id = pg_temp.id('b2')));
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'e1000000-0000-4000-a000-0000000000e1', false);
do $$ begin
  perform public.mark_transport_refunded(pg_temp.id('r2'));
  perform pg_temp.check('only the team records refunds', false);
exception when insufficient_privilege then perform pg_temp.check('only the team records refunds', true); end $$;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
select public.mark_transport_refunded(pg_temp.id('r2'));
select pg_temp.check('the team records the refund',
  (select refund_status = 'refunded' and refunded_at is not null from public.transport_requests where id = pg_temp.id('r2'))
  and (select needs_attention is null from public.inspection_bookings where id = pg_temp.id('b2')));
reset role;

-- Cancel: a new booking with transport, then cancelled.
set role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
select public.cancel_inspection(pg_temp.id('b2'));  -- one booking per home at a time (migration 41)
insert into ids select 'b3', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), pg_temp.at('15:30'), true,
  'Maitama', 'Customer Two', '08030000002', gen_random_uuid())::text;
select public.cancel_inspection(pg_temp.id('b3'), 'Changed my mind');
select pg_temp.check('cancelling the booking cancels the trip',
  (select status::text from public.transport_requests where booking_id = pg_temp.id('b3')) = 'cancelled');
reset role;

-- ── Vehicle types: only the team changes them ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000c1', false);
update public.transport_categories set is_active = false where name = 'Comfort';
select pg_temp.check('customers cannot change ride options',
  (select is_active from public.transport_categories where name = 'Comfort'));
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
update public.transport_categories set is_active = false;
select pg_temp.check('with no active type, slots stop offering transport',
  not (select coalesce(bool_or(transport_available), false) from public.inspection_available_slots(pg_temp.id('prop'), pg_temp.id('type'), (select v from ids where k = 'day')::date)));
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
do $$ begin
  perform public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), pg_temp.at('16:00'), true,
    'Asokoro', 'Customer One', '08030000001', gen_random_uuid());
  perform pg_temp.check('transport is refused when no type is on offer', false);
exception when others then perform pg_temp.check('transport is refused when no type is on offer', sqlerrm = 'transport_unavailable'); end $$;
select pg_temp.check('customers no longer see switched-off types', (select count(*) from public.transport_categories) = 0);
reset role;

rollback;
