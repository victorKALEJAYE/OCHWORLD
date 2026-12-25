-- Listing pins (migration 29): the listing's team places and reads the exact
-- point; visitors and other agencies never see it; the public point is the
-- exact one moved 150-350 m, kept while the pin stays put, and nobody can
-- write it directly. Rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

-- Metres between two points (flat-earth, fine over a few hundred metres).
create or replace function pg_temp.metres(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql as
$$ select sqrt(power((lat2 - lat1) * 111320.0, 2) + power((lng2 - lng1) * 111320.0 * cos(radians(lat1)), 2)) $$;

insert into auth.users (id, email) values
  ('fb000000-0000-4000-a000-0000000000fb', 'loc.owner@example.com'),
  ('fc000000-0000-4000-a000-0000000000fc', 'loc.outsider@example.com')
on conflict do nothing;
insert into public.organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-a000-000000000001', 'fb000000-0000-4000-a000-0000000000fb', 'owner')
on conflict do nothing;
update public.organizations set verification_status = 'approved', verified_until = null
where id = '00000000-0000-4000-a000-000000000001';

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon, service_role;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.id(text) to anon, authenticated, service_role;
grant execute on function pg_temp.metres(double precision, double precision, double precision, double precision) to anon, authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', 'fb000000-0000-4000-a000-0000000000fb', false);
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, status, map_lat, map_lng)
  select '00000000-0000-4000-a000-000000000001', d.id, 'loc-flat', 'Location test flat', 'sale', 'residential', 'apartment', 40000000, 'draft', 9.0, 7.4
  from public.districts d where d.slug = 'jabi'
  returning id)
insert into ids select 'P', id::text from p;
reset role;
-- 5 photos: the least a listing needs to be published (migration 38).
insert into public.property_images (property_id, url, position)
select pg_temp.id('P'), 'https://example.com/' || gen_random_uuid() || '.jpg', g from generate_series(1, 5) g;
set role authenticated;
update public.properties set status = 'published' where id = pg_temp.id('P');
select pg_temp.check('a new listing cannot set its own public point',
  (select map_lat is null and map_lng is null from public.properties where id = pg_temp.id('P')));

insert into public.property_locations (property_id, lat, lng) values (pg_temp.id('P'), 9.0650, 7.4250);
select pg_temp.check('the team reads back its exact pin',
  (select lat = 9.0650 and lng = 7.4250 from public.property_locations where property_id = pg_temp.id('P')));
select pg_temp.check('the public point is 150-350 m from the exact pin',
  (select pg_temp.metres(9.0650, 7.4250, map_lat, map_lng) between 149 and 351 from public.properties where id = pg_temp.id('P')));
reset role;
insert into ids select 'LAT1', map_lat::text from public.properties where id = pg_temp.id('P');
set role authenticated;

update public.property_locations set lat = 9.0650 where property_id = pg_temp.id('P');
select pg_temp.check('saving the same pin keeps the same public point',
  (select map_lat::text = (select v from ids where k = 'LAT1') from public.properties where id = pg_temp.id('P')));

update public.properties set map_lat = 9.0650, map_lng = 7.4250 where id = pg_temp.id('P');
select pg_temp.check('the team cannot write the public point directly',
  (select pg_temp.metres(9.0650, 7.4250, map_lat, map_lng) > 149 from public.properties where id = pg_temp.id('P')));

do $$ begin
  update public.property_locations set lat = 6.45 where property_id = pg_temp.id('P');
  perform pg_temp.check('pins outside Abuja are refused', false);
exception when check_violation then perform pg_temp.check('pins outside Abuja are refused', true); end $$;

update public.property_locations set lat = 9.0700, lng = 7.4300 where property_id = pg_temp.id('P');
select pg_temp.check('moving the pin moves the public point with it',
  (select pg_temp.metres(9.0700, 7.4300, map_lat, map_lng) between 149 and 351 from public.properties where id = pg_temp.id('P')));

-- Another agency
select set_config('request.jwt.claim.sub', 'fc000000-0000-4000-a000-0000000000fc', false);
select pg_temp.check('other agencies cannot read the exact pin',
  not exists (select 1 from public.property_locations where property_id = pg_temp.id('P')));
update public.property_locations set lat = 9.1, lng = 7.5 where property_id = pg_temp.id('P');
delete from public.property_locations where property_id = pg_temp.id('P');
do $$ begin
  insert into public.property_locations (property_id, lat, lng) values (pg_temp.id('P'), 9.1, 7.5)
  on conflict (property_id) do update set lat = excluded.lat;
  perform pg_temp.check('other agencies cannot place a pin', false);
exception when insufficient_privilege then perform pg_temp.check('other agencies cannot place a pin', true); end $$;
reset role;
select pg_temp.check('other agencies cannot move or remove the pin',
  (select lat = 9.0700 from public.property_locations where property_id = pg_temp.id('P')));

-- Visitors
set role anon;
do $$ begin
  perform 1 from public.property_locations;
  perform pg_temp.check('visitors cannot read exact pins', false);
exception when insufficient_privilege then perform pg_temp.check('visitors cannot read exact pins', true); end $$;
select pg_temp.check('visitors see the approximate point on the published listing',
  (select map_lat is not null from public.properties where id = pg_temp.id('P')));
reset role;

-- Removing the pin
set role authenticated;
select set_config('request.jwt.claim.sub', 'fb000000-0000-4000-a000-0000000000fb', false);
delete from public.property_locations where property_id = pg_temp.id('P');
select pg_temp.check('removing the pin takes the listing off the map',
  (select map_lat is null and map_lng is null from public.properties where id = pg_temp.id('P')));
reset role;

rollback;
