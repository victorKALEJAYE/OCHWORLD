-- Landlord safeguards (migration 37): listings with inspections to come or
-- payments can't be deleted; limited agents can't bulk-change other listings;
-- hiding a listing with confirmed inspections flags them for the team.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('e1000000-0000-4000-a000-0000000000e1', 'll.owner@example.com'),
  ('e2000000-0000-4000-a000-0000000000e2', 'll.agent@example.com'),
  ('e3000000-0000-4000-a000-0000000000e3', 'll.customer@example.com')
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
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, s.slug, 'Safeguard flat', 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (select id from public.districts where slug = 'jabi') d, (values ('ll-booked'), ('ll-free'), ('ll-past'), ('ll-ad')) s(slug)
  returning id, slug)
insert into ids select slug, id from p;

create or replace function pg_temp.book(p uuid, st public.inspection_status, pay public.inspection_payment_status, at timestamptz)
returns uuid language sql as $$
  insert into public.inspection_bookings (property_id, customer_id, inspection_type_id, starts_at, ends_at, status, hold_expires_at,
    contact_name, contact_phone, inspection_price, payment_status, idempotency_key)
  values (p, 'e3000000-0000-4000-a000-0000000000e3', (select id from public.inspection_types order by slug limit 1), at, at + interval '1 hour',
    st, case when st = 'held' then now() + interval '10 minutes' end, 'Customer', '08030000001', 5000, pay, gen_random_uuid())
  returning id $$;
insert into ids select 'b1', pg_temp.book(pg_temp.id('ll-booked'), 'confirmed', 'unpaid', now() + interval '5 days');
insert into ids select 'b2', pg_temp.book(pg_temp.id('ll-past'), 'completed', 'paid', now() - interval '20 days');
insert into ids select 'b3', pg_temp.book(pg_temp.id('ll-free'), 'expired', 'unpaid', now() - interval '2 days');
insert into ids select 'b4', pg_temp.book(pg_temp.id('ll-booked'), 'held', 'unpaid', now() + interval '6 days');

create or replace function pg_temp.try_delete(p uuid) returns text language plpgsql as $$
declare n int;
begin
  delete from public.properties where id = p;
  get diagnostics n = row_count;
  return n::text;
exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.id(text), pg_temp.try_delete(uuid) to authenticated;

-- ── Bulk status ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'e2000000-0000-4000-a000-0000000000e2', false);
do $$ begin
  perform public.bulk_set_listing_status(array[pg_temp.id('ll-free')], 'archived');
  perform pg_temp.check('a limited agent cannot bulk-change a listing they do not work on', false);
exception when insufficient_privilege then
  perform pg_temp.check('a limited agent cannot bulk-change a listing they do not work on', true); end $$;
select set_config('request.jwt.claim.sub', 'e1000000-0000-4000-a000-0000000000e1', false);
insert into public.property_agents (property_id, user_id) values (pg_temp.id('ll-free'), 'e2000000-0000-4000-a000-0000000000e2');
select set_config('request.jwt.claim.sub', 'e2000000-0000-4000-a000-0000000000e2', false);
select pg_temp.check('...but can change one assigned to them',
  public.bulk_set_listing_status(array[pg_temp.id('ll-free')], 'archived') = 1);

-- ── Deleting ──
select set_config('request.jwt.claim.sub', 'e1000000-0000-4000-a000-0000000000e1', false);
select pg_temp.check('a listing with an inspection to come cannot be deleted', pg_temp.try_delete(pg_temp.id('ll-booked')) = 'listing_has_inspections');
select pg_temp.check('a listing with a paid inspection in the past cannot be deleted', pg_temp.try_delete(pg_temp.id('ll-past')) = 'listing_has_inspections');
select pg_temp.check('a listing with only a run-out, unpaid hold can be deleted', pg_temp.try_delete(pg_temp.id('ll-free')) = '1');
reset role;
select pg_temp.check('the paid booking is still on record', exists (select 1 from public.inspection_bookings where id = pg_temp.id('b2')));
insert into public.ad_campaigns (organization_id, property_id, package_id, placement, days, price_naira, status, paid_at)
select '00000000-0000-4000-a000-000000000001', pg_temp.id('ll-ad'), k.id, k.placement, 7, 1000, 'ended', now()
from (select id, placement from public.ad_packages limit 1) k;
do $$ begin
  if exists (select 1 from public.ad_campaigns where property_id = pg_temp.id('ll-ad')) then
    perform pg_temp.check('a listing with a paid ad cannot be deleted', pg_temp.try_delete(pg_temp.id('ll-ad')) = 'listing_has_paid_ads');
  end if;
end $$;

-- ── Hiding a listing with a confirmed inspection ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'e1000000-0000-4000-a000-0000000000e1', false);
update public.properties set status = 'archived' where id = pg_temp.id('ll-booked');
reset role;
select pg_temp.check('hiding a listing flags its confirmed inspection for the team',
  (select needs_attention = 'listing_withdrawn' and status = 'confirmed' from public.inspection_bookings where id = pg_temp.id('b1')));
select pg_temp.check('...and writes it in the history', exists (select 1 from public.inspection_booking_events
  where booking_id = pg_temp.id('b1') and event = 'attention' and details->>'to' = 'listing_withdrawn'));
update public.inspection_bookings set status = 'confirmed', hold_expires_at = null where id = pg_temp.id('b4');
select pg_temp.check('a hold confirmed after the listing was hidden is flagged too',
  (select needs_attention = 'listing_withdrawn' from public.inspection_bookings where id = pg_temp.id('b4')));
-- 5 photos: the least a listing needs to be published (migration 38).
insert into public.property_images (property_id, url, position)
select pg_temp.id('ll-booked'), 'https://example.com/' || gen_random_uuid() || '.jpg', g from generate_series(1, 5) g;
update public.properties set status = 'published' where id = pg_temp.id('ll-booked');
select pg_temp.check('publishing it again clears the flag',
  (select bool_and(needs_attention is null) from public.inspection_bookings where property_id = pg_temp.id('ll-booked')));

rollback;
