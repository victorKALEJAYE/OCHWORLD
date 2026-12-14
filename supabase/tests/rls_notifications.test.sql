-- Notifications (migration 23): who gets which notice, what each one may
-- contain, reading and marking, and the email outbox with the server token.
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('c1000000-0000-4000-a000-0000000000c1', 'nt.customer@example.com'),
  ('d0000000-0000-4000-a000-00000000000d', 'nt.admin@example.com'),
  ('e1000000-0000-4000-a000-0000000000e1', 'nt.assistant@example.com'),
  ('f1000000-0000-4000-a000-0000000000f1', 'nt.owner@example.com'),
  ('f2000000-0000-4000-a000-0000000000f2', 'nt.agent@example.com')
on conflict do nothing;
-- Only this test's admin, so counts are predictable.
delete from public.platform_admins;
insert into public.platform_admins (user_id, note) values ('d0000000-0000-4000-a000-00000000000d', 'test');
insert into public.organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-a000-000000000001', 'f1000000-0000-4000-a000-0000000000f1', 'owner'),
  ('00000000-0000-4000-a000-000000000001', 'f2000000-0000-4000-a000-0000000000f2', 'agent')
on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon, service_role;
with p as (
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  select '00000000-0000-4000-a000-000000000001', d.id, 'notify-test-flat', 'Notify test flat', 'rent', 'residential', 'apartment', 3000000, 'year', 'published'
  from (select id from public.districts where slug = 'jabi') d
  returning id
)
insert into ids select 'prop', id::text from p;
update public.inspection_assistants set is_active = false;
insert into public.inspection_assistants (id, user_id, name, work_days, starts_at, ends_at) values
  ('a5000000-0000-4000-a000-0000000000a5', 'e1000000-0000-4000-a000-0000000000e1', 'Notify Assistant', '{0,1,2,3,4,5,6}', '08:00', '18:00');
update public.inspection_operating_hours set opens_at = '09:00', closes_at = '17:00';
update public.inspection_settings set slot_step_minutes = 30, min_notice_hours = 12, max_advance_days = 30, online_payment_required = false;
insert into ids values
  ('day', ((now() at time zone 'Africa/Lagos')::date + 14)::text),
  ('type', (select id::text from public.inspection_types where slug = 'standard'));
select public.set_payment_server_token_hash(encode(sha256(convert_to('tok', 'UTF8')), 'hex'));
create or replace function pg_temp.at(hhmm text) returns timestamptz language sql as
$$ select ((select v from ids where k = 'day')::date + hhmm::time) at time zone 'Africa/Lagos' $$;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
create or replace function pg_temp.notes(who uuid, what text) returns bigint language sql security definer as
$$ select count(*) from public.notifications where user_id = who and kind = what $$;
grant execute on function pg_temp.at(text), pg_temp.id(text), pg_temp.notes(uuid, text) to anon, authenticated, service_role;

-- ── A customer books with transport and confirms (pay later) ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000c1', false);
insert into ids select 'b1', public.hold_inspection(pg_temp.id('prop'), pg_temp.id('type'), pg_temp.at('10:00'), true,
  'Jabi Lake Mall', 'Ngozi Customer', '08031234567', gen_random_uuid())::text;
select pg_temp.check('a hold alone notifies nobody', (select count(*) from public.notifications) = 0);
select public.confirm_inspection_pay_later(pg_temp.id('b1'));
select pg_temp.check('the customer is told the inspection is confirmed',
  exists (select 1 from public.notifications where kind = 'inspection_confirmed' and link = '/dashboard/inspections/' || pg_temp.id('b1')));
select pg_temp.check('the customer sees only their own notices',
  (select count(*) from public.notifications where user_id <> 'c1000000-0000-4000-a000-0000000000c1') = 0);
do $$ begin
  insert into public.notifications (user_id, kind, title) values ('c1000000-0000-4000-a000-0000000000c1', 'fake', 'Fake notice');
  perform pg_temp.check('people cannot write notices', false);
exception when insufficient_privilege then perform pg_temp.check('people cannot write notices', true); end $$;
do $$ begin
  perform public.notify('f1000000-0000-4000-a000-0000000000f1', 'fake', 'Fake notice', 'x', '/');
  perform pg_temp.check('people cannot call notify()', false);
exception when insufficient_privilege then perform pg_temp.check('people cannot call notify()', true); end $$;
do $$ begin
  perform count(*) from public.notification_outbox where to_address <> 'nt.customer@example.com';
  perform pg_temp.check('customers see no outbox rows', (select count(*) from public.notification_outbox) = 0);
exception when insufficient_privilege then perform pg_temp.check('customers see no outbox rows', true); end $$;
reset role;

select pg_temp.check('the assistant is told about the new inspection',
  pg_temp.notes('e1000000-0000-4000-a000-0000000000e1', 'inspection_assigned') = 1);
select pg_temp.check('the listing''s owner is told, without the customer''s details',
  pg_temp.notes('f1000000-0000-4000-a000-0000000000f1', 'inspection_booked') = 1
  and not exists (select 1 from public.notifications where user_id = 'f1000000-0000-4000-a000-0000000000f1'
                  and (body like '%08031234567%' or body like '%Ngozi%' or body like '%Jabi Lake Mall%')));
select pg_temp.check('agents are not told about bookings (owners and admins are)',
  pg_temp.notes('f2000000-0000-4000-a000-0000000000f2', 'inspection_booked') = 0);
select pg_temp.check('the team is told a trip needs arranging',
  pg_temp.notes('d0000000-0000-4000-a000-00000000000d', 'transport_to_arrange') = 1);
select pg_temp.check('each notice has one email in the outbox',
  (select count(*) from public.notification_outbox) = (select count(*) from public.notifications)
  and exists (select 1 from public.notification_outbox where to_address = 'nt.customer@example.com' and subject like 'OCHWORLD: %'));

-- ── The trip is arranged; the booking moves ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'e1000000-0000-4000-a000-0000000000e1', false);
select public.arrange_transport((select id from public.transport_requests where booking_id = pg_temp.id('b1')), 'Musa Driver', '08031112222');
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
select public.reschedule_inspection(pg_temp.id('b1'), pg_temp.at('11:00'));
reset role;
select pg_temp.check('the customer is told the driver is arranged (no phone in the notice)',
  pg_temp.notes('c1000000-0000-4000-a000-0000000000c1', 'transport_arranged') = 1
  and not exists (select 1 from public.notifications where body like '%08031112222%'));
select pg_temp.check('a new time notifies customer, assistant and owner',
  pg_temp.notes('c1000000-0000-4000-a000-0000000000c1', 'inspection_moved') = 1
  and pg_temp.notes('e1000000-0000-4000-a000-0000000000e1', 'inspection_moved') = 1
  and pg_temp.notes('f1000000-0000-4000-a000-0000000000f1', 'inspection_moved') = 1);

-- ── Cancelled ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-a000-0000000000c1', false);
select public.cancel_inspection(pg_temp.id('b1'), 'Found another place');
reset role;
select pg_temp.check('cancelling notifies customer, assistant and owner',
  pg_temp.notes('c1000000-0000-4000-a000-0000000000c1', 'inspection_cancelled') = 1
  and pg_temp.notes('e1000000-0000-4000-a000-0000000000e1', 'inspection_cancelled') = 1
  and pg_temp.notes('f1000000-0000-4000-a000-0000000000f1', 'inspection_cancelled') = 1);

-- ── Enquiries reach every member; the message stays private ──
set role anon;
select set_config('request.jwt.claim.sub', '', false);
insert into public.enquiries (property_id, name, email, message)
values (pg_temp.id('prop'), 'Guest Person', 'guest@example.com', 'Is this flat still available please?');
reset role;
select pg_temp.check('a new enquiry notifies owner and agent',
  pg_temp.notes('f1000000-0000-4000-a000-0000000000f1', 'enquiry') = 1 and pg_temp.notes('f2000000-0000-4000-a000-0000000000f2', 'enquiry') = 1);
select pg_temp.check('the enquiry notice and email hold no message or sender',
  not exists (select 1 from public.notifications where kind = 'enquiry' and (body like '%available%' or body like '%guest@%'))
  and not exists (select 1 from public.notification_outbox where body_text like '%guest@%' or body_text like '%available please%'));

-- ── Ads and verification ──
with pk as (
  insert into public.ad_packages (placement, name, days, price_naira, is_active)
  values ('search_results', 'Notify package', 7, 20000, true) returning id
), c as (
  insert into public.ad_campaigns (organization_id, property_id, package_id, placement, days, price_naira)
  select '00000000-0000-4000-a000-000000000001', pg_temp.id('prop'), pk.id, 'search_results', 7, 20000 from pk returning id
)
insert into ids select 'ad', id::text from c;
select pg_temp.check('a new ad request notifies the team', pg_temp.notes('d0000000-0000-4000-a000-00000000000d', 'ad_review') = 1);
update public.ad_campaigns set status = 'rejected', rejection_reason = 'Photos are blurry' where id = pg_temp.id('ad');
select pg_temp.check('a rejected ad tells the owner why',
  exists (select 1 from public.notifications where user_id = 'f1000000-0000-4000-a000-0000000000f1' and kind = 'ad_rejected' and body like '%Photos are blurry%'));
update public.organizations set verification_status = 'submitted' where id = '00000000-0000-4000-a000-000000000001';
select pg_temp.check('a verification request notifies the team',
  pg_temp.notes('d0000000-0000-4000-a000-00000000000d', 'verification_submitted') = 1);

-- ── Reading and marking ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'f1000000-0000-4000-a000-0000000000f1', false);
do $$ begin
  update public.notifications set read_at = now();
  perform pg_temp.check('notices are marked read only through the function', false);
exception when insufficient_privilege then perform pg_temp.check('notices are marked read only through the function', true); end $$;
select pg_temp.check('mark one read', public.mark_notifications_read(array[(select id from public.notifications where kind = 'enquiry' limit 1)]) = 1);
select pg_temp.check('mark all read', public.mark_notifications_read() >= 3);
select pg_temp.check('nothing left unread', not exists (select 1 from public.notifications where read_at is null));
select set_config('request.jwt.claim.sub', 'f2000000-0000-4000-a000-0000000000f2', false);
select pg_temp.check('marking read never touches other people''s notices',
  public.mark_notifications_read() = 1 and pg_temp.notes('f1000000-0000-4000-a000-0000000000f1', 'enquiry') = 1);
select pg_temp.check('people get no outbox summary', (select waiting from public.notification_outbox_summary()) = 0);
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
select pg_temp.check('the team sees the outbox summary', (select waiting from public.notification_outbox_summary()) > 0);
reset role;

-- ── Email delivery with the server token ──
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform * from public.claim_notification_emails('wrong', 5);
  perform pg_temp.check('a wrong token cannot read the outbox', false);
exception when insufficient_privilege then perform pg_temp.check('a wrong token cannot read the outbox', true); end $$;
create temp table claimed as select * from public.claim_notification_emails('tok', 3);
select pg_temp.check('the server takes a batch of due emails', (select count(*) from claimed) = 3);
select pg_temp.check('a taken email is not handed out twice',
  not exists (select 1 from public.claim_notification_emails('tok', 100) c where c.id in (select id from claimed)));
select public.finish_notification_email('tok', (select id from claimed order by id limit 1), true);
select public.finish_notification_email('tok', (select id from claimed order by id offset 1 limit 1), false, 'Resend 500');
reset role;
select pg_temp.check('a sent email is marked sent',
  (select sent_at is not null from public.notification_outbox where id = (select id from claimed order by id limit 1)));
select pg_temp.check('a failed email waits a minute and keeps the error',
  (select sent_at is null and failed_at is null and last_error = 'Resend 500' and next_attempt_at > now()
   from public.notification_outbox where id = (select id from claimed order by id offset 1 limit 1)));
update public.notification_outbox set attempts = 6 where id = (select id from claimed order by id offset 2 limit 1);
set role anon;
select public.finish_notification_email('tok', (select id from claimed order by id offset 2 limit 1), false, 'bounced');
reset role;
select pg_temp.check('after six attempts an email is given up',
  (select failed_at is not null from public.notification_outbox where id = (select id from claimed order by id offset 2 limit 1)));

rollback;
