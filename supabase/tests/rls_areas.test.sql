-- Abuja areas and travel times (migration 20261214000016).
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('a0000000-0000-4000-a000-00000000000a', 'user@example.com'),
  ('d0000000-0000-4000-a000-00000000000d', 'admin@example.com');
insert into public.platform_admins (user_id) values ('d0000000-0000-4000-a000-00000000000d');

-- Data
select pg_temp.check('33 areas exist', (select count(*) from public.districts) = 33);
select pg_temp.check('the new satellite towns are listed',
  (select count(*) from public.districts where slug in ('gwagwalada', 'dutse', 'kuje', 'karu', 'nyanya', 'mpape')
     and kind = 'satellite_town') = 6);
select pg_temp.check('Airport Road is a corridor', (select kind from public.districts where slug = 'airport-road') = 'corridor');
select pg_temp.check('Wuse II is also found as "Wuse 2"', (select 'Wuse 2' = any (aliases) from public.districts where slug = 'wuse-ii'));
select pg_temp.check('the original 25 areas have a centre',
  (select count(*) from public.districts where lat is not null) >= 25);
do $$ begin
  update public.districts set lat = 6.5, lng = 3.4 where slug = 'maitama';  -- Lagos
  perform pg_temp.check('a centre outside the FCT is rejected', false);
exception when check_violation then perform pg_temp.check('a centre outside the FCT is rejected', true); end $$;
do $$ begin
  update public.districts set kind = 'village' where slug = 'maitama';
  perform pg_temp.check('an unknown kind is rejected', false);
exception when check_violation then perform pg_temp.check('an unknown kind is rejected', true); end $$;

-- Who can read and change areas
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check('guests can read areas, aliases and centres',
  (select count(*) from public.districts where slug = 'gwagwalada' and kind is not null) = 1);
with u as (update public.districts set name = 'X' where slug = 'apo' returning 1)
select pg_temp.check('guests cannot rename areas', (select count(*) from u) = 0);
reset role;

-- Migration 39: every pair of areas has a time, and bookings use it
select pg_temp.check('every area has a centre (migration 39)', (select count(*) from public.districts where lat is null) = 0);
select pg_temp.check('every pair of areas has a travel time (migration 39)', (select count(*) from public.inspection_travel_times) = 33 * 32);
select pg_temp.check('no stored time is under 15 minutes', (select min(minutes) from public.inspection_travel_times) >= 15);
select pg_temp.check('bookings use the stored time between areas',
  (select public.inspection_travel_minutes(f.id, t.id) = tt.minutes
   from public.districts f, public.districts t, public.inspection_travel_times tt
   where f.slug = 'gwagwalada' and t.slug = 'karu' and tt.from_district_id = f.id and tt.to_district_id = t.id));
delete from public.inspection_travel_times;

-- Travel times: only admins change them
insert into public.inspection_travel_times (from_district_id, to_district_id, minutes, peak_minutes, source)
select f.id, t.id, 25, 40, 'maps' from public.districts f, public.districts t where f.slug = 'kubwa' and t.slug = 'dutse';
select pg_temp.check('travel times store off-peak and peak minutes',
  (select peak_minutes from public.inspection_travel_times where minutes = 25) = 40);
do $$ begin
  update public.inspection_travel_times set source = 'guess' where minutes = 25;
  perform pg_temp.check('an unknown travel-time source is rejected', false);
exception when check_violation then perform pg_temp.check('an unknown travel-time source is rejected', true); end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-a000-00000000000a', false);
select pg_temp.check('anyone may read travel times (migration 18: public road minutes)', (select count(*) from public.inspection_travel_times) >= 1);
with u as (update public.inspection_travel_times set minutes = 1 returning 1)
select pg_temp.check('ordinary users cannot change travel times', (select count(*) from u) = 0);
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
select pg_temp.check('platform admins read travel times', (select count(*) from public.inspection_travel_times) >= 1);
reset role;

rollback;
