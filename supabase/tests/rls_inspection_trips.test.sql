-- Several homes in one trip, Start/End, ratings and Keke (migration 40).
-- Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when coalesce(ok, false) then 'PASS' else 'FAIL' end, name; end $$;
-- Runs a statement and passes only if it fails with this message.
create or replace function pg_temp.fails(name text, stmt text, wanted text) returns void language plpgsql as $$
begin
  execute stmt;
  perform pg_temp.check(name, false);
exception when others then perform pg_temp.check(name || ' (' || sqlerrm || ')', sqlerrm ~ wanted); end $$;

insert into auth.users (id, email) values
  ('c1000000-0000-4000-a000-000000004001', 'trip.customer1@example.com'),
  ('c2000000-0000-4000-a000-000000004002', 'trip.customer2@example.com'),
  ('e1000000-0000-4000-a000-000000004003', 'trip.assistant@example.com'),
  ('e2000000-0000-4000-a000-000000004004', 'trip.assistant2@example.com'),
  ('f1000000-0000-4000-a000-000000004005', 'trip.owner2@example.com'),
  ('d1000000-0000-4000-a000-000000004006', 'trip.admin@example.com')
on conflict do nothing;
insert into public.platform_admins (user_id, note) values ('d1000000-0000-4000-a000-000000004006', 'test') on conflict do nothing;
insert into public.organizations (id, name, slug, type) values ('00000000-0000-4000-a000-000000004040', 'Trip Second Org', 'trip-second-org', 'agency');
insert into public.organization_members (organization_id, user_id, role)
values ('00000000-0000-4000-a000-000000004040', 'f1000000-0000-4000-a000-000000004005', 'owner') on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select case when s.slug = 'trip-2' then '00000000-0000-4000-a000-000000004040' else '00000000-0000-4000-a000-000000000001' end::uuid,
    d.id, s.slug, 'Home ' || s.slug, 'rent', 'residential', 'apartment', 3000000, 'year', s.st::public.listing_status
  from (values ('trip-1', 'jabi', 'published'), ('trip-2', 'jabi', 'published'), ('trip-3', 'jabi', 'published'), ('trip-4', 'jabi', 'published'),
               ('trip-5', 'jabi', 'published'), ('trip-6', 'jabi', 'published'), ('trip-far', 'maitama', 'published'), ('trip-draft', 'jabi', 'draft')) s(slug, area, st)
  join public.districts d on d.slug = s.area
  returning id, slug
)
insert into ids select slug, id::text from p;
update public.inspection_assistants set is_active = false;
insert into public.inspection_assistants (id, user_id, name, work_days, starts_at, ends_at) values
  ('ae100000-0000-4000-a000-0000000040a1', 'e1000000-0000-4000-a000-000000004003', 'Trip Assistant', '{0,1,2,3,4,5,6}', '08:00', '18:00');
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
delete from public.inspection_closures;
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false,
  same_district_travel_minutes = 15, allow_group_inspections = false;
update public.inspection_types set duration_minutes = 45, prep_minutes = 15, price = 10000 where slug in ('standard', 'virtual');
insert into ids values ('day', ((now() at time zone 'Africa/Lagos')::date + 16)::text),
  ('type', (select id::text from public.inspection_types where slug = 'standard')),
  ('video', (select id::text from public.inspection_types where slug = 'virtual'));
create or replace function pg_temp.at(hhmm text) returns timestamptz language sql as
$$ select ((select v from ids where k = 'day')::date + hhmm::time) at time zone 'Africa/Lagos' $$;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
create or replace function pg_temp.hold(first text, hhmm text, extra text[], kind text default 'type') returns uuid language sql volatile as $$
  select public.hold_inspection(pg_temp.id(first), pg_temp.id(kind), pg_temp.at(hhmm), false, null, 'Trip Customer', '08030004000',
    gen_random_uuid(), null, null, (select array_agg(pg_temp.id(x) order by n) from unnest(extra) with ordinality u(x, n))) $$;
create or replace function pg_temp.me(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Starts switched off ──
select pg_temp.check('the API sees one link from a booking to its property', not exists (
  select 1 from pg_constraint k where k.conrelid = 'public.inspection_extra_homes'::regclass and k.contype = 'p'
    and (select count(*) from pg_attribute a where a.attrelid = k.conrelid and a.attnum = any (k.conkey) and a.attname in ('booking_id', 'property_id')) = 2));
select pg_temp.check('and its name is the one the pages use', exists (select 1 from pg_constraint where conname = 'inspection_bookings_property_id_fkey'));
select pg_temp.check('extra homes start at 5,000 each (migration 43)', (select extra_homes_pricing = 'extra_fee' and extra_home_price = 5000 and max_homes = 5 from public.inspection_settings));
select pg_temp.check('Keke starts on offer at 5,000',
  (select is_active and price_naira = 5000 and seats = 3 from public.transport_categories where vehicle = 'tricycle'));
select pg_temp.check('Executive starts on offer at 9,000',
  (select count(*) = 1 and bool_and(is_active and price_naira = 9000) from public.transport_categories where name = 'Executive'));
-- The checks below start from switched off.
update public.inspection_settings set extra_homes_pricing = 'off', extra_home_price = 0;
set role authenticated;
select pg_temp.me('c1000000-0000-4000-a000-000000004001');
select pg_temp.fails('no extra homes while switched off', $$select pg_temp.hold('trip-1', '10:00', array['trip-2'])$$, 'extra_homes_off');
update public.inspection_settings set extra_homes_pricing = 'one_fee';
select pg_temp.check('a customer cannot change the price rule', (select extra_homes_pricing = 'off' from public.inspection_settings));
update public.transport_categories set price_naira = 1, is_active = true where vehicle = 'tricycle';
reset role;
select pg_temp.check('a customer cannot price a ride', (select price_naira = 5000 from public.transport_categories where vehicle = 'tricycle'));

set role authenticated;
select pg_temp.me('d1000000-0000-4000-a000-000000004006');
select pg_temp.fails('an extra fee needs an amount', $$update public.inspection_settings set extra_homes_pricing = 'extra_fee', extra_home_price = 0$$, 'extra_homes_check');
select pg_temp.fails('never more than 5 homes', $$update public.inspection_settings set max_homes = 6$$, 'extra_homes_check');
update public.inspection_settings set extra_homes_pricing = 'extra_fee', extra_home_price = 4000;
select pg_temp.check('the super admin sets the rule', (select extra_home_price = 4000 from public.inspection_settings));

-- ── What can be added ──
select pg_temp.me('c1000000-0000-4000-a000-000000004001');
select pg_temp.fails('not a home in another district', $$select pg_temp.hold('trip-1', '10:00', array['trip-far'])$$, 'extra_home_unavailable');
select pg_temp.fails('not an unpublished home', $$select pg_temp.hold('trip-1', '10:00', array['trip-draft'])$$, 'extra_home_unavailable');
select pg_temp.fails('not the same home twice', $$select pg_temp.hold('trip-1', '10:00', array['trip-2','trip-2'])$$, 'extra_home_unavailable');
select pg_temp.fails('not the first home again', $$select pg_temp.hold('trip-1', '10:00', array['trip-1'])$$, 'extra_home_unavailable');
select pg_temp.fails('not 6 homes', $$select pg_temp.hold('trip-1', '10:00', array['trip-2','trip-3','trip-4','trip-5','trip-6'])$$, 'too_many_homes');
select pg_temp.fails('not on a virtual inspection', $$select pg_temp.hold('trip-1', '10:00', array['trip-2'], 'video')$$, 'extra_homes_off');
select pg_temp.fails('a trip must end before closing', $$select pg_temp.hold('trip-1', '15:30', array['trip-2','trip-3'])$$, 'slot_unavailable');

-- ── A trip of 3 homes: 10:00, 11:00, 12:00, ending 12:45 ──
insert into ids select 'b1', pg_temp.hold('trip-1', '10:00', array['trip-2','trip-3'])::text;
select pg_temp.check('the trip is as long as its homes and drives', (select ends_at = pg_temp.at('12:45') from public.inspection_bookings where id = pg_temp.id('b1')));
select pg_temp.check('each home has its own time', (select array_agg(starts_at order by position) = array[pg_temp.at('11:00'), pg_temp.at('12:00')]
  from public.inspection_extra_homes where booking_id = pg_temp.id('b1')));
select pg_temp.check('the fee is the first home plus the extra fee for each other',
  (select inspection_price = 18000 and extra_homes_price = 8000 and total_price = 18000 from public.inspection_bookings where id = pg_temp.id('b1')));
select public.confirm_inspection_pay_later(pg_temp.id('b1'));
select pg_temp.fails('customers cannot write trip homes', $$update public.inspection_extra_homes set position = 4$$, 'permission denied');
select pg_temp.fails('customers cannot set the start themselves', $$select public.start_inspection(pg_temp.id('b1'))$$, 'not_allowed');

-- ── No double booking ──
reset role;
insert into public.inspection_assistants (id, user_id, name, work_days, starts_at, ends_at) values
  ('ae200000-0000-4000-a000-0000000040a2', 'e2000000-0000-4000-a000-000000004004', 'Trip Assistant 2', '{0,1,2,3,4,5,6}', '08:00', '18:00');
set role authenticated;
select pg_temp.me('c2000000-0000-4000-a000-000000004002');
select pg_temp.check('another customer cannot see the trip', not exists (select 1 from public.inspection_extra_homes));
select pg_temp.fails('an extra home is blocked while it is being visited', $$select pg_temp.hold('trip-3', '12:00', null)$$, 'slot_unavailable');
select pg_temp.fails('and as part of another trip', $$select pg_temp.hold('trip-4', '11:00', array['trip-3'])$$, 'slot_unavailable');
select pg_temp.check('free times agree', not exists (select 1 from public.inspection_available_slots(pg_temp.id('trip-3'), pg_temp.id('type'), (select v::date from ids where k = 'day')) where starts_at = pg_temp.at('12:00'))
  and exists (select 1 from public.inspection_available_slots(pg_temp.id('trip-3'), pg_temp.id('type'), (select v::date from ids where k = 'day')) where starts_at = pg_temp.at('10:00')));
select pg_temp.check('a trip of 5 only shows times that fit', (select max(ends_at) <= pg_temp.at('17:00') and count(*) > 0 from public.inspection_available_slots(
  pg_temp.id('trip-5'), pg_temp.id('type'), (select v::date from ids where k = 'day'), array[pg_temp.id('trip-6'), pg_temp.id('trip-4'), pg_temp.id('trip-2'), pg_temp.id('trip-3')])));
insert into ids select 'b2', pg_temp.hold('trip-3', '10:00', null)::text;
select pg_temp.check('the same home is free outside its part of the trip', (select status = 'held' and extra_homes_price = 0 from public.inspection_bookings where id = pg_temp.id('b2')));
select public.confirm_inspection_pay_later(pg_temp.id('b2'));

-- ── The other home's organization ──
select pg_temp.me('f1000000-0000-4000-a000-000000004005');
select pg_temp.check('it sees its own home at its own time, nothing else', (select count(*) = 1 and min(property_slug) = 'trip-2' and min(starts_at) = pg_temp.at('11:00')
  from public.organization_inspections('00000000-0000-4000-a000-000000004040')));
select pg_temp.check('it never sees the booking or the customer', not exists (select 1 from public.inspection_bookings) and not exists (select 1 from public.inspection_extra_homes));
select pg_temp.check('it is told about its own listing', (select count(*) = 1 from public.notifications where kind = 'inspection_booked' and body like '%Home trip-2%' and body not like '%trip-1%'));
reset role;
select pg_temp.me('');  -- as the server: people need 5 photos to publish (migration 38)
select pg_temp.fails('a listing on a booked trip cannot be deleted', $$delete from public.properties where slug = 'trip-2'$$, 'listing_has_inspections');
update public.properties set status = 'archived' where slug = 'trip-2';
select pg_temp.check('hiding an extra home flags the trip', (select needs_attention = 'listing_withdrawn' from public.inspection_bookings where id = pg_temp.id('b1')));
update public.properties set status = 'archived' where slug = 'trip-3';
update public.properties set status = 'published' where slug = 'trip-2';
select pg_temp.check('still flagged while another home is hidden', (select needs_attention = 'listing_withdrawn' from public.inspection_bookings where id = pg_temp.id('b1')));
update public.properties set status = 'published' where slug = 'trip-3';
select pg_temp.check('cleared when every home is back', (select needs_attention is null from public.inspection_bookings where id = pg_temp.id('b1')));

-- ── Moving a trip ──
set role authenticated;
select pg_temp.me('c1000000-0000-4000-a000-000000004001');
select public.reschedule_inspection(pg_temp.id('b1'), pg_temp.at('13:00'));
select pg_temp.check('every home moves with the trip', (select array_agg(starts_at order by position) = array[pg_temp.at('14:00'), pg_temp.at('15:00')]
  from public.inspection_extra_homes where booking_id = pg_temp.id('b1')));

-- ── Start and End ──
select pg_temp.fails('no rating before the end', $$select public.rate_inspection(pg_temp.id('b1'), 5)$$, 'cannot_rate');
reset role;
insert into ids select 'agent', a.user_id::text from public.inspection_bookings b join public.inspection_assistants a on a.id = b.assistant_id where b.id = pg_temp.id('b1');
insert into ids select 'other', a.user_id::text from public.inspection_assistants a where a.is_active and a.user_id <> pg_temp.id('agent');
set role authenticated;
select pg_temp.me((select v from ids where k = 'agent'));
select pg_temp.fails('not days before', $$select public.start_inspection(pg_temp.id('b1'))$$, 'too_early');
select pg_temp.fails('no End before Start', $$select public.end_inspection(pg_temp.id('b1'))$$, 'cannot_change');
reset role;
-- The day has come (moved straight in the table; the reservations don't matter here).
update public.inspection_bookings set starts_at = now() - interval '5 minutes', ends_at = now() + interval '2 hours' where id = pg_temp.id('b1');
set role authenticated;
select pg_temp.me((select v from ids where k = 'other'));
select pg_temp.fails('not another assistant', $$select public.start_inspection(pg_temp.id('b1'))$$, 'not_allowed');
select pg_temp.me((select v from ids where k = 'agent'));
select public.start_inspection(pg_temp.id('b1'));
select pg_temp.check('the booking''s assistant starts it', (select started_at is not null and status = 'confirmed' from public.inspection_bookings where id = pg_temp.id('b1')));
select pg_temp.fails('only once', $$select public.start_inspection(pg_temp.id('b1'))$$, 'cannot_change');
select pg_temp.me('c1000000-0000-4000-a000-000000004001');
select pg_temp.fails('the customer cannot cancel once it has started', $$select public.cancel_inspection(pg_temp.id('b1'))$$, 'cannot_cancel');
select pg_temp.me((select v from ids where k = 'agent'));
select public.end_inspection(pg_temp.id('b1'));
select pg_temp.check('ending completes it', (select ended_at is not null and status = 'completed' from public.inspection_bookings where id = pg_temp.id('b1')));

-- ── Ratings: the team only ──
select pg_temp.fails('an assistant cannot rate themself', $$select public.rate_inspection(pg_temp.id('b1'), 5)$$, 'not_found');
select pg_temp.me('c1000000-0000-4000-a000-000000004001');
select pg_temp.check('the customer is asked to rate', exists (select 1 from public.notifications where kind = 'inspection_completed' and entity_id = pg_temp.id('b1')));
select pg_temp.fails('stars are 1 to 5', $$select public.rate_inspection(pg_temp.id('b1'), 6)$$, 'invalid_details');
select public.rate_inspection(pg_temp.id('b1'), 4, '  Kept to time.  ');
select pg_temp.check('the customer sees their own rating', (select stars = 4 and comment = 'Kept to time.' from public.inspection_ratings where booking_id = pg_temp.id('b1')));
select pg_temp.fails('one rating per inspection', $$select public.rate_inspection(pg_temp.id('b1'), 1)$$, 'already_rated');
select pg_temp.fails('ratings cannot be written directly', $$update public.inspection_ratings set stars = 5$$, 'permission denied');
select pg_temp.me((select v from ids where k = 'agent'));
select pg_temp.check('the rated assistant cannot read it', not exists (select 1 from public.inspection_ratings));
select pg_temp.me('f1000000-0000-4000-a000-000000004005');
select pg_temp.check('a property manager cannot read it', not exists (select 1 from public.inspection_ratings));
select pg_temp.me('d1000000-0000-4000-a000-000000004006');
select pg_temp.check('the team reads it', (select count(*) = 1 from public.inspection_ratings));
reset role;
set role anon;
select pg_temp.fails('visitors cannot read ratings', $$select * from public.inspection_ratings$$, 'permission denied');
select pg_temp.fails('visitors cannot start an inspection', $$select public.start_inspection(pg_temp.id('b1'))$$, 'permission denied');
reset role;

rollback;
