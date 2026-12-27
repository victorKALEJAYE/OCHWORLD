-- No second booking of the same home, and refund notices (migration 41).
-- Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when coalesce(ok, false) then 'PASS' else 'FAIL' end, name; end $$;
create or replace function pg_temp.fails(name text, stmt text, wanted text) returns void language plpgsql as $$
begin
  execute stmt;
  perform pg_temp.check(name, false);
exception when others then perform pg_temp.check(name || ' (' || sqlerrm || ')', sqlerrm ~ wanted); end $$;

insert into auth.users (id, email) values
  ('c1000000-0000-4000-a000-000000004101', 'guard.customer1@example.com'),
  ('c2000000-0000-4000-a000-000000004102', 'guard.customer2@example.com'),
  ('d1000000-0000-4000-a000-000000004106', 'guard.admin@example.com')
on conflict do nothing;
insert into public.platform_admins (user_id, note) values ('d1000000-0000-4000-a000-000000004106', 'test') on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, s.slug, 'Home ' || s.slug, 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (values ('guard-1'), ('guard-2'), ('guard-3')) s(slug) join public.districts d on d.slug = 'jabi'
  returning id, slug
)
insert into ids select slug, id::text from p;
update public.inspection_assistants set is_active = false;
insert into public.inspection_assistants (name, work_days, starts_at, ends_at) values
  ('Guard Assistant 1', '{0,1,2,3,4,5,6}', '08:00', '18:00'), ('Guard Assistant 2', '{0,1,2,3,4,5,6}', '08:00', '18:00');
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
delete from public.inspection_closures;
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false,
  cancellation_cutoff_hours = 24, extra_homes_pricing = 'one_fee', allow_group_inspections = false;
insert into ids values ('day', ((now() at time zone 'Africa/Lagos')::date + 16)::text),
  ('type', (select id::text from public.inspection_types where slug = 'standard'));
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
create or replace function pg_temp.hold(first text, hhmm text, extra text[] default null) returns uuid language sql volatile as $$
  select public.hold_inspection(pg_temp.id(first), pg_temp.id('type'), ((select v from ids where k = 'day')::date + hhmm::time) at time zone 'Africa/Lagos',
    false, null, 'Guard Customer', '08030004100', gen_random_uuid(), null, null,
    (select array_agg(pg_temp.id(x) order by n) from unnest(extra) with ordinality u(x, n))) $$;
create or replace function pg_temp.me(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
grant execute on all functions in schema pg_temp to authenticated;

set role authenticated;
select pg_temp.me('c1000000-0000-4000-a000-000000004101');
select pg_temp.hold('guard-1', '09:00');
insert into ids select 'b1', pg_temp.hold('guard-1', '09:30', array['guard-2'])::text;
select pg_temp.check('an unfinished hold can be replaced', (select status = 'held' from public.inspection_bookings where id = pg_temp.id('b1')));
select public.confirm_inspection_pay_later(pg_temp.id('b1'));
select pg_temp.fails('the same home cannot be booked again at another time', $$select pg_temp.hold('guard-1', '14:00')$$, 'already_booked');
select pg_temp.fails('nor a home already on the trip', $$select pg_temp.hold('guard-2', '14:00')$$, 'already_booked');
select pg_temp.fails('nor as part of another trip', $$select pg_temp.hold('guard-3', '14:00', array['guard-1'])$$, 'already_booked');
insert into ids select 'b3', pg_temp.hold('guard-3', '14:00')::text;
select pg_temp.check('a different home is fine', pg_temp.id('b3') is not null);
select public.reschedule_inspection(pg_temp.id('b1'), (select starts_at + interval '30 minutes' from public.inspection_bookings where id = pg_temp.id('b1')));
select pg_temp.check('the first booking can still be moved', (select status = 'confirmed' from public.inspection_bookings where id = pg_temp.id('b1')));
select pg_temp.me('c2000000-0000-4000-a000-000000004102');
select pg_temp.check('another customer can book the home at a free time', pg_temp.hold('guard-1', '15:00') is not null);

-- Cancelling a paid booking: the customer and the team both hear.
reset role;
update public.inspection_bookings set payment_status = 'paid' where id = pg_temp.id('b1');
set role authenticated;
select pg_temp.me('c1000000-0000-4000-a000-000000004101');
select public.cancel_inspection(pg_temp.id('b1'), 'Changed my mind');
select pg_temp.check('a paid cancellation becomes a refund to make', (select status = 'cancelled' and payment_status = 'refund_due' from public.inspection_bookings where id = pg_temp.id('b1')));
select pg_temp.check('the customer is told they will be refunded', exists (select 1 from public.notifications where entity_id = pg_temp.id('b1') and kind = 'inspection_cancelled' and body like '%be refunded%'));
select pg_temp.fails('a customer cannot mark a refund', $$select public.mark_inspection_refunded(pg_temp.id('b1'))$$, 'not_allowed');
insert into ids select 'b4', pg_temp.hold('guard-1', '12:00')::text;
select pg_temp.check('after cancelling, the home can be booked again', pg_temp.id('b4') is not null);
select public.confirm_inspection_pay_later(pg_temp.id('b4'));
select pg_temp.me('d1000000-0000-4000-a000-000000004106');
select pg_temp.check('the team is told about the refund, once', (select count(*) = 1 from public.notifications where entity_id = pg_temp.id('b1') and kind = 'inspection_refund' and title = 'Refund to make'));
select public.mark_inspection_refunded(pg_temp.id('b1'));

-- A late cancellation promises nothing.
reset role;
update public.inspection_bookings set payment_status = 'paid', starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours' where id = pg_temp.id('b4');
set role authenticated;
select pg_temp.me('c1000000-0000-4000-a000-000000004101');
select pg_temp.check('the customer hears when the refund is made', exists (select 1 from public.notifications where entity_id = pg_temp.id('b1') and kind = 'inspection_refunded'));
select public.cancel_inspection(pg_temp.id('b4'));
select pg_temp.check('a late cancellation is under review, not promised', exists (select 1 from public.notifications where entity_id = pg_temp.id('b4') and kind = 'inspection_cancelled'
  and body like '%will review your refund%' and body not like '%You''ll be refunded%'));
select pg_temp.me('d1000000-0000-4000-a000-000000004106');
select pg_temp.check('the team is asked to decide', exists (select 1 from public.notifications where entity_id = pg_temp.id('b4') and kind = 'inspection_refund' and title like 'Late cancellation%'));

-- A past inspection doesn't stop a new one.
reset role;
update public.inspection_bookings set status = 'confirmed', starts_at = now() - interval '2 days', ends_at = now() - interval '47 hours' where id = pg_temp.id('b4');
set role authenticated;
select pg_temp.me('c1000000-0000-4000-a000-000000004101');
select pg_temp.check('a past inspection does not stop a new one', pg_temp.hold('guard-1', '12:00') is not null);
reset role;
rollback;
