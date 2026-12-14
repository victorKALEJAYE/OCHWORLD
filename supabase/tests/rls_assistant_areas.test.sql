-- Assistant areas (migration 24): the automatic pick prefers the area's
-- assistant, area assistants see bookings in their areas, and only the team
-- gets the assignment options. See supabase/tests/README.md. Rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('c2000000-0000-4000-a000-0000000000c2', 'aa.customer@example.com'),
  ('c3000000-0000-4000-a000-0000000000c3', 'aa.customer2@example.com'),
  ('d2000000-0000-4000-a000-0000000000d2', 'aa.admin@example.com'),
  ('e2000000-0000-4000-a000-0000000000e2', 'aa.jabi@example.com'),
  ('e3000000-0000-4000-a000-0000000000e3', 'aa.maitama@example.com')
on conflict do nothing;
insert into public.platform_admins (user_id, note) values ('d2000000-0000-4000-a000-0000000000d2', 'test') on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon, service_role;
insert into ids values
  ('jabi', (select id::text from public.districts where slug = 'jabi')),
  ('maitama', (select id::text from public.districts where slug = 'maitama')),
  ('day', ((now() at time zone 'Africa/Lagos')::date + 14)::text),
  ('type', (select id::text from public.inspection_types where slug = 'standard'));
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  values ('00000000-0000-4000-a000-000000000001', (select v::smallint from ids where k = 'jabi'), 'area-test-flat', 'Area test flat',
          'rent', 'residential', 'apartment', 3000000, 'year', 'published')
  returning id
)
insert into ids select 'prop', id::text from p;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  values ('00000000-0000-4000-a000-000000000001', (select v::smallint from ids where k = 'jabi'), 'area-test-flat-2', 'Area test flat 2',
          'rent', 'residential', 'apartment', 3000000, 'year', 'published')
  returning id
)
insert into ids select 'prop2', id::text from p;
update public.inspection_assistants set is_active = false;
-- "Aaron" would win on name order; the area must beat it.
insert into public.inspection_assistants (id, user_id, name, work_days, starts_at, ends_at, area_ids) values
  ('a6000000-0000-4000-a000-0000000000a6', 'e3000000-0000-4000-a000-0000000000e3', 'Aaron Maitama', '{0,1,2,3,4,5,6}', '08:00', '18:00',
   array[(select v::smallint from ids where k = 'maitama')]),
  ('a7000000-0000-4000-a000-0000000000a7', 'e2000000-0000-4000-a000-0000000000e2', 'Zainab Jabi', '{0,1,2,3,4,5,6}', '08:00', '18:00',
   array[(select v::smallint from ids where k = 'jabi')]);
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false;
create or replace function pg_temp.at(hhmm text) returns timestamptz language sql as
$$ select ((select v from ids where k = 'day')::date + hhmm::time) at time zone 'Africa/Lagos' $$;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.at(text), pg_temp.id(text) to anon, authenticated, service_role;

-- ── The automatic pick ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
insert into ids select 'b1', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), pg_temp.at('10:00'), false,
  null, 'Area Customer', '08030000000', gen_random_uuid())::text;
reset role;
select pg_temp.check('the assistant covering the area is picked',
  (select assistant_id from public.inspection_bookings where id = pg_temp.id('b1')) = 'a7000000-0000-4000-a000-0000000000a7');

-- Same time, another flat in Jabi: the Jabi assistant is busy, so the booking still goes through with the other one.
set role authenticated;
select set_config('request.jwt.claim.sub', 'c3000000-0000-4000-a000-0000000000c3', false);
insert into ids select 'b2', public.hold_inspection(pg_temp.id('prop2'), pg_temp.id('type'), pg_temp.at('10:00'), false,
  null, 'Area Customer', '08030000000', gen_random_uuid())::text;
reset role;
select pg_temp.check('when the area''s assistant is busy, another one is used',
  (select assistant_id from public.inspection_bookings where id = pg_temp.id('b2')) = 'a6000000-0000-4000-a000-0000000000a6');

set role authenticated;
select public.confirm_inspection_pay_later(pg_temp.id('b2'));
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
select public.confirm_inspection_pay_later(pg_temp.id('b1'));

-- ── Who sees what ──
select set_config('request.jwt.claim.sub', 'e2000000-0000-4000-a000-0000000000e2', false);
select pg_temp.check('the area''s assistant sees a confirmed booking assigned to someone else',
  exists (select 1 from public.inspection_bookings where id = pg_temp.id('b2')));
select pg_temp.check('...with the customer''s phone (assistants are staff)',
  (select contact_phone from public.inspection_bookings where id = pg_temp.id('b2')) = '08030000000');
select set_config('request.jwt.claim.sub', 'e3000000-0000-4000-a000-0000000000e3', false);
select pg_temp.check('an assistant sees their own booking outside their area',
  exists (select 1 from public.inspection_bookings where id = pg_temp.id('b2')));
select pg_temp.check('an assistant does not see other people''s bookings outside their area',
  not exists (select 1 from public.inspection_bookings where id = pg_temp.id('b1')));
do $$ begin
  perform * from public.inspection_assistant_options(pg_temp.id('b1'));
  perform pg_temp.check('assistants cannot get assignment options', false);
exception when insufficient_privilege then perform pg_temp.check('assistants cannot get assignment options', true); end $$;
do $$ begin
  update public.inspection_assistants set area_ids = '{}' where user_id = 'e3000000-0000-4000-a000-0000000000e3';
  perform pg_temp.check('assistants cannot change their own areas',
    (select cardinality(area_ids) from public.inspection_assistants where user_id = 'e3000000-0000-4000-a000-0000000000e3') = 1);
exception when insufficient_privilege then perform pg_temp.check('assistants cannot change their own areas', true); end $$;

-- A held (unconfirmed) booking in the area is not shown.
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-a000-0000000000c2', false);
select set_config('request.jwt.claim.sub', 'c3000000-0000-4000-a000-0000000000c3', false);
insert into ids select 'b3', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), pg_temp.at('14:00'), false,
  null, 'Area Customer', '08030000000', gen_random_uuid())::text;
reset role;
update public.inspection_bookings set assistant_id = 'a6000000-0000-4000-a000-0000000000a6' where id = pg_temp.id('b3');
set role authenticated;
select set_config('request.jwt.claim.sub', 'e2000000-0000-4000-a000-0000000000e2', false);
select pg_temp.check('area assistants don''t see unconfirmed holds of others',
  not exists (select 1 from public.inspection_bookings where id = pg_temp.id('b3')));

-- ── Options for the team ──
select set_config('request.jwt.claim.sub', 'd2000000-0000-4000-a000-0000000000d2', false);
create temp table opts as select * from public.inspection_assistant_options(pg_temp.id('b2'));
select pg_temp.check('the team gets one option per active assistant', (select count(*) from opts) = 2);
select pg_temp.check('the current assistant is marked and counted free',
  (select is_current and is_free from opts where assistant_id = 'a6000000-0000-4000-a000-0000000000a6'));
select pg_temp.check('an assistant busy at that time is not free',
  (select not is_free from opts where assistant_id = 'a7000000-0000-4000-a000-0000000000a7'));
select pg_temp.check('area fit is reported',
  (select area_fit from opts where assistant_id = 'a7000000-0000-4000-a000-0000000000a7') = 2
  and (select area_fit from opts where assistant_id = 'a6000000-0000-4000-a000-0000000000a6') = 0);
-- The Jabi assistant has b1 (10:00) and the 14:00 hold (still reserved for them).
select pg_temp.check('the day''s other jobs are counted, holds included',
  (select jobs_that_day from opts where assistant_id = 'a7000000-0000-4000-a000-0000000000a7') = 2);
reset role;

rollback;
