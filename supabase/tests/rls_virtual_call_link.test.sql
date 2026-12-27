-- Video call link for virtual inspections (migration 35): only the team or
-- the booking's assistant can set it, only on a live virtual booking, only an
-- https link; setting it emails the customer; the customer can read it, other
-- customers and the listing's organization cannot. Rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('c3500000-0000-4000-a000-0000000000c1', 'vc.customer1@example.com'),
  ('c3600000-0000-4000-a000-0000000000c2', 'vc.customer2@example.com'),
  ('d3500000-0000-4000-a000-00000000000d', 'vc.admin@example.com'),
  ('e3500000-0000-4000-a000-0000000000e1', 'vc.assistant@example.com'),
  ('f3500000-0000-4000-a000-0000000000f1', 'vc.owner@example.com')
on conflict do nothing;
insert into public.platform_admins (user_id, note) values ('d3500000-0000-4000-a000-00000000000d', 'test') on conflict do nothing;
insert into public.organization_members (organization_id, user_id, role)
values ('00000000-0000-4000-a000-000000000001', 'f3500000-0000-4000-a000-0000000000f1', 'owner') on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, 'video-call-test-flat', 'Video call test flat', 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (select id from public.districts where slug = 'jabi') d
  returning id
)
insert into ids select 'prop', id::text from p;
update public.inspection_assistants set is_active = false;
insert into public.inspection_assistants (id, name, work_days, starts_at, ends_at, user_id)
values ('a3500000-0000-4000-a000-0000000000a1', 'Video Assistant', '{0,1,2,3,4,5,6}', '08:00', '18:00', 'e3500000-0000-4000-a000-0000000000e1');
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false;
insert into ids values
  ('day', ((now() at time zone 'Africa/Lagos')::date + 14)::text),
  ('physical', (select id::text from public.inspection_types where slug = 'standard')),
  ('virtual', (select id::text from public.inspection_types where slug = 'virtual'));
create or replace function pg_temp.at(hhmm text) returns timestamptz language sql as
$$ select ((select v from ids where k = 'day')::date + hhmm::time) at time zone 'Africa/Lagos' $$;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.at(text), pg_temp.id(text) to anon, authenticated;

-- A virtual booking for customer 1 and a physical one for customer 2 (one booking per home each, migration 41).
set role authenticated;
select set_config('request.jwt.claim.sub', 'c3500000-0000-4000-a000-0000000000c1', false);
insert into ids select 'bv', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('virtual'), pg_temp.at('10:00'), false,
  null, 'Customer One', '08030000001', gen_random_uuid())::text;
select public.confirm_inspection_pay_later(pg_temp.id('bv'));
select set_config('request.jwt.claim.sub', 'c3600000-0000-4000-a000-0000000000c2', false);
insert into ids select 'bp', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('physical'), pg_temp.at('14:00'), false,
  null, 'Customer One', '08030000001', gen_random_uuid())::text;
select public.confirm_inspection_pay_later(pg_temp.id('bp'));
select set_config('request.jwt.claim.sub', 'c3500000-0000-4000-a000-0000000000c1', false);

-- ── The customer can't set a link or write the column ──
do $$ begin
  perform public.set_inspection_video_link(pg_temp.id('bv'), 'https://meet.example.com/abc');
  perform pg_temp.check('a customer cannot set the call link', false);
exception when others then perform pg_temp.check('a customer cannot set the call link', sqlerrm = 'not_allowed'); end $$;
do $$ begin
  update public.inspection_bookings set video_link = 'https://evil.example.com/x' where id = pg_temp.id('bv');
  perform pg_temp.check('a customer cannot write the column directly', false);
exception when others then perform pg_temp.check('a customer cannot write the column directly', sqlstate = '42501'); end $$;
reset role;

-- ── The team: bad links and physical bookings are refused; a good link is saved and emailed ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'd3500000-0000-4000-a000-00000000000d', false);
do $$ begin
  perform public.set_inspection_video_link(pg_temp.id('bv'), 'http://meet.example.com/abc');
  perform pg_temp.check('only https links are accepted', false);
exception when others then perform pg_temp.check('only https links are accepted', sqlerrm = 'bad_link'); end $$;
do $$ begin
  perform public.set_inspection_video_link(pg_temp.id('bp'), 'https://meet.example.com/abc');
  perform pg_temp.check('a physical inspection has no call link', false);
exception when others then perform pg_temp.check('a physical inspection has no call link', sqlerrm = 'not_virtual'); end $$;
select public.set_inspection_video_link(pg_temp.id('bv'), 'https://meet.example.com/abc-defg-hij');
reset role;
select pg_temp.check('the team can set the call link',
  (select video_link = 'https://meet.example.com/abc-defg-hij' from public.inspection_bookings where id = pg_temp.id('bv')));
select pg_temp.check('the customer gets a notice with the link',
  exists (select 1 from public.notifications where user_id = 'c3500000-0000-4000-a000-0000000000c1'
          and kind = 'inspection_video' and body like '%https://meet.example.com/abc-defg-hij%'));
select pg_temp.check('the link is queued for email to the customer',
  exists (select 1 from public.notification_outbox where to_address = 'vc.customer1@example.com'
          and body_text like '%https://meet.example.com/abc-defg-hij%' and sent_at is null));
select pg_temp.check('the history records the link',
  exists (select 1 from public.inspection_booking_events where booking_id = pg_temp.id('bv') and event = 'video_link'));

-- ── The booking's assistant can change it ──
update public.inspection_bookings set assistant_id = 'a3500000-0000-4000-a000-0000000000a1' where id = pg_temp.id('bv');
set role authenticated;
select set_config('request.jwt.claim.sub', 'e3500000-0000-4000-a000-0000000000e1', false);
select public.set_inspection_video_link(pg_temp.id('bv'), 'https://zoom.example.com/j/123');
reset role;
select pg_temp.check('the booking''s assistant can change the link',
  (select video_link = 'https://zoom.example.com/j/123' from public.inspection_bookings where id = pg_temp.id('bv')));

-- ── Who can read it ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c3500000-0000-4000-a000-0000000000c1', false);
select pg_temp.check('the customer can read the link',
  (select video_link = 'https://zoom.example.com/j/123' from public.inspection_bookings where id = pg_temp.id('bv')));
select set_config('request.jwt.claim.sub', 'c3600000-0000-4000-a000-0000000000c2', false);
select pg_temp.check('another customer cannot see the booking or link',
  not exists (select 1 from public.inspection_bookings where id = pg_temp.id('bv')));
select set_config('request.jwt.claim.sub', 'f3500000-0000-4000-a000-0000000000f1', false);
select pg_temp.check('the listing''s organization cannot see the link',
  not exists (select 1 from public.inspection_bookings where id = pg_temp.id('bv')));
do $$ begin
  perform public.set_inspection_video_link(pg_temp.id('bv'), 'https://meet.example.com/zzz');
  perform pg_temp.check('the listing''s organization cannot set the link', false);
exception when others then perform pg_temp.check('the listing''s organization cannot set the link', sqlerrm = 'not_allowed'); end $$;
reset role;

-- ── Clearing it ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'd3500000-0000-4000-a000-00000000000d', false);
select public.set_inspection_video_link(pg_temp.id('bv'), null);
reset role;
select pg_temp.check('the team can remove the link',
  (select video_link is null from public.inspection_bookings where id = pg_temp.id('bv')));

rollback;
