-- The booking map (migration 44): the exact pin only for the customer and the
-- assistant of a confirmed physical booking (and the team); the pickup spot
-- only for them, and deleted when the booking ends. Rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('c3500000-0000-4000-a000-0000000000c1', 'bm.customer1@example.com'),
  ('c3600000-0000-4000-a000-0000000000c2', 'bm.customer2@example.com'),
  ('d3500000-0000-4000-a000-00000000000d', 'bm.admin@example.com'),
  ('e3500000-0000-4000-a000-0000000000e1', 'bm.assistant@example.com'),
  ('f3500000-0000-4000-a000-0000000000f1', 'bm.owner@example.com')
on conflict do nothing;
insert into public.platform_admins (user_id, note) values ('d3500000-0000-4000-a000-00000000000d', 'test') on conflict do nothing;
insert into public.organization_members (organization_id, user_id, role)
values ('00000000-0000-4000-a000-000000000001', 'f3500000-0000-4000-a000-0000000000f1', 'owner') on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, 'booking-map-test-flat', 'Booking map test flat', 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (select id from public.districts where slug = 'jabi') d
  returning id
)
insert into ids select 'prop', id::text from p;
insert into public.property_locations (property_id, lat, lng) values ((select v::uuid from ids where k = 'prop'), 9.0650, 7.4250);
update public.inspection_assistants set is_active = false;
insert into public.inspection_assistants (id, name, work_days, starts_at, ends_at, user_id)
values ('a3500000-0000-4000-a000-0000000000a1', 'Video Assistant', '{0,1,2,3,4,5,6}', '08:00', '18:00', 'e3500000-0000-4000-a000-0000000000e1');
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false;
insert into ids values
  ('day', ((now() at time zone 'Africa/Lagos')::date + 14)::text),
  ('physical', (select id::text from public.inspection_types where slug = 'standard')),
  ('virtual', (select id::text from public.inspection_types where slug = 'virtual'));
create or replace function pg_temp.at(hhmm text) returns timestamptz language sql as
$$ select ((select v from ids where k = 'day')::date + hhmm::time) at time zone 'Africa/Lagos' $$;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.at(text), pg_temp.id(text) to anon, authenticated;

update public.transport_categories set is_active = true;

-- A virtual booking for customer 1 and a physical one for customer 2 (one booking per home each, migration 41).
set role authenticated;
select set_config('request.jwt.claim.sub', 'c3500000-0000-4000-a000-0000000000c1', false);
insert into ids select 'bv', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('virtual'), pg_temp.at('10:00'), false,
  null, 'Customer One', '08030000001', gen_random_uuid())::text;
select public.confirm_inspection_pay_later(pg_temp.id('bv'));
select set_config('request.jwt.claim.sub', 'c3600000-0000-4000-a000-0000000000c2', false);
insert into ids select 'bp', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('physical'), pg_temp.at('14:00'), true,
  'Jabi Lake Mall', 'Customer Two', '08030000001', gen_random_uuid())::text;

-- Customer 2 (physical, held) is signed in here.
create or replace function pg_temp.exact(key text) returns int language sql as
$$ select count(*)::int from public.inspection_exact_locations(pg_temp.id(key)) $$;
grant execute on function pg_temp.exact(text) to anon, authenticated;

-- ── Before it is confirmed ──
select pg_temp.check('a held booking gives no exact location', pg_temp.exact('bp') = 0);

-- ── The pickup spot ──
select public.set_inspection_pickup(pg_temp.id('bp'), 9.0765, 7.4250);
select public.set_inspection_pickup(pg_temp.id('bp'), 9.0770, 7.4260);
select pg_temp.check('the customer can set and move the pickup spot',
  (select lat = 9.0770 and lng = 7.4260 from public.inspection_pickups where booking_id = pg_temp.id('bp')));
do $$ begin
  perform public.set_inspection_pickup(pg_temp.id('bp'), 6.45, 3.39);
  perform pg_temp.check('a pickup outside Abuja is refused', false);
exception when check_violation then perform pg_temp.check('a pickup outside Abuja is refused', true); end $$;
do $$ begin
  insert into public.inspection_pickups values (pg_temp.id('bv'), 9.07, 7.42);
  perform pg_temp.check('nobody writes pickup spots directly', false);
exception when insufficient_privilege then perform pg_temp.check('nobody writes pickup spots directly', true); end $$;

-- ── Confirmed ──
select public.confirm_inspection_pay_later(pg_temp.id('bp'));
select pg_temp.check('the customer of a confirmed physical booking gets the exact location',
  (select lat = 9.0650 and lng = 7.4250 from public.inspection_exact_locations(pg_temp.id('bp'))));
select pg_temp.check('the table of exact pins stays closed to them',
  not exists (select 1 from public.property_locations where property_id = pg_temp.id('prop')));

-- Customer 1 has a confirmed virtual booking for the same home.
select set_config('request.jwt.claim.sub', 'c3500000-0000-4000-a000-0000000000c1', false);
select pg_temp.check('a virtual booking gives no exact location', pg_temp.exact('bv') = 0);
select pg_temp.check('another customer gets nothing from someone else''s booking', pg_temp.exact('bp') = 0);
select pg_temp.check('another customer cannot see the pickup spot', not exists (select 1 from public.inspection_pickups));
do $$ begin
  perform public.set_inspection_pickup(pg_temp.id('bp'), 9.07, 7.42);
  perform pg_temp.check('another customer cannot set the pickup spot', false);
exception when others then perform pg_temp.check('another customer cannot set the pickup spot', sqlerrm = 'not_allowed'); end $$;
do $$ begin
  perform public.set_inspection_pickup(pg_temp.id('bv'), 9.07, 7.42);
  perform pg_temp.check('a virtual booking takes no pickup spot', false);
exception when others then perform pg_temp.check('a virtual booking takes no pickup spot', sqlerrm = 'not_allowed'); end $$;

-- The listing's owner manages the pin but never sees the customer's pickup.
select set_config('request.jwt.claim.sub', 'f3500000-0000-4000-a000-0000000000f1', false);
select pg_temp.check('the listing''s owner cannot see the pickup spot', not exists (select 1 from public.inspection_pickups));
reset role;

-- ── The assistant: only the booking's own ──
update public.inspection_bookings set assistant_id = null where id = pg_temp.id('bp');
set role authenticated;
select set_config('request.jwt.claim.sub', 'e3500000-0000-4000-a000-0000000000e1', false);
select pg_temp.check('an assistant without this booking gets nothing', pg_temp.exact('bp') = 0);
select pg_temp.check('nor its pickup spot', not exists (select 1 from public.inspection_pickups));
reset role;
update public.inspection_bookings set assistant_id = 'a3500000-0000-4000-a000-0000000000a1' where id = pg_temp.id('bp');
set role authenticated;
select pg_temp.check('the booking''s assistant gets the exact location', pg_temp.exact('bp') = 1);
select pg_temp.check('and the pickup spot', exists (select 1 from public.inspection_pickups where booking_id = pg_temp.id('bp')));
reset role;

-- ── Visitors ──
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform * from public.inspection_exact_locations(pg_temp.id('bp'));
  perform pg_temp.check('visitors cannot ask for exact locations', false);
exception when insufficient_privilege then perform pg_temp.check('visitors cannot ask for exact locations', true); end $$;
do $$ begin
  perform * from public.inspection_pickups;
  perform pg_temp.check('visitors cannot read pickup spots', false);
exception when insufficient_privilege then perform pg_temp.check('visitors cannot read pickup spots', true); end $$;
reset role;

-- ── Every home on the trip, and nothing once it is over ──
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, 'booking-map-second-flat', 'Booking map second flat', 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from public.districts d where d.slug = 'jabi' returning id)
insert into ids select 'prop2', id::text from p;
insert into public.property_locations values (pg_temp.id('prop2'), 9.0700, 7.4300);
insert into public.inspection_extra_homes (booking_id, property_id, position, starts_at, ends_at)
values (pg_temp.id('bp'), pg_temp.id('prop2'), 2, pg_temp.at('15:00'), pg_temp.at('15:30'));
set role authenticated;
select set_config('request.jwt.claim.sub', 'c3600000-0000-4000-a000-0000000000c2', false);
select pg_temp.check('the customer gets every home on the trip', pg_temp.exact('bp') = 2);
select public.cancel_inspection(pg_temp.id('bp'), null);
select pg_temp.check('a cancelled booking gives no exact location', pg_temp.exact('bp') = 0);
reset role;
select pg_temp.check('cancelling deletes the pickup spot', not exists (select 1 from public.inspection_pickups where booking_id = pg_temp.id('bp')));

rollback;
