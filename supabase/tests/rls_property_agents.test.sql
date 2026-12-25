-- Agents per listing (migration 26): off by default; when an organization
-- turns it on, agents work only on listings assigned to them or created by
-- them. Owners and admins see everything. Rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

-- Org 1 people: owner O, agents A1 and A2. Outsider X (member of no org here).
insert into auth.users (id, email) values
  ('f6000000-0000-4000-a000-0000000000f6', 'pa.owner@example.com'),
  ('a1000000-0000-4000-a000-0000000000a1', 'pa.agent1@example.com'),
  ('a2000000-0000-4000-a000-0000000000a2', 'pa.agent2@example.com'),
  ('f7000000-0000-4000-a000-0000000000f7', 'pa.outsider@example.com')
on conflict do nothing;
insert into public.organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-a000-000000000001', 'f6000000-0000-4000-a000-0000000000f6', 'owner'),
  ('00000000-0000-4000-a000-000000000001', 'a1000000-0000-4000-a000-0000000000a1', 'agent'),
  ('00000000-0000-4000-a000-000000000001', 'a2000000-0000-4000-a000-0000000000a2', 'agent')
on conflict do nothing;
update public.organizations set verification_status = 'approved', verified_until = null
where id = '00000000-0000-4000-a000-000000000001';

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon, service_role;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.id(text) to anon, authenticated, service_role;
insert into ids values ('jabi', (select id::text from public.districts where slug = 'jabi'));

-- The owner adds a published listing P1 and a draft D1.
set role authenticated;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-a000-0000000000f6', false);
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status, created_by)
  values ('00000000-0000-4000-a000-000000000001', (select v::smallint from ids where k = 'jabi'), 'pa-published', 'PA published flat',
          'rent', 'residential', 'apartment', 3000000, 'year', 'draft', 'a1000000-0000-4000-a000-0000000000a1')
  returning id, created_by)
insert into ids select 'P1', id::text from p;
select pg_temp.check('created_by is set by the database, not the form',
  (select created_by from public.properties where id = pg_temp.id('P1')) = 'f6000000-0000-4000-a000-0000000000f6');
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  values ('00000000-0000-4000-a000-000000000001', (select v::smallint from ids where k = 'jabi'), 'pa-draft', 'PA draft flat',
          'rent', 'residential', 'apartment', 3000000, 'year', 'draft')
  returning id)
insert into ids select 'D1', id::text from p;
reset role;
-- 5 photos: the least a listing needs to be published (migration 38).
insert into public.property_images (property_id, url, position)
select pg_temp.id('P1'), 'https://example.com/' || gen_random_uuid() || '.jpg', g from generate_series(1, 5) g;
update public.properties set status = 'published', published_at = now() where id = pg_temp.id('P1');
insert into public.enquiries (property_id, name, email, message)
values (pg_temp.id('P1'), 'Guest One', 'guest1@example.com', 'Is the PA published flat available?');

-- ── Off (default): agents see everything, as before ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-0000000000a2', false);
select pg_temp.check('restriction is off by default: an agent sees the draft',
  exists (select 1 from public.properties where id = pg_temp.id('D1')));
select pg_temp.check('...and the enquiries', exists (select 1 from public.enquiries where property_id = pg_temp.id('P1')));
select pg_temp.check('...and works on every listing', public.my_listing_ids('00000000-0000-4000-a000-000000000001') is null);

-- Agents cannot switch it, nor assign.
do $$ begin
  update public.organizations set restrict_agents_to_assigned = true where id = '00000000-0000-4000-a000-000000000001';
  perform pg_temp.check('agents cannot turn the restriction on',
    not (select restrict_agents_to_assigned from public.organizations where id = '00000000-0000-4000-a000-000000000001'));
exception when insufficient_privilege then perform pg_temp.check('agents cannot turn the restriction on', true); end $$;
do $$ begin
  insert into public.property_agents (property_id, user_id) values (pg_temp.id('D1'), 'a2000000-0000-4000-a000-0000000000a2');
  perform pg_temp.check('agents cannot assign themselves', false);
exception when insufficient_privilege then perform pg_temp.check('agents cannot assign themselves', true); end $$;

-- ── The owner turns it on and assigns P1 to agent 1 ──
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-a000-0000000000f6', false);
update public.organizations set restrict_agents_to_assigned = true where id = '00000000-0000-4000-a000-000000000001';
insert into public.property_agents (property_id, user_id) values (pg_temp.id('P1'), 'a1000000-0000-4000-a000-0000000000a1');
select pg_temp.check('the owner can switch it on', (select restrict_agents_to_assigned from public.organizations where id = '00000000-0000-4000-a000-000000000001'));
do $$ begin
  insert into public.property_agents (property_id, user_id) values (pg_temp.id('P1'), 'f7000000-0000-4000-a000-0000000000f7');
  perform pg_temp.check('only members can be assigned', false);
exception when check_violation then perform pg_temp.check('only members can be assigned', true); end $$;
select pg_temp.check('the owner still sees everything',
  exists (select 1 from public.properties where id = pg_temp.id('D1')) and public.my_listing_ids('00000000-0000-4000-a000-000000000001') is null);

-- Agent 1: the assigned listing only.
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-a000-0000000000a1', false);
select pg_temp.check('an assigned agent works on their listing', public.can_work_on_listing('00000000-0000-4000-a000-000000000001', pg_temp.id('P1')));
select pg_temp.check('...sees its enquiries', exists (select 1 from public.enquiries where property_id = pg_temp.id('P1')));
select pg_temp.check('...gets only that listing in their list',
  public.my_listing_ids('00000000-0000-4000-a000-000000000001') = array[pg_temp.id('P1')]);
select pg_temp.check('...does not see another listing''s draft', not exists (select 1 from public.properties where id = pg_temp.id('D1')));
with u as (update public.properties set title = 'PA draft renamed' where id = pg_temp.id('D1') returning 1)
select pg_temp.check('...cannot edit another listing', (select count(*) from u) = 0);
with u as (update public.properties set title = 'PA published flat (edited)' where id = pg_temp.id('P1') returning 1)
select pg_temp.check('...can edit their own', (select count(*) from u) = 1);

-- Agent 2: nothing assigned, but can still add a listing and work on it.
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-0000000000a2', false);
select pg_temp.check('an unassigned agent sees no enquiries', not exists (select 1 from public.enquiries where property_id = pg_temp.id('P1')));
with u as (update public.enquiries set status = 'closed' where property_id = pg_temp.id('P1') returning 1)
select pg_temp.check('...cannot change their status', (select count(*) from u) = 0);
select pg_temp.check('...can still read the public listing page', exists (select 1 from public.properties where id = pg_temp.id('P1') and status = 'published'));
with u as (update public.properties set title = 'hijacked' where id = pg_temp.id('P1') returning 1)
select pg_temp.check('...but cannot edit it', (select count(*) from u) = 0);
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  values ('00000000-0000-4000-a000-000000000001', (select v::smallint from ids where k = 'jabi'), 'pa-agent2', 'Agent two flat',
          'rent', 'residential', 'apartment', 3000000, 'year', 'draft')
  returning id)
insert into ids select 'A2L', id::text from p;
select pg_temp.check('an agent works on a listing they created', public.can_work_on_listing('00000000-0000-4000-a000-000000000001', pg_temp.id('A2L')));
with u as (update public.properties set created_by = 'a1000000-0000-4000-a000-0000000000a1' where id = pg_temp.id('A2L') returning created_by)
select pg_temp.check('created_by cannot be changed', (select created_by from u) = 'a2000000-0000-4000-a000-0000000000a2');
reset role;

-- ── Enquiry notices follow the same rule ──
with e as (
  insert into public.enquiries (property_id, name, email, message)
  values (pg_temp.id('P1'), 'Guest Two', 'guest2@example.com', 'Can I see the PA flat this week?') returning id)
insert into ids select 'E2', id::text from e;
select pg_temp.check('the assigned agent and the owner are notified',
  (select count(*) from public.notifications where entity_id = pg_temp.id('E2')
     and user_id in ('a1000000-0000-4000-a000-0000000000a1', 'f6000000-0000-4000-a000-0000000000f6')) = 2);
select pg_temp.check('an unassigned agent is not notified',
  not exists (select 1 from public.notifications where entity_id = pg_temp.id('E2') and user_id = 'a2000000-0000-4000-a000-0000000000a2'));

-- ── Ads: agents request for their listings; owners pay ──
insert into public.ad_packages (placement, name, days, price_naira, is_active) values ('search_results', 'PA package', 7, 20000, true);
set role authenticated;
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-0000000000a2', false);
do $$ begin
  perform public.create_ad_campaign(pg_temp.id('P1'), (select id from public.ad_packages where name = 'PA package'));
  perform pg_temp.check('an agent cannot promote a listing they don''t work on', false);
exception when insufficient_privilege then perform pg_temp.check('an agent cannot promote a listing they don''t work on', true); end $$;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-a000-0000000000a1', false);
insert into ids select 'ad', public.create_ad_campaign(pg_temp.id('P1'), (select id from public.ad_packages where name = 'PA package'))::text;
select pg_temp.check('an agent can request an ad for their listing', exists (select 1 from public.ad_campaigns where id = pg_temp.id('ad')));
reset role;
update public.ad_campaigns set status = 'approved' where id = pg_temp.id('ad');
select pg_temp.check('the requesting agent hears it was approved',
  exists (select 1 from public.notifications where user_id = 'a1000000-0000-4000-a000-0000000000a1' and kind = 'ad_approved'));
set role authenticated;
do $$ begin
  perform * from public.begin_ad_payment(pg_temp.id('ad'));
  perform pg_temp.check('agents cannot pay for ads', false);
exception when insufficient_privilege then perform pg_temp.check('agents cannot pay for ads', true); end $$;
select set_config('request.jwt.claim.sub', 'f6000000-0000-4000-a000-0000000000f6', false);
select pg_temp.check('the owner can pay', (select count(*) from public.begin_ad_payment(pg_temp.id('ad'))) = 1);
reset role;

-- ── Leaving the organization drops assignments ──
delete from public.organization_members where user_id = 'a1000000-0000-4000-a000-0000000000a1' and organization_id = '00000000-0000-4000-a000-000000000001';
select pg_temp.check('leaving the organization removes assignments',
  not exists (select 1 from public.property_agents where user_id = 'a1000000-0000-4000-a000-0000000000a1'));
set role authenticated;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-a000-0000000000a1', false);
select pg_temp.check('...and access', not public.can_work_on_listing('00000000-0000-4000-a000-000000000001', pg_temp.id('P1')));
reset role;

rollback;
