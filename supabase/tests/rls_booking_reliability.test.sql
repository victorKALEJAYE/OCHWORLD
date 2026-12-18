-- Booking reliability (migration 33): run-out holds never cause raw errors,
-- the same driver can't get two overlapping trips, and cancellation reasons
-- and "needs attention" flags are kept in the history.
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('c1000000-0000-4000-a000-0000000000b1', 'rel.customer1@example.com'),
  ('c2000000-0000-4000-a000-0000000000b2', 'rel.customer2@example.com'),
  ('c3000000-0000-4000-a000-0000000000b3', 'rel.customer3@example.com'),
  ('d0000000-0000-4000-a000-0000000000bd', 'rel.admin@example.com')
on conflict do nothing;
insert into public.platform_admins (user_id, note) values ('d0000000-0000-4000-a000-0000000000bd', 'test')
on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, s.slug, s.slug, 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (select id from public.districts where slug = 'jabi') d,
       (values ('reliability-flat-1'), ('reliability-flat-2')) s(slug)
  returning id, slug
)
insert into ids select case slug when 'reliability-flat-1' then 'p1' else 'p2' end, id::text from p;
-- Two assistants, so two flats can be inspected at the same time.
update public.inspection_assistants set is_active = false;
insert into public.inspection_assistants (id, name, work_days, starts_at, ends_at) values
  ('ab100000-0000-4000-a000-0000000000a1', 'Reliability Assistant 1', '{0,1,2,3,4,5,6}', '08:00', '18:00'),
  ('ab200000-0000-4000-a000-0000000000a2', 'Reliability Assistant 2', '{0,1,2,3,4,5,6}', '08:00', '18:00');
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false;
insert into ids values
  ('day', ((now() at time zone 'Africa/Lagos')::date + 15)::text),
  ('type', (select id::text from public.inspection_types where slug = 'standard')),
  ('car', (select id::text from public.transport_categories where name = 'Comfort'));
select public.set_payment_server_token_hash(encode(sha256(convert_to('tok', 'UTF8')), 'hex'));

create or replace function pg_temp.at(hhmm text) returns timestamptz language sql as
$$ select ((select v from ids where k = 'day')::date + hhmm::time) at time zone 'Africa/Lagos' $$;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.at(text), pg_temp.id(text) to anon, authenticated;

-- Lets a booking's hold run out without anything releasing it yet.
create or replace function pg_temp.run_out(b uuid) returns void language sql as $$
  update public.inspection_bookings set hold_expires_at = now() - interval '1 minute' where id = b;
  update public.inspection_reservations set expires_at = now() - interval '1 minute' where booking_id = b and is_active;
$$;

-- ── Customer 1 confirms flat 1 at 11:00 (with a ride); customer 2 holds flat 1 at 10:00 ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000b1', false);
insert into ids select 'b1', public.hold_inspection(pg_temp.id('p1'), pg_temp.id('type'), pg_temp.at('11:00'), true,
  'Jabi Lake Mall', 'Customer One', '08030000001', gen_random_uuid(), pg_temp.id('car'), 2);
select public.confirm_inspection_pay_later(pg_temp.id('b1'));
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000b2', false);
insert into ids select 'b2', public.hold_inspection(pg_temp.id('p1'), pg_temp.id('type'), pg_temp.at('10:00'), false,
  null, 'Customer Two', '08030000002', gen_random_uuid());
reset role;
select pg_temp.run_out(pg_temp.id('b2'));

-- ── A run-out hold that wasn't released doesn't break a reschedule onto its time ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000b1', false);
do $$ begin
  perform public.reschedule_inspection(pg_temp.id('b1'), pg_temp.at('10:00'));
  perform pg_temp.check('moving a booking onto a run-out hold''s time works', true);
exception when others then perform pg_temp.check('moving a booking onto a run-out hold''s time works (' || sqlerrm || ')', false); end $$;
reset role;
select pg_temp.check('the run-out hold was released',
  (select status = 'expired' from public.inspection_bookings where id = pg_temp.id('b2'))
  and not exists (select 1 from public.inspection_reservations where booking_id = pg_temp.id('b2') and is_active));
select pg_temp.check('the moved booking holds 10:00',
  (select status = 'confirmed' and starts_at = pg_temp.at('10:00') from public.inspection_bookings where id = pg_temp.id('b1')));

-- ── inspection_reserve calls a clash "taken" (false) instead of raising ──
-- Customer 3 holds flat 2 at 14:00; a stale reservation for flat 2 sits at 14:00 too.
set role authenticated;
select set_config('request.jwt.claim.sub', 'c3000000-0000-4000-a000-0000000000b3', false);
insert into ids select 'b3', public.hold_inspection(pg_temp.id('p2'), pg_temp.id('type'), pg_temp.at('14:00'), false,
  null, 'Customer Three', '08030000003', gen_random_uuid());
reset role;
update public.inspection_reservations set is_active = false where booking_id = pg_temp.id('b3');
insert into public.inspection_reservations (booking_id, resource, resource_id, period, expires_at)
values (pg_temp.id('b2'), 'property', pg_temp.id('p2'), tstzrange(pg_temp.at('14:00'), pg_temp.at('15:00')), now() - interval '1 minute');
do $$
declare ok boolean;
begin
  ok := public.inspection_reserve(pg_temp.id('b3'), pg_temp.at('14:00'), null, null, null);
  perform pg_temp.check('a clash with a not-yet-released reservation counts as taken', ok = false);
exception when others then perform pg_temp.check('a clash with a not-yet-released reservation counts as taken (' || sqlerrm || ')', false); end $$;
update public.inspection_reservations set is_active = false where booking_id = pg_temp.id('b2');
select pg_temp.check('nothing half-reserved was left behind',
  not exists (select 1 from public.inspection_reservations where booking_id = pg_temp.id('b3') and is_active));

-- ── A late payment after the hold ran out (unreleased) still confirms if the time is free ──
update public.inspection_reservations set is_active = true where booking_id = pg_temp.id('b3');
select pg_temp.run_out(pg_temp.id('b3'));
select pg_temp.check('late payment on a free time confirms',
  public.record_inspection_payment('tok', pg_temp.id('b3'), 'REL-PAY-1',
    (select total_price from public.inspection_bookings where id = pg_temp.id('b3'))) = 'confirmed');
select pg_temp.check('a repeated payment notice is ignored',
  public.record_inspection_payment('tok', pg_temp.id('b3'), 'REL-PAY-1', 1) = 'duplicate');

-- ── Drivers: one driver, one trip at a time ──
-- Customer 2 confirms flat 2 at 10:00 with a ride (assistant 2), overlapping customer 1's 10:00 trip.
set role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000b2', false);
insert into ids select 'b4', public.hold_inspection(pg_temp.id('p2'), pg_temp.id('type'), pg_temp.at('10:00'), true,
  'Wuse Market', 'Customer Two', '08030000002', gen_random_uuid(), pg_temp.id('car'), 1);
select public.confirm_inspection_pay_later(pg_temp.id('b4'));
reset role;
insert into ids
  select 'r1', id::text from public.transport_requests where booking_id = pg_temp.id('b1');
insert into ids
  select 'r4', id::text from public.transport_requests where booking_id = pg_temp.id('b4');

set role authenticated;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-0000000000bd', false);
select public.arrange_transport(pg_temp.id('r1'), 'Musa Driver', '0803 111 2222');
do $$ begin
  perform public.arrange_transport(pg_temp.id('r4'), 'Musa Again', '+234 803 111 2222');
  perform pg_temp.check('the same driver cannot take an overlapping trip', false);
exception when others then perform pg_temp.check('the same driver cannot take an overlapping trip', sqlerrm = 'driver_busy'); end $$;
select pg_temp.check('the refused trip is still waiting for a driver',
  (select status = 'requested' from public.transport_requests where id = pg_temp.id('r4')));
do $$ begin
  perform public.arrange_transport(pg_temp.id('r4'), 'Bola Driver', '08039998888');
  perform pg_temp.check('another driver can take it', true);
exception when others then perform pg_temp.check('another driver can take it (' || sqlerrm || ')', false); end $$;
reset role;

-- Moving customer 2 to 15:00 sends their trip back to "requested"; then Musa is free for it.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-0000000000bd', false);
set role authenticated;
select public.reschedule_inspection(pg_temp.id('b4'), pg_temp.at('15:00'));
do $$ begin
  perform public.arrange_transport(pg_temp.id('r4'), 'Musa Driver', '08031112222');
  perform pg_temp.check('the same driver can take a trip at another time', true);
exception when others then perform pg_temp.check('the same driver can take a trip at another time (' || sqlerrm || ')', false); end $$;
reset role;
do $$ begin
  update public.transport_requests set trip_period = (select trip_period from public.transport_requests where id = pg_temp.id('r1'))
  where id = pg_temp.id('r4');
  perform pg_temp.check('the database itself refuses an overlapping trip for one driver', false);
exception when exclusion_violation then perform pg_temp.check('the database itself refuses an overlapping trip for one driver', true); end $$;

-- ── History keeps the cancel reason and team flags ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000b2', false);
select public.cancel_inspection(pg_temp.id('b4'), 'Found another flat');
reset role;
select pg_temp.check('the cancel reason is in the history',
  exists (select 1 from public.inspection_booking_events
          where booking_id = pg_temp.id('b4') and event = 'status' and details->>'to' = 'cancelled' and details->>'reason' = 'Found another flat'));
select pg_temp.check('cancelling frees the driver',
  (select status = 'cancelled' from public.transport_requests where id = pg_temp.id('r4')));
update public.inspection_bookings set needs_attention = 'refund_due' where id = pg_temp.id('b3');
select pg_temp.check('"needs attention" flags are in the history',
  exists (select 1 from public.inspection_booking_events
          where booking_id = pg_temp.id('b3') and event = 'attention' and details->>'to' = 'refund_due'));

rollback;
