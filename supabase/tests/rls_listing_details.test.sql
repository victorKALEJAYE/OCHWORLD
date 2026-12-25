-- Listing details (migration 28): the listing's organization sets them,
-- everyone reads them on published listings, nobody else changes them, and
-- the database refuses impossible values. Rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('f9000000-0000-4000-a000-0000000000f9', 'ld.owner@example.com'),
  ('fa000000-0000-4000-a000-0000000000fa', 'ld.outsider@example.com')
on conflict do nothing;
insert into public.organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-a000-000000000001', 'f9000000-0000-4000-a000-0000000000f9', 'owner')
on conflict do nothing;
update public.organizations set verification_status = 'approved', verified_until = null
where id = '00000000-0000-4000-a000-000000000001';

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon, service_role;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.id(text) to anon, authenticated, service_role;

set role authenticated;
select set_config('request.jwt.claim.sub', 'f9000000-0000-4000-a000-0000000000f9', false);
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, status,
                                 title_document, land_size_sqm, completion_percent, development_note)
  select '00000000-0000-4000-a000-000000000001', d.id, 'ld-duplex', 'LD duplex', 'sale', 'residential', 'duplex', 135000000, 'draft',
         'c_of_o', 500, 89, 'Light fittings and exterior finishing left.'
  from public.districts d where d.slug = 'jabi'
  returning id)
insert into ids select 'P', id::text from p;
reset role;
-- 5 photos: the least a listing needs to be published (migration 38).
insert into public.property_images (property_id, url, position)
select pg_temp.id('P'), 'https://example.com/' || gen_random_uuid() || '.jpg', g from generate_series(1, 5) g;
set role authenticated;
update public.properties set status = 'published' where id = pg_temp.id('P');
select pg_temp.check('the agency saves the new details', (select completion_percent from public.properties where id = pg_temp.id('P')) = 89);

do $$ begin
  update public.properties set completion_percent = 101 where id = pg_temp.id('P');
  perform pg_temp.check('completion above 100% is refused', false);
exception when check_violation then perform pg_temp.check('completion above 100% is refused', true); end $$;
do $$ begin
  update public.properties set title_document = 'verified_by_us' where id = pg_temp.id('P');
  perform pg_temp.check('unknown title documents are refused', false);
exception when check_violation then perform pg_temp.check('unknown title documents are refused', true); end $$;
do $$ begin
  update public.properties set development_note = repeat('x', 201) where id = pg_temp.id('P');
  perform pg_temp.check('long development notes are refused', false);
exception when check_violation then perform pg_temp.check('long development notes are refused', true); end $$;

select set_config('request.jwt.claim.sub', 'fa000000-0000-4000-a000-0000000000fa', false);
update public.properties set completion_percent = 100, title_document = 'other' where id = pg_temp.id('P');
reset role;
select pg_temp.check('people outside the agency cannot change them',
  (select completion_percent = 89 and title_document = 'c_of_o' from public.properties where id = pg_temp.id('P')));

set role anon;
select pg_temp.check('visitors read them on the published listing',
  (select land_size_sqm = 500 and development_note like 'Light%' from public.properties where id = pg_temp.id('P')));
reset role;

rollback;
