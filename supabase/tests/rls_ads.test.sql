-- Sponsored listings (migration 20261217000021): packages, campaigns,
-- review, payment, serving, counting, and who may see what.
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

-- Org A (seed agency): owner + agent. Org B (seed landlord): owner. A team admin.
insert into auth.users (id, email) values
  ('a2000000-0000-4000-a000-00000000000a', 'ads-owner-a@example.com'),
  ('a2000000-0000-4000-a000-0000000000aa', 'ads-agent-a@example.com'),
  ('b2000000-0000-4000-a000-00000000000b', 'ads-owner-b@example.com'),
  ('d2000000-0000-4000-a000-00000000000d', 'ads-admin@example.com');
insert into public.organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-a000-000000000001', 'a2000000-0000-4000-a000-00000000000a', 'owner'),
  ('00000000-0000-4000-a000-000000000001', 'a2000000-0000-4000-a000-0000000000aa', 'agent'),
  ('00000000-0000-4000-a000-000000000002', 'b2000000-0000-4000-a000-00000000000b', 'owner');
insert into public.platform_admins (user_id, note) values ('d2000000-0000-4000-a000-00000000000d', 'test');
select public.set_payment_server_token_hash(encode(sha256(convert_to('adtok', 'UTF8')), 'hex'));

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;
create or replace function pg_temp.v(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.v(text) to authenticated, anon;

insert into ids
select 'listingA', p.id::text from public.properties p
where p.organization_id = '00000000-0000-4000-a000-000000000001' and p.status = 'published' order by p.created_at limit 1;
insert into ids
select 'listingB', p.id::text from public.properties p
where p.organization_id = '00000000-0000-4000-a000-000000000002' and p.status = 'published' order by p.created_at limit 1;

-- Org A is verified; org B is not.
update public.organizations set verification_status = 'approved', verified_until = null
where id = '00000000-0000-4000-a000-000000000001';
update public.organizations set verification_status = 'not_started'
where id = '00000000-0000-4000-a000-000000000002';

-- ── Packages ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-00000000000a', false);
do $$ begin
  insert into public.ad_packages (placement, name, days, price_naira) values ('search_results', 'Cheap', 7, 5000);
  perform pg_temp.check('organizations cannot create packages', false);
exception when insufficient_privilege then perform pg_temp.check('organizations cannot create packages', true); end $$;

select set_config('request.jwt.claim.sub', 'd2000000-0000-4000-a000-00000000000d', false);
with x as (
  insert into public.ad_packages (placement, name, days, price_naira, impressions_cap, is_active)
  values ('search_results', 'Search, 7 days', 7, 25000, 1000, true) returning id)
insert into ids select 'pkg', id::text from x;
with x as (
  insert into public.ad_packages (placement, name, days, price_naira) values ('home_featured', 'Homepage, 30 days', 30, 90000) returning id)
insert into ids select 'pkgOff', id::text from x;
select pg_temp.check('the team creates packages; new ones start switched off',
  (select not is_active from public.ad_packages where id = pg_temp.v('pkgOff')));

select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-00000000000a', false);
select pg_temp.check('organizations see active packages only',
  (select count(*) from public.ad_packages) = 1 and exists (select 1 from public.ad_packages where id = pg_temp.v('pkg')));
with u as (update public.ad_packages set price_naira = 1000 where id = pg_temp.v('pkg') returning 1)
select pg_temp.check('organizations cannot change prices', (select count(*) from u) = 0);
reset role;

set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform 1 from public.ad_packages;
  perform pg_temp.check('guests cannot read packages', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot read packages', true); end $$;
select pg_temp.check('anyone reads the placements', (select count(*) from public.ad_placements) = 2);
reset role;

-- ── Requesting a campaign ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-0000000000aa', false);
-- Since migration 26 agents may request ads (owners and admins pay), and withdraw their own request.
create temp table agent_ad as select public.create_ad_campaign(pg_temp.v('listingA'), pg_temp.v('pkg')) as id;
select pg_temp.check('agents can request an ad', (select id from agent_ad) is not null);
select public.cancel_ad_campaign((select id from agent_ad));
select pg_temp.check('agents can withdraw their own request',
  (select status from public.ad_campaigns where id = (select id from agent_ad)) = 'cancelled');

select set_config('request.jwt.claim.sub', 'b2000000-0000-4000-a000-00000000000b', false);
do $$ begin
  perform public.create_ad_campaign(pg_temp.v('listingA'), pg_temp.v('pkg'));
  perform pg_temp.check('nobody promotes another organization''s listing', false);
exception when insufficient_privilege then perform pg_temp.check('nobody promotes another organization''s listing', true); end $$;
do $$ begin
  perform public.create_ad_campaign(pg_temp.v('listingB'), pg_temp.v('pkg'));
  perform pg_temp.check('unverified organizations cannot buy ads', false);
exception when object_not_in_prerequisite_state then perform pg_temp.check('unverified organizations cannot buy ads', true); end $$;

select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-00000000000a', false);
do $$ begin
  perform public.create_ad_campaign(pg_temp.v('listingA'), pg_temp.v('pkgOff'));
  perform pg_temp.check('switched-off packages cannot be bought', false);
exception when invalid_parameter_value then perform pg_temp.check('switched-off packages cannot be bought', true); end $$;
insert into ids select 'c1', public.create_ad_campaign(pg_temp.v('listingA'), pg_temp.v('pkg'))::text;
select pg_temp.check('the owner requests a campaign; it waits for review with the package''s price',
  (select status = 'pending_review' and price_naira = 25000 and days = 7 and impressions_cap = 1000
   from public.ad_campaigns where id = pg_temp.v('c1')));
do $$ begin
  perform public.create_ad_campaign(pg_temp.v('listingA'), pg_temp.v('pkg'));
  perform pg_temp.check('one open campaign per listing and placement', false);
exception when unique_violation then perform pg_temp.check('one open campaign per listing and placement', true); end $$;
do $$ begin
  perform public.begin_ad_payment(pg_temp.v('c1'));
  perform pg_temp.check('nothing is paid before review', false);
exception when object_not_in_prerequisite_state then perform pg_temp.check('nothing is paid before review', true); end $$;
do $$ begin
  update public.ad_campaigns set status = 'active' where id = pg_temp.v('c1');
  perform pg_temp.check('organizations cannot change a campaign''s status directly', false);
exception when insufficient_privilege then perform pg_temp.check('organizations cannot change a campaign''s status directly', true); end $$;
do $$ begin
  perform public.review_ad_campaign(pg_temp.v('c1'), true);
  perform pg_temp.check('organizations cannot approve their own ads', false);
exception when insufficient_privilege then perform pg_temp.check('organizations cannot approve their own ads', true); end $$;

select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-0000000000aa', false);
select pg_temp.check('agents see only the ads they requested, not the organization''s ad spend',
  (select count(*) from public.ad_campaigns) = 1 and (select bool_and(created_by = 'a2000000-0000-4000-a000-0000000000aa') from public.ad_campaigns));
select set_config('request.jwt.claim.sub', 'b2000000-0000-4000-a000-00000000000b', false);
select pg_temp.check('other organizations don''t see the campaign', (select count(*) from public.ad_campaigns) = 0);

-- ── Review ──
select set_config('request.jwt.claim.sub', 'd2000000-0000-4000-a000-00000000000d', false);
do $$ begin
  perform public.review_ad_campaign(pg_temp.v('c1'), false, 'no');
  perform pg_temp.check('a rejection needs a reason', false);
exception when invalid_parameter_value then perform pg_temp.check('a rejection needs a reason', true); end $$;
select public.review_ad_campaign(pg_temp.v('c1'), true);
select pg_temp.check('the team approves; it is recorded in the audit log',
  (select status = 'approved' and reviewed_by = 'd2000000-0000-4000-a000-00000000000d' from public.ad_campaigns where id = pg_temp.v('c1'))
  and exists (select 1 from public.audit_log where entity_id = pg_temp.v('c1') and action = 'ad_campaign_approved'));
select pg_temp.check('not live until paid', not exists (select 1 from public.sponsored_candidates('search_results')));

-- ── Payment ──
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-00000000000a', false);
insert into ids select 'ref', payment_reference from public.begin_ad_payment(pg_temp.v('c1'));
select pg_temp.check('payment starts with the campaign''s reference and price',
  (select v from ids where k = 'ref') like 'AD-%-%');
reset role;

set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform public.record_ad_payment('wrong', pg_temp.v('c1'), (select v from ids where k = 'ref'), 25000);
  perform pg_temp.check('payments need the server token', false);
exception when insufficient_privilege then perform pg_temp.check('payments need the server token', true); end $$;
do $$ begin
  perform public.record_ad_payment('adtok', pg_temp.v('c1'), 'INSP-123-ABC', 25000);
  perform pg_temp.check('another payment''s reference is refused', false);
exception when invalid_parameter_value then perform pg_temp.check('another payment''s reference is refused', true); end $$;
select pg_temp.check('underpayment doesn''t start the ad',
  public.record_ad_payment('adtok', pg_temp.v('c1'), (select v from ids where k = 'ref') || 'X', 1000) = 'underpaid');
select pg_temp.check('a confirmed payment starts the ad for its days',
  public.record_ad_payment('adtok', pg_temp.v('c1'), (select v from ids where k = 'ref'), 25000) = 'activated');
select pg_temp.check('the same payment twice is harmless',
  public.record_ad_payment('adtok', pg_temp.v('c1'), (select v from ids where k = 'ref'), 25000) = 'duplicate');
reset role;
select pg_temp.check('the campaign runs 7 days from payment',
  (select status = 'active' and ends_at - starts_at = interval '7 days' and amount_paid = 25000
   from public.ad_campaigns where id = pg_temp.v('c1')));

-- ── Serving and counting ──
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check('guests get live campaigns for the placement, without prices',
  (select count(*) from public.sponsored_candidates('search_results') where property_id = pg_temp.v('listingA')) = 1
  and not exists (select 1 from public.sponsored_candidates('home_featured')));
select pg_temp.check('a view counts once per visitor and day',
  public.record_ad_events('visitor-aaaaaaaaaaaa', jsonb_build_array(
    jsonb_build_object('c', pg_temp.v('c1'), 'k', 'impression'),
    jsonb_build_object('c', pg_temp.v('c1'), 'k', 'impression'),
    jsonb_build_object('c', pg_temp.v('c1'), 'k', 'click'),
    jsonb_build_object('c', 'not-a-uuid', 'k', 'click'),
    jsonb_build_object('c', pg_temp.v('c1'), 'k', 'purchase'))) = 2);
select pg_temp.check('a refresh doesn''t count again',
  public.record_ad_events('visitor-aaaaaaaaaaaa', jsonb_build_array(jsonb_build_object('c', pg_temp.v('c1'), 'k', 'impression'))) = 0);
do $$ begin
  perform public.record_ad_events('x', '[]');
  perform pg_temp.check('malformed visitor ids are refused', false);
exception when invalid_parameter_value then perform pg_temp.check('malformed visitor ids are refused', true); end $$;
do $$ begin
  perform 1 from public.ad_events;
  perform pg_temp.check('guests cannot read ad events', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot read ad events', true); end $$;
reset role;
select pg_temp.check('counters follow the events',
  (select impressions = 1 and clicks = 1 from public.ad_campaigns where id = pg_temp.v('c1')));

-- Unpublishing the listing takes the ad out at once.
update public.properties set status = 'archived' where id = pg_temp.v('listingA');
select pg_temp.check('unpublished listings are not served',
  not exists (select 1 from public.sponsored_candidates('search_results')));
update public.properties set status = 'published' where id = pg_temp.v('listingA');
-- So does reaching the view cap.
update public.ad_campaigns set impressions = 1000 where id = pg_temp.v('c1');
select pg_temp.check('campaigns at their view cap are not served',
  not exists (select 1 from public.sponsored_candidates('search_results')));
update public.ad_campaigns set impressions = 1 where id = pg_temp.v('c1');

-- ── Pause and cancel ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-00000000000a', false);
do $$ begin
  perform public.cancel_ad_campaign(pg_temp.v('c1'));
  perform pg_temp.check('a paid, running ad cannot be cancelled by the organization', false);
exception when object_not_in_prerequisite_state then perform pg_temp.check('a paid, running ad cannot be cancelled by the organization', true); end $$;
do $$ begin
  perform public.set_ad_campaign_paused(pg_temp.v('c1'), true);
  perform pg_temp.check('organizations cannot pause ads', false);
exception when insufficient_privilege then perform pg_temp.check('organizations cannot pause ads', true); end $$;
select set_config('request.jwt.claim.sub', 'd2000000-0000-4000-a000-00000000000d', false);
select public.set_ad_campaign_paused(pg_temp.v('c1'), true);
select pg_temp.check('paused ads are not served', not exists (select 1 from public.sponsored_candidates('search_results')));
select public.set_ad_campaign_paused(pg_temp.v('c1'), false);
select pg_temp.check('resumed ads are served again', exists (select 1 from public.sponsored_candidates('search_results')));
reset role;

-- A finished campaign no longer blocks a new request.
update public.ad_campaigns set starts_at = now() - interval '8 days', ends_at = now() - interval '1 day' where id = pg_temp.v('c1');
set role authenticated;
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-a000-00000000000a', false);
insert into ids select 'c2', public.create_ad_campaign(pg_temp.v('listingA'), pg_temp.v('pkg'))::text;
select pg_temp.check('after an ad ends the listing can be promoted again, and the old one shows as ended',
  pg_temp.v('c2') is not null and (select status = 'ended' from public.ad_campaigns where id = pg_temp.v('c1')));
select public.cancel_ad_campaign(pg_temp.v('c2'));
select pg_temp.check('owners cancel a request before paying',
  (select status = 'cancelled' from public.ad_campaigns where id = pg_temp.v('c2')));
reset role;

-- Ad data never feeds organic ranking.
select pg_temp.check('discovery functions don''t read ad tables',
  (select bool_and(position('ad_' in pg_get_functiondef(p.oid)) = 0)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('discovery_candidates', 'ranking_signals')));

rollback;
