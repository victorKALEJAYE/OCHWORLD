-- Booking notes (migration 27): only the customer writes their note; the team
-- and the assistant read it with the booking; the listing's organization never
-- sees it. Rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('c7000000-0000-4000-a000-0000000000c7', 'bn.customer@example.com'),
  ('c8000000-0000-4000-a000-0000000000c8', 'bn.other@example.com'),
  ('f8000000-0000-4000-a000-0000000000f8', 'bn.owner@example.com'),
  ('e7000000-0000-4000-a000-0000000000e7', 'bn.assistant@example.com')
on conflict do nothing;
insert into public.organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-a000-000000000001', 'f8000000-0000-4000-a000-0000000000f8', 'owner')
on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon, service_role;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, 'notes-test-flat', 'Notes test flat', 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (select id from public.districts where slug = 'jabi') d
  returning id
)
insert into ids select 'prop', id::text from p;
update public.inspection_assistants set is_active = false;
insert into public.inspection_assistants (id, user_id, name, work_days, starts_at, ends_at) values
  ('a9000000-0000-4000-a000-0000000000a9', 'e7000000-0000-4000-a000-0000000000e7', 'Notes Assistant', '{0,1,2,3,4,5,6}', '08:00', '18:00');
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false;
insert into ids values
  ('start', ((((now() at time zone 'Africa/Lagos')::date + 14) + time '10:00') at time zone 'Africa/Lagos')::text),
  ('type', (select id::text from public.inspection_types where slug = 'standard'));
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
grant execute on function pg_temp.id(text) to anon, authenticated, service_role;

set role authenticated;
select set_config('request.jwt.claim.sub', 'c7000000-0000-4000-a000-0000000000c7', false);
insert into ids select 'b1', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), (select v::timestamptz from ids where k = 'start'), false,
  null, 'Note Customer', '08035551111', gen_random_uuid())::text;
select public.set_inspection_note(pg_temp.id('b1'), '  Please show me the original C of O and the borehole.  ');
select pg_temp.check('the customer adds a note to their held booking',
  (select customer_note from public.inspection_bookings where id = pg_temp.id('b1')) = 'Please show me the original C of O and the borehole.');
select public.set_inspection_note(pg_temp.id('b1'), repeat('x', 900));
select pg_temp.check('a long note is cut to 500 characters',
  (select char_length(customer_note) from public.inspection_bookings where id = pg_temp.id('b1')) = 500);
select public.set_inspection_note(pg_temp.id('b1'), '   ');
select pg_temp.check('an empty note clears it', (select customer_note from public.inspection_bookings where id = pg_temp.id('b1')) is null);
select public.set_inspection_note(pg_temp.id('b1'), 'Check the roof slab, please.');
select public.confirm_inspection_pay_later(pg_temp.id('b1'));

select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-a000-0000000000c8', false);
do $$ begin
  perform public.set_inspection_note(pg_temp.id('b1'), 'hijacked');
  perform pg_temp.check('another customer cannot write the note', false);
exception when insufficient_privilege then perform pg_temp.check('another customer cannot write the note', true); end $$;

select set_config('request.jwt.claim.sub', 'f8000000-0000-4000-a000-0000000000f8', false);
do $$ begin
  perform public.set_inspection_note(pg_temp.id('b1'), 'owner edit');
  perform pg_temp.check('the listing owner cannot write the note', false);
exception when insufficient_privilege then perform pg_temp.check('the listing owner cannot write the note', true); end $$;
create temp table summary as select * from public.organization_inspections('00000000-0000-4000-a000-000000000001');
select pg_temp.check('the listing owner never sees the note',
  not exists (select 1 from summary s where row(s.*)::text like '%roof slab%')
  and not exists (select 1 from public.inspection_bookings where id = pg_temp.id('b1')));

select set_config('request.jwt.claim.sub', 'e7000000-0000-4000-a000-0000000000e7', false);
select pg_temp.check('the assigned assistant reads the note',
  (select customer_note from public.inspection_bookings where id = pg_temp.id('b1')) = 'Check the roof slab, please.');

reset role;
do $$ begin
  update public.inspection_bookings set customer_note = 'direct' where id = pg_temp.id('b1');
exception when others then null; end $$;
set role anon;
do $$ begin
  perform public.set_inspection_note(pg_temp.id('b1'), 'anon');
  perform pg_temp.check('visitors who are not signed in cannot call it', false);
exception when insufficient_privilege then perform pg_temp.check('visitors who are not signed in cannot call it', true); end $$;
reset role;

-- A cancelled booking's note can no longer change.
set role authenticated;
select set_config('request.jwt.claim.sub', 'c7000000-0000-4000-a000-0000000000c7', false);
select public.cancel_inspection(pg_temp.id('b1'), 'Testing');
do $$ begin
  perform public.set_inspection_note(pg_temp.id('b1'), 'after cancel');
  perform pg_temp.check('a cancelled booking''s note is frozen', false);
exception when object_not_in_prerequisite_state then perform pg_temp.check('a cancelled booking''s note is frozen', true); end $$;
reset role;

rollback;
