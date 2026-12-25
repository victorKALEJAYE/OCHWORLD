-- Photos and likes (migration 38): 5 photos to publish, a live listing keeps
-- at least 5, and landlords see how many people saved a listing, never who.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('e1000000-0000-4000-a000-0000000000e1', 'ph.owner@example.com'),
  ('e2000000-0000-4000-a000-0000000000e2', 'ph.agent@example.com'),
  ('e3000000-0000-4000-a000-0000000000e3', 'ph.fan1@example.com'),
  ('e4000000-0000-4000-a000-0000000000e4', 'ph.fan2@example.com')
on conflict do nothing;
insert into public.organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-a000-000000000001', 'e1000000-0000-4000-a000-0000000000e1', 'owner'),
  ('00000000-0000-4000-a000-000000000001', 'e2000000-0000-4000-a000-0000000000e2', 'agent')
on conflict do nothing;
update public.organizations set verification_status = 'approved', verified_until = null, restrict_agents_to_assigned = true
where id = '00000000-0000-4000-a000-000000000001';

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v from ids where k = key $$;
create or replace function pg_temp.photos(p uuid, n int) returns void language sql security definer as $$
  insert into public.property_images (property_id, url, position)
  select p, 'https://example.com/' || gen_random_uuid() || '.jpg', g from generate_series(1, n) g $$;
create or replace function pg_temp.try(q text) returns text language plpgsql as $$
declare n int;
begin
  execute q;
  get diagnostics n = row_count;
  return n::text;
exception when others then return sqlstate || ' ' || sqlerrm; end $$;
grant execute on function pg_temp.id(text), pg_temp.photos(uuid, int), pg_temp.try(text) to authenticated, anon;

with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, s.slug, 'Photo flat', 'rent', 'residential', 'apartment', 3000000, 'year', s.st::public.listing_status
  from (select id from public.districts where slug = 'jabi') d, (values ('ph-draft', 'draft'), ('ph-old', 'published')) s(slug, st)
  returning id, slug)
insert into ids select slug, id from p;
select pg_temp.photos(pg_temp.id('ph-draft'), 4);

set role authenticated;
select set_config('request.jwt.claim.sub', 'e1000000-0000-4000-a000-0000000000e1', false);
select pg_temp.check('4 photos are not enough to publish',
  pg_temp.try(format('update public.properties set status = ''published'' where id = %L', pg_temp.id('ph-draft'))) = 'OCH04 min_photos: 5');
select pg_temp.check('...nor with several listings at once',
  pg_temp.try(format('select public.bulk_set_listing_status(array[%L]::uuid[], ''published'')', pg_temp.id('ph-draft'))) like 'OCH04%');
select pg_temp.check('a listing cannot be created already published',
  pg_temp.try('insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, status)
    select ''00000000-0000-4000-a000-000000000001'', id, ''ph-direct'', ''Straight to live'', ''sale'', ''land'', ''land'', 1000000, ''published''
    from public.districts limit 1') like 'OCH04%');
select pg_temp.photos(pg_temp.id('ph-draft'), 1);
select pg_temp.check('5 photos are enough',
  pg_temp.try(format('update public.properties set status = ''published'' where id = %L', pg_temp.id('ph-draft'))) = '1');
select pg_temp.check('a live listing cannot drop below 5',
  pg_temp.try(format('delete from public.property_images where property_id = %L and position = 1', pg_temp.id('ph-draft'))) = 'OCH04 live_min_photos: 5');
select pg_temp.photos(pg_temp.id('ph-draft'), 1);
select pg_temp.check('with a sixth photo, one can be removed',
  pg_temp.try(format('delete from public.property_images where id = (select id from public.property_images where property_id = %L limit 1)', pg_temp.id('ph-draft'))) = '1');
select pg_temp.check('a listing live before the rule can still be edited',
  pg_temp.try(format('update public.properties set title = ''Photo flat edited'', status = ''published'' where id = %L', pg_temp.id('ph-old'))) = '1');
select pg_temp.check('...but not published again without photos',
  pg_temp.try(format('update public.properties set status = ''draft'' where id = %L', pg_temp.id('ph-old'))) = '1'
  and pg_temp.try(format('update public.properties set status = ''published'' where id = %L', pg_temp.id('ph-old'))) like 'OCH04%');

-- ── Likes ──
select set_config('request.jwt.claim.sub', 'e3000000-0000-4000-a000-0000000000e3', false);
insert into public.saved_properties (property_id) values (pg_temp.id('ph-draft'));
select set_config('request.jwt.claim.sub', 'e4000000-0000-4000-a000-0000000000e4', false);
insert into public.saved_properties (property_id) values (pg_temp.id('ph-draft'));
select pg_temp.check('someone outside the organization cannot read its likes',
  pg_temp.try('select * from public.listing_likes(''00000000-0000-4000-a000-000000000001'')') like '42501%');
select set_config('request.jwt.claim.sub', 'e1000000-0000-4000-a000-0000000000e1', false);
select pg_temp.check('the owner sees how many people liked it',
  (select likes from public.listing_likes('00000000-0000-4000-a000-000000000001') where property_id = pg_temp.id('ph-draft')) = 2);
select pg_temp.check('...and zero where nobody did',
  (select likes from public.listing_likes('00000000-0000-4000-a000-000000000001') where property_id = pg_temp.id('ph-old')) = 0);
select pg_temp.check('...but not who', not exists (select 1 from public.saved_properties where property_id = pg_temp.id('ph-draft')));
select set_config('request.jwt.claim.sub', 'e2000000-0000-4000-a000-0000000000e2', false);
select pg_temp.check('a limited agent sees no likes for other listings',
  not exists (select 1 from public.listing_likes('00000000-0000-4000-a000-000000000001')));
set role anon;
select pg_temp.check('guests cannot read likes',
  pg_temp.try('select * from public.listing_likes(''00000000-0000-4000-a000-000000000001'')') like '42501%');
set role authenticated;
select set_config('request.jwt.claim.sub', 'e1000000-0000-4000-a000-0000000000e1', false);
select pg_temp.check('deleting a whole live listing still works',
  pg_temp.try(format('delete from public.properties where id = %L', pg_temp.id('ph-draft'))) = '1');
reset role;

rollback;
