-- Booking privacy (migration 25): the listing's organization gets a summary of
-- inspections on its listings, never the customer's details. Rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('c4000000-0000-4000-a000-0000000000c4', 'bp.customer@example.com'),
  ('f4000000-0000-4000-a000-0000000000f4', 'bp.owner@example.com'),
  ('f5000000-0000-4000-a000-0000000000f5', 'bp.outsider@example.com'),
  ('e4000000-0000-4000-a000-0000000000e4', 'bp.assistant@example.com')
on conflict do nothing;
insert into public.organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-a000-000000000001', 'f4000000-0000-4000-a000-0000000000f4', 'owner')
on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon, service_role;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, 'privacy-test-flat', 'Privacy test flat', 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (select id from public.districts where slug = 'jabi') d
  returning id
)
insert into ids select 'prop', id::text from p;
update public.inspection_assistants set is_active = false;
insert into public.inspection_assistants (id, user_id, name, work_days, starts_at, ends_at) values
  ('a8000000-0000-4000-a000-0000000000a8', 'e4000000-0000-4000-a000-0000000000e4', 'Privacy Assistant', '{0,1,2,3,4,5,6}', '08:00', '18:00');
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false;
insert into ids values
  ('start', ((((now() at time zone 'Africa/Lagos')::date + 14) + time '10:00') at time zone 'Africa/Lagos')::text),
  ('type', (select id::text from public.inspection_types where slug = 'standard'));
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.id(text) to anon, authenticated, service_role;

set role authenticated;
select set_config('request.jwt.claim.sub', 'c4000000-0000-4000-a000-0000000000c4', false);
insert into ids select 'b1', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), (select v::timestamptz from ids where k = 'start'), true,
  'Gate 2, Jabi Lake Mall', 'Private Customer', '08035550000', gen_random_uuid())::text;
select public.confirm_inspection_pay_later(pg_temp.id('b1'));
select pg_temp.check('the customer still reads their booking', exists (select 1 from public.inspection_bookings where id = pg_temp.id('b1')));

select set_config('request.jwt.claim.sub', 'e4000000-0000-4000-a000-0000000000e4', false);
select pg_temp.check('the assigned assistant still reads it', exists (select 1 from public.inspection_bookings where id = pg_temp.id('b1')));

select set_config('request.jwt.claim.sub', 'f4000000-0000-4000-a000-0000000000f4', false);
select pg_temp.check('the listing owner cannot read the booking row', not exists (select 1 from public.inspection_bookings where id = pg_temp.id('b1')));
select pg_temp.check('the listing owner cannot read its history', not exists (select 1 from public.inspection_booking_events where booking_id = pg_temp.id('b1')));
create temp table summary as select * from public.organization_inspections('00000000-0000-4000-a000-000000000001');
select pg_temp.check('the listing owner gets the summary', exists (select 1 from summary where property_slug = 'privacy-test-flat' and status = 'confirmed'));
select pg_temp.check('the summary has no customer details',
  not exists (select 1 from summary s where row(s.*)::text like '%08035550000%' or row(s.*)::text like '%Private Customer%' or row(s.*)::text like '%Jabi Lake%'));

select set_config('request.jwt.claim.sub', 'f5000000-0000-4000-a000-0000000000f5', false);
do $$ begin
  perform * from public.organization_inspections('00000000-0000-4000-a000-000000000001');
  perform pg_temp.check('people outside the organization get no summary', false);
exception when insufficient_privilege then perform pg_temp.check('people outside the organization get no summary', true); end $$;
reset role;

set role anon;
do $$ begin
  perform * from public.organization_inspections('00000000-0000-4000-a000-000000000001');
  perform pg_temp.check('guests cannot call the summary', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot call the summary', true); end $$;
reset role;

rollback;
