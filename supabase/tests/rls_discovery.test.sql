-- Discovery (migration 20261215000018): ranking settings and candidates.
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('a0000000-0000-4000-a000-00000000000a', 'user@example.com'),
  ('d0000000-0000-4000-a000-00000000000d', 'admin@example.com');
insert into public.platform_admins (user_id) values ('d0000000-0000-4000-a000-00000000000d');

-- One enquiry and one save on the Jabi apartment, made before the checks.
insert into public.enquiries (property_id, name, email, message)
select id, 'Seeker', 'seeker@example.com', 'Is this still available?' from public.properties where slug = 'test-2-bed-apartment-jabi';
insert into public.saved_properties (user_id, property_id)
select 'a0000000-0000-4000-a000-00000000000a', id from public.properties where slug = 'test-2-bed-apartment-jabi';

-- Settings
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check('guests read the ranking settings', (select w_location from public.ranking_settings) = 0.25);
do $$ begin
  update public.ranking_settings set w_location = 0.9;
  perform pg_temp.check('guests cannot change ranking settings', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot change ranking settings', true); end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-a000-00000000000a', false);
with u as (update public.ranking_settings set w_location = 0.9 returning 1)
select pg_temp.check('ordinary users cannot change ranking settings', (select count(*) from u) = 0);
do $$ begin
  insert into public.ranking_settings (id) values (true);
  perform pg_temp.check('nobody adds a second settings row', false);
exception when insufficient_privilege or unique_violation then perform pg_temp.check('nobody adds a second settings row', true); end $$;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
update public.ranking_settings set w_location = 0.30;
select pg_temp.check('admins change a weight; the version goes up and the editor is recorded',
  (select w_location = 0.30 and version = 2 and updated_by = 'd0000000-0000-4000-a000-00000000000d' from public.ranking_settings));
do $$ begin
  update public.ranking_settings set w_quality = 2;
  perform pg_temp.check('a weight above 1 is rejected', false);
exception when check_violation then perform pg_temp.check('a weight above 1 is rejected', true); end $$;
do $$ begin
  update public.ranking_settings set version = 99;
  perform pg_temp.check('the version cannot be set by hand', false);
exception when insufficient_privilege then perform pg_temp.check('the version cannot be set by hand', true); end $$;
reset role;

-- Candidates
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check('guests get every published listing and no drafts',
  (select count(*) from public.discovery_candidates()) = (select count(*) from public.properties where status = 'published')
  and not exists (select 1 from public.discovery_candidates() c join public.properties p on p.id = c.id where p.status <> 'published'));
select pg_temp.check('hard filter: rent only',
  (select bool_and(listing_type = 'rent') from public.discovery_candidates(p_listing => 'rent')));
select pg_temp.check('hard filter: budget and bedrooms',
  (select bool_and(price <= 10000000 and bedrooms >= 2) from public.discovery_candidates(p_max_price => 10000000, p_min_beds => 2)));
select pg_temp.check('featured only',
  (select bool_and(is_featured) from public.discovery_candidates(p_featured_only => true)));
select pg_temp.check('the limit is capped', (select count(*) from public.discovery_candidates(p_limit => 2)) = 2);
select pg_temp.check('engagement comes back as counts (1 enquiry, 1 save on the Jabi flat)',
  (select enquiries_30d = 1 and saves_30d = 1 from public.discovery_candidates() c
     join public.properties p on p.id = c.id where p.slug = 'test-2-bed-apartment-jabi'));
select pg_temp.check('sample organizations count as legacy (exempt, unverified)',
  (select bool_and(trust = 'legacy') from public.discovery_candidates()));
select pg_temp.check('the area comes back as its slug',
  (select district from public.discovery_candidates() c join public.properties p on p.id = c.id
     where p.slug = 'test-2-bed-apartment-jabi') = 'jabi');
-- Counting stays private: guests still can't read the rows behind the counts.
do $$ declare n int; begin
  select count(*) into n from public.enquiries;
  perform pg_temp.check('guests still cannot read enquiries', n = 0);
exception when insufficient_privilege then perform pg_temp.check('guests still cannot read enquiries', true); end $$;
select pg_temp.check('guests read travel times', (select count(*) from public.inspection_travel_times) >= 0);
do $$ begin
  insert into public.inspection_travel_times (from_district_id, to_district_id, minutes) values (1, 2, 5);
  perform pg_temp.check('guests cannot add travel times', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot add travel times', true); end $$;
reset role;

rollback;
