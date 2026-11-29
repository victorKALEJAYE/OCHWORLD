-- Homepage layers: hot-deal labels, short-lets, premium partners (migration 20261129000011).
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('a0000000-0000-4000-a000-00000000000a', 'owner_a@example.com'),
  ('d0000000-0000-4000-a000-00000000000d', 'admin@example.com');
insert into public.organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-a000-000000000001', 'a0000000-0000-4000-a000-00000000000a', 'owner');
insert into public.platform_admins (user_id, note) values ('d0000000-0000-4000-a000-00000000000d', 'test');

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;

-- Owner creates a short-let listing and tries to give it a deal label.
set role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-a000-00000000000a', false);
with i as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, deal_label)
  select '00000000-0000-4000-a000-000000000001', id, 'short-let-x1', 'Short-let apartment', 'rent', 'residential', 'apartment', 80000, 'day', 'Free night'
  from public.districts where slug = 'jabi'
  returning id
)
insert into ids select 'listing', id::text from i;
select pg_temp.check('rent can be priced per night (short-let)',
  (select rent_period::text from public.properties where id = (select v::uuid from ids where k = 'listing')) = 'day');
select pg_temp.check('members cannot set a deal label on insert',
  (select deal_label from public.properties where id = (select v::uuid from ids where k = 'listing')) is null);
update public.properties set deal_label = 'Huge discount' where id = (select v::uuid from ids where k = 'listing');
select pg_temp.check('members cannot set a deal label on update',
  (select deal_label from public.properties where id = (select v::uuid from ids where k = 'listing')) is null);
do $$ begin
  update public.organizations set is_premium_partner = true where id = '00000000-0000-4000-a000-000000000001';
  perform pg_temp.check('members cannot make their organization a premium partner', false);
exception when insufficient_privilege then perform pg_temp.check('members cannot make their organization a premium partner', true); end $$;

-- The OCHWORLD team (platform admin) sets the deal.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
update public.properties set deal_label = 'No agency fee' where id = (select v::uuid from ids where k = 'listing');
select pg_temp.check('platform admin sets a deal label',
  (select deal_label from public.properties where id = (select v::uuid from ids where k = 'listing')) = 'No agency fee');
do $$ begin
  update public.properties set deal_label = 'x' where id = (select v::uuid from ids where k = 'listing');
  perform pg_temp.check('deal labels must be 3 to 40 characters', false);
exception when check_violation then perform pg_temp.check('deal labels must be 3 to 40 characters', true); end $$;

-- Owner edits other fields; the deal label stays.
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-a000-00000000000a', false);
update public.properties set title = 'Short-let studio, Jabi' where id = (select v::uuid from ids where k = 'listing');
select pg_temp.check('a member edit keeps the admin deal label',
  (select deal_label from public.properties where id = (select v::uuid from ids where k = 'listing')) = 'No agency fee');
reset role;

-- Everyone can read the premium-partner flag.
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform is_premium_partner from public.organizations limit 1;
  perform pg_temp.check('guests can read who is a premium partner', true);
exception when others then perform pg_temp.check('guests can read who is a premium partner: ' || sqlerrm, false); end $$;
select pg_temp.check('property-support services are public',
  (select count(*) from public.legal_services where kind = 'property') = 3);
reset role;

rollback;
