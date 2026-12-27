-- Physical and virtual inspections (migration 31): only the two types are
-- offered, the team alone sets the fee and ride prices (migration 36: the fee
-- plus the chosen ride's price),
-- virtual bookings never get a ride, and two people can't hold one time.
-- Rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('c3100000-0000-4000-a000-0000000000c1', 'im.customer1@example.com'),
  ('c3200000-0000-4000-a000-0000000000c2', 'im.customer2@example.com'),
  ('d3100000-0000-4000-a000-00000000000d', 'im.admin@example.com'),
  ('f3100000-0000-4000-a000-0000000000f1', 'im.owner@example.com')
on conflict do nothing;
insert into public.platform_admins (user_id, note) values ('d3100000-0000-4000-a000-00000000000d', 'test') on conflict do nothing;
insert into public.organization_members (organization_id, user_id, role)
values ('00000000-0000-4000-a000-000000000001', 'f3100000-0000-4000-a000-0000000000f1', 'owner') on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, 'modes-test-flat', 'Modes test flat', 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (select id from public.districts where slug = 'jabi') d
  returning id
)
insert into ids select 'prop', id::text from p;
update public.inspection_assistants set is_active = false;
insert into public.inspection_assistants (id, name, work_days, starts_at, ends_at)
values ('a3100000-0000-4000-a000-0000000000a1', 'Modes Assistant', '{0,1,2,3,4,5,6}', '08:00', '18:00');
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false;
insert into ids values
  ('day', ((now() at time zone 'Africa/Lagos')::date + 14)::text),
  ('physical', (select id::text from public.inspection_types where slug = 'standard')),
  ('virtual', (select id::text from public.inspection_types where slug = 'virtual')),
  ('land', (select id::text from public.inspection_types where slug = 'land')),
  ('regular', (select id::text from public.transport_categories where name = 'Regular')),
  ('comfort', (select id::text from public.transport_categories where name = 'Comfort'));
create or replace function pg_temp.at(hhmm text) returns timestamptz language sql as
$$ select ((select v from ids where k = 'day')::date + hhmm::time) at time zone 'Africa/Lagos' $$;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.at(text), pg_temp.id(text) to anon, authenticated;

-- ── What guests are offered ──
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check('guests are offered exactly Physical and Virtual',
  (select array_agg(name order by sort_order) from public.inspection_types where is_active) = array['Physical inspection', 'Virtual inspection']);
select pg_temp.check('the types say which is virtual',
  (select mode from public.inspection_types where slug = 'virtual') = 'virtual'
  and (select mode from public.inspection_types where slug = 'standard') = 'physical');
select pg_temp.check('the ride options are Regular, Keke Napep, Comfort and Executive, with their starting prices',
  (select array_agg(name || ':' || vehicle || ':' || price_naira order by sort_order) from public.transport_categories where is_active)
    = array['Regular:motorcycle:4200', 'Keke Napep:tricycle:5000', 'Comfort:car:5800', 'Executive:car:9000']);
select pg_temp.check('virtual inspections have free times too',
  exists (select 1 from public.inspection_available_slots(pg_temp.id('prop'), pg_temp.id('virtual'), (select v from ids where k = 'day')::date)));
reset role;

-- ── The fee: only the team sets it ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'f3100000-0000-4000-a000-0000000000f1', false);
update public.inspection_types set price = 1 where slug = 'standard';
select pg_temp.check('a listing owner cannot change the inspection fee',
  (select price from public.inspection_types where slug = 'standard') <> 1);
update public.transport_categories set price_naira = 1 where name = 'Regular';
select pg_temp.check('a listing owner cannot change a ride price',
  (select price_naira from public.transport_categories where name = 'Regular') = 4200);
select set_config('request.jwt.claim.sub', 'd3100000-0000-4000-a000-00000000000d', false);
update public.inspection_types set price = 12500 where slug = 'standard';
select pg_temp.check('the team changes the inspection fee', (select price from public.inspection_types where slug = 'standard') = 12500);
update public.transport_categories set price_naira = 6000 where name = 'Comfort';
select pg_temp.check('the team sets a ride price (migration 36)',
  (select price_naira from public.transport_categories where name = 'Comfort') = 6000);
do $$ begin
  update public.transport_categories set price_naira = -1 where name = 'Comfort';
  perform pg_temp.check('a ride price cannot be negative', false);
exception when check_violation then perform pg_temp.check('a ride price cannot be negative', true); end $$;
reset role;

-- ── Customer 1: physical with a Regular ride ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c3100000-0000-4000-a000-0000000000c1', false);
do $$ begin
  perform public.hold_inspection(pg_temp.id('prop'), pg_temp.id('land'), pg_temp.at('10:00'), false,
    null, 'Customer One', '08030000001', gen_random_uuid());
  perform pg_temp.check('land inspections can no longer be booked', false);
exception when others then perform pg_temp.check('land inspections can no longer be booked', sqlerrm = 'unknown_inspection_type'); end $$;
insert into ids select 'b1', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('physical'), pg_temp.at('10:00'), true,
  'Jabi Lake Mall', 'Customer One', '08030000001', gen_random_uuid(), pg_temp.id('regular'), 1)::text;
select pg_temp.check('the customer pays the fee plus the chosen ride''s price',
  (select inspection_price = 12500 and transport_price = 4200 and total_price = 16700 and needs_transport
   from public.inspection_bookings where id = pg_temp.id('b1')));
select pg_temp.check('the ride choice is recorded for the team',
  (select category_name = 'Regular' and price_naira = 4200 and pickup_details = 'Jabi Lake Mall'
   from public.transport_requests where booking_id = pg_temp.id('b1')));
do $$ begin
  perform public.hold_inspection(pg_temp.id('prop'), pg_temp.id('physical'), pg_temp.at('14:00'), true,
    'Wuse 2', 'Customer One', '08030000001', gen_random_uuid(), pg_temp.id('regular'), 2);
  perform pg_temp.check('a motorcycle carries one person', false);
exception when others then perform pg_temp.check('a motorcycle carries one person', sqlerrm = 'invalid_details'); end $$;
reset role;

-- ── Customer 2: the same time is taken; a virtual booking never has a ride ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c3200000-0000-4000-a000-0000000000c2', false);
do $$ begin
  perform public.hold_inspection(pg_temp.id('prop'), pg_temp.id('physical'), pg_temp.at('10:00'), false,
    null, 'Customer Two', '08030000002', gen_random_uuid());
  perform pg_temp.check('a second customer cannot hold a time already held', false);
exception when others then perform pg_temp.check('a second customer cannot hold a time already held', sqlerrm = 'slot_unavailable'); end $$;
insert into ids select 'b2', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('virtual'), pg_temp.at('15:00'), true,
  'Garki', 'Customer Two', '08030000002', gen_random_uuid(), pg_temp.id('comfort'), 2)::text;
select pg_temp.check('a virtual booking ignores a ride request',
  (select not needs_transport and pickup_details is null and transport_price = 0 from public.inspection_bookings where id = pg_temp.id('b2'))
  and not exists (select 1 from public.transport_requests where booking_id = pg_temp.id('b2')));
select pg_temp.check('a virtual booking costs the virtual fee',
  (select total_price = (select price from public.inspection_types where slug = 'virtual') from public.inspection_bookings where id = pg_temp.id('b2')));
reset role;

rollback;
