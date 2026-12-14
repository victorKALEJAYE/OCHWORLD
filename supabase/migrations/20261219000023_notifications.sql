-- Migration 23: notifications (architecture proposal §8.3, Phase 8).
--
-- * notifications: in-app notices, one row per person. Each person reads and
--   marks only their own.
-- * notification_outbox: emails waiting to be sent, written in the same
--   transaction as the change that caused them. The website's server sends
--   them with Resend, proving itself with the server token (as for payments);
--   if email is down the business change still stands and the email waits.
-- * Triggers write the notices, so every path (website, webhook, team) is
--   covered. Each notice's words are chosen here per recipient, so a listing's
--   organization never receives a customer's contact details, and emails
--   carry only a short summary and a link (details stay behind sign-in).
--
-- Owner's choices (14 Dec 2026): Resend; emails to customers, assistants
-- (OCHWORLD staff), the OCHWORLD team, and agencies and landlords.
-- Safe to run twice.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (char_length(kind) between 2 and 60),
  title text not null check (char_length(title) between 2 and 140),
  body text check (char_length(body) <= 500),
  -- Path on the site, e.g. /dashboard/inspections/<id>.
  link text check (link ~ '^/[A-Za-z0-9/_?=&%.-]*$'),
  entity text,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid references public.notifications (id) on delete cascade,
  channel text not null default 'email' check (channel in ('email')),
  to_address text not null check (to_address ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  subject text not null check (char_length(subject) between 2 and 160),
  body_text text not null check (char_length(body_text) <= 2000),
  link text,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  failed_at timestamptz,
  last_error text check (char_length(last_error) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists notification_outbox_pending_idx on public.notification_outbox (next_attempt_at)
  where sent_at is null and failed_at is null;

-- ───────────────────────────── Writing notices (internal) ─────────────────────────────

create or replace function public.notify(
  p_user uuid, p_kind text, p_title text, p_body text, p_link text,
  p_entity text default null, p_entity_id uuid default null, p_email boolean default true)
returns void language plpgsql volatile security definer set search_path = public as $$
declare n uuid; addr text;
begin
  if p_user is null then return; end if;
  insert into public.notifications (user_id, kind, title, body, link, entity, entity_id)
  values (p_user, p_kind, left(p_title, 140), left(p_body, 500), p_link, p_entity, p_entity_id)
  returning id into n;
  if p_email then
    select u.email into addr from auth.users u where u.id = p_user;
    if addr ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      insert into public.notification_outbox (notification_id, to_address, subject, body_text, link)
      values (n, addr, left('OCHWORLD: ' || p_title, 160), left(coalesce(p_body, p_title), 2000), p_link);
    end if;
  end if;
end $$;

create or replace function public.notify_platform_team(
  p_kind text, p_title text, p_body text, p_link text, p_entity text default null, p_entity_id uuid default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r record;
begin
  for r in select user_id from public.platform_admins loop
    perform public.notify(r.user_id, p_kind, p_title, p_body, p_link, p_entity, p_entity_id, true);
  end loop;
end $$;

-- Owners and admins of an organization (or every member, for enquiries).
create or replace function public.notify_organization(
  p_org uuid, p_kind text, p_title text, p_body text, p_link text,
  p_entity text default null, p_entity_id uuid default null, p_everyone boolean default false)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r record;
begin
  for r in select user_id from public.organization_members
           where organization_id = p_org and (p_everyone or role in ('owner', 'admin')) loop
    perform public.notify(r.user_id, p_kind, p_title, p_body, p_link, p_entity, p_entity_id, true);
  end loop;
end $$;

create or replace function public.notification_when(p_at timestamptz)
returns text language sql stable set search_path = public as $$
  select to_char(p_at at time zone coalesce((select time_zone from public.inspection_settings where id), 'Africa/Lagos'),
                 'FMDay FMDD Mon, HH24:MI')
$$;

-- ───────────────────────────── Inspections ─────────────────────────────

create or replace function public.notify_inspection_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  title text;
  org uuid;
  assistant_user uuid;
  old_assistant_user uuid;
  link text := '/dashboard/inspections/' || new.id;
  at_text text := public.notification_when(new.starts_at);
begin
  select p.title, p.organization_id into title, org from public.properties p where p.id = new.property_id;
  select user_id into assistant_user from public.inspection_assistants where id = new.assistant_id;

  -- Confirmed (paid, free, pay-later, or a paid booking given a new time).
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    perform public.notify(new.customer_id, 'inspection_confirmed', 'Inspection confirmed',
      'Your inspection of ' || coalesce(title, 'the property') || ' is confirmed for ' || at_text || '.', link, 'inspection', new.id);
    perform public.notify(assistant_user, 'inspection_assigned', 'New inspection: ' || at_text,
      coalesce(title, 'A property') || '. Open OCHWORLD for the customer and pickup details.', '/dashboard/assignments', 'inspection', new.id);
    -- The listing's organization: no customer contact details.
    perform public.notify_organization(org, 'inspection_booked', 'Inspection booked',
      'An OCHWORLD assistant will show ' || coalesce(title, 'your listing') || ' on ' || at_text || '.', '/dashboard', 'inspection', new.id);
    if new.needs_transport then
      perform public.notify_platform_team('transport_to_arrange', 'Transport to arrange',
        'Booking ' || new.reference || ' on ' || at_text || ' needs a driver.', '/dashboard/transport', 'inspection', new.id);
    end if;
    return new;
  end if;

  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    if old.status in ('confirmed', 'expired') or old.payment_status = 'paid' then
      perform public.notify(new.customer_id, 'inspection_cancelled', 'Inspection cancelled',
        'Your inspection of ' || coalesce(title, 'the property') || ' on ' || at_text || ' was cancelled.'
        || case when new.payment_status = 'refund_due' then ' You''ll be refunded.' else '' end, link, 'inspection', new.id);
    end if;
    if old.status = 'confirmed' then
      perform public.notify(assistant_user, 'inspection_cancelled', 'Inspection cancelled: ' || at_text,
        coalesce(title, 'A property') || ' is no longer booked.', '/dashboard/assignments', 'inspection', new.id);
      perform public.notify_organization(org, 'inspection_cancelled', 'Inspection cancelled',
        'The inspection of ' || coalesce(title, 'your listing') || ' on ' || at_text || ' was cancelled.', '/dashboard', 'inspection', new.id);
    end if;
    return new;
  end if;

  if new.status = 'confirmed' and old.status = 'confirmed' and new.starts_at is distinct from old.starts_at then
    perform public.notify(new.customer_id, 'inspection_moved', 'Inspection moved',
      'Your inspection of ' || coalesce(title, 'the property') || ' is now on ' || at_text || '.', link, 'inspection', new.id);
    if new.assistant_id is not distinct from old.assistant_id then
      perform public.notify(assistant_user, 'inspection_moved', 'Inspection moved to ' || at_text,
        coalesce(title, 'A property') || ' (was ' || public.notification_when(old.starts_at) || ').', '/dashboard/assignments', 'inspection', new.id);
    end if;
    perform public.notify_organization(org, 'inspection_moved', 'Inspection moved',
      'The inspection of ' || coalesce(title, 'your listing') || ' is now on ' || at_text || '.', '/dashboard', 'inspection', new.id);
  end if;

  if new.status = 'confirmed' and old.status = 'confirmed' and new.assistant_id is distinct from old.assistant_id then
    select user_id into old_assistant_user from public.inspection_assistants where id = old.assistant_id;
    perform public.notify(assistant_user, 'inspection_assigned', 'New inspection: ' || at_text,
      coalesce(title, 'A property') || '. Open OCHWORLD for the customer and pickup details.', '/dashboard/assignments', 'inspection', new.id);
    perform public.notify(old_assistant_user, 'inspection_unassigned', 'Inspection reassigned',
      coalesce(title, 'A property') || ' on ' || at_text || ' was given to another assistant.', '/dashboard/assignments', 'inspection', new.id);
  end if;

  if new.needs_attention is not null and new.needs_attention is distinct from old.needs_attention then
    perform public.notify_platform_team('inspection_attention', 'Booking needs attention',
      'Booking ' || new.reference || ': ' || replace(new.needs_attention, '_', ' ') || '.', link, 'inspection', new.id);
  end if;
  return new;
end $$;
drop trigger if exists inspection_booking_notify on public.inspection_bookings;
create trigger inspection_booking_notify after update on public.inspection_bookings
  for each row execute function public.notify_inspection_change();

-- ───────────────────────────── Transport ─────────────────────────────

create or replace function public.notify_transport_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  select * into b from public.inspection_bookings where id = new.booking_id;
  if new.status = 'arranged' and (old.status is distinct from 'arranged'
       or new.driver_name is distinct from old.driver_name or new.driver_phone is distinct from old.driver_phone) then
    perform public.notify(b.customer_id, 'transport_arranged', 'Your driver is arranged',
      'For your inspection on ' || public.notification_when(b.starts_at) || '. Open your booking for the driver''s name and phone.',
      '/dashboard/inspections/' || b.id, 'inspection', b.id);
  elsif new.status = 'unavailable' and old.status is distinct from 'unavailable' then
    perform public.notify(b.customer_id, 'transport_unavailable', 'Transport not available',
      'We couldn''t arrange transport for your inspection on ' || public.notification_when(b.starts_at) || '.'
      || case when new.refund_status = 'due' then ' The transport part will be refunded.' else ' You won''t be charged for it.' end,
      '/dashboard/inspections/' || b.id, 'inspection', b.id);
  end if;
  if new.refund_status = 'due' and old.refund_status is distinct from 'due' then
    perform public.notify_platform_team('transport_refund_due', 'Transport refund due',
      'Booking ' || b.reference || ': refund the transport part in Paystack.', '/dashboard/transport', 'inspection', b.id);
  elsif new.refund_status = 'refunded' and old.refund_status = 'due' then
    perform public.notify(b.customer_id, 'transport_refunded', 'Transport refunded',
      'The transport part of booking ' || b.reference || ' was refunded.', '/dashboard/inspections/' || b.id, 'inspection', b.id);
  end if;
  return new;
end $$;
drop trigger if exists transport_request_notify on public.transport_requests;
create trigger transport_request_notify after update on public.transport_requests
  for each row execute function public.notify_transport_change();

-- ───────────────────────────── Ads ─────────────────────────────

create or replace function public.notify_ad_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare title text;
begin
  select p.title into title from public.properties p where p.id = new.property_id;
  if tg_op = 'INSERT' then
    perform public.notify_platform_team('ad_review', 'Ad waiting for review',
      coalesce(title, 'A listing') || ' (' || new.reference || ').', '/dashboard/operations/ads', 'ad_campaign', new.id);
    return new;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'approved' then
      perform public.notify_organization(new.organization_id, 'ad_approved', 'Ad approved: ready to pay',
        coalesce(title, 'Your listing') || ' can go live once paid.', '/dashboard/ads', 'ad_campaign', new.id);
    elsif new.status = 'rejected' then
      perform public.notify_organization(new.organization_id, 'ad_rejected', 'Ad not approved',
        coalesce(title, 'Your listing') || ': ' || coalesce(new.rejection_reason, 'see the Ads page') || '.', '/dashboard/ads', 'ad_campaign', new.id);
    elsif new.status = 'active' and old.status = 'approved' then
      perform public.notify_organization(new.organization_id, 'ad_live', 'Ad is live',
        coalesce(title, 'Your listing') || ' now shows in Sponsored spots.', '/dashboard/ads', 'ad_campaign', new.id);
    elsif new.status = 'paused' then
      perform public.notify_organization(new.organization_id, 'ad_paused', 'Ad paused by OCHWORLD',
        coalesce(title, 'Your listing') || '. Contact OCHWORLD if you have questions.', '/dashboard/ads', 'ad_campaign', new.id);
    end if;
  end if;
  if new.needs_attention is not null and new.needs_attention is distinct from old.needs_attention then
    perform public.notify_platform_team('ad_attention', 'Ad payment needs checking',
      new.reference || ': ' || replace(new.needs_attention, '_', ' ') || '.', '/dashboard/operations/ads', 'ad_campaign', new.id);
  end if;
  return new;
end $$;
drop trigger if exists ad_campaign_notify on public.ad_campaigns;
create trigger ad_campaign_notify after insert or update on public.ad_campaigns
  for each row execute function public.notify_ad_change();

-- ───────────────────────────── Verification ─────────────────────────────

create or replace function public.notify_verification_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.verification_status = 'submitted' then
    perform public.notify_platform_team('verification_submitted', 'Verification to review',
      new.name || ' sent documents for review.', '/dashboard/operations/verifications', 'organization', new.id);
  elsif new.verification_status = 'approved' then
    perform public.notify_organization(new.id, 'verification_approved', 'Account verified',
      new.name || ' is verified. Your listings can now be published.', '/dashboard/setup', 'organization', new.id);
  elsif new.verification_status = 'rejected' then
    perform public.notify_organization(new.id, 'verification_rejected', 'Verification not approved',
      'Open Setup to see why and send the documents again.', '/dashboard/setup', 'organization', new.id);
  end if;
  return new;
end $$;
drop trigger if exists organization_verification_notify on public.organizations;
create trigger organization_verification_notify after update of verification_status on public.organizations
  for each row when (new.verification_status is distinct from old.verification_status)
  execute function public.notify_verification_change();

-- ───────────────────────────── Enquiries ─────────────────────────────

-- Every member of the listing's organization (they all answer enquiries).
-- The email says only that there is one: the message stays behind sign-in.
create or replace function public.notify_new_enquiry()
returns trigger language plpgsql security definer set search_path = public as $$
declare title text;
begin
  select p.title into title from public.properties p where p.id = new.property_id;
  perform public.notify_organization(new.organization_id, 'enquiry', 'New enquiry',
    'About ' || coalesce(title, 'one of your listings') || '. Open OCHWORLD to read and reply.', '/dashboard/enquiries',
    'enquiry', new.id, true);
  return new;
end $$;
drop trigger if exists enquiry_notify on public.enquiries;
create trigger enquiry_notify after insert on public.enquiries
  for each row execute function public.notify_new_enquiry();

-- ───────────────────────────── Reading and delivery ─────────────────────────────

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'sign_in_required' using errcode = '28000'; end if;
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end $$;

-- The website's server takes up to p_limit due emails. Each is leased for 10
-- minutes so two senders never send the same one.
create or replace function public.claim_notification_emails(p_token text, p_limit int default 20)
returns table (id uuid, to_address text, subject text, body_text text, link text)
language plpgsql volatile security definer set search_path = public, private as $$
begin
  if p_token is null or not exists (
    select 1 from private.payment_server_token t where t.token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
  with due as (
    select o.id from public.notification_outbox o
    where o.sent_at is null and o.failed_at is null and o.next_attempt_at <= now()
    order by o.next_attempt_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  )
  update public.notification_outbox o
  set attempts = o.attempts + 1, next_attempt_at = now() + interval '10 minutes'
  from due where o.id = due.id
  returning o.id, o.to_address, o.subject, o.body_text, o.link;
end $$;

-- Result of one send. Failures retry after 1, 5, 30 minutes, 2 and 12 hours; then give up.
create or replace function public.finish_notification_email(p_token text, p_id uuid, p_ok boolean, p_error text default null)
returns void language plpgsql volatile security definer set search_path = public, private as $$
declare o public.notification_outbox;
begin
  if p_token is null or not exists (
    select 1 from private.payment_server_token t where t.token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into o from public.notification_outbox where id = p_id for update;
  if not found or o.sent_at is not null then return; end if;
  if p_ok then
    update public.notification_outbox set sent_at = now(), last_error = null where id = p_id;
  elsif o.attempts >= 6 then
    update public.notification_outbox set failed_at = now(), last_error = left(p_error, 500) where id = p_id;
  else
    update public.notification_outbox
    set last_error = left(p_error, 500),
        next_attempt_at = now() + (array[interval '1 minute', interval '5 minutes', interval '30 minutes',
                                         interval '2 hours', interval '12 hours'])[least(o.attempts, 5)]
    where id = p_id;
  end if;
end $$;

-- Counts for the team: waiting, sent today, given up.
create or replace function public.notification_outbox_summary()
returns table (waiting int, sent_today int, failed int)
language sql stable security definer set search_path = public as $$
  select count(*) filter (where sent_at is null and failed_at is null)::int,
         count(*) filter (where sent_at >= date_trunc('day', now()))::int,
         count(*) filter (where failed_at is not null)::int
  from public.notification_outbox
  where public.is_platform_admin()
$$;

-- ───────────────────────────── Security ─────────────────────────────

alter table public.notifications enable row level security;
alter table public.notification_outbox enable row level security;

drop policy if exists "Read own notifications" on public.notifications;
create policy "Read own notifications" on public.notifications
  for select using (user_id = (select auth.uid()));
drop policy if exists "Admins read the outbox" on public.notification_outbox;
create policy "Admins read the outbox" on public.notification_outbox
  for select using (public.is_platform_admin());

revoke all on public.notifications, public.notification_outbox from anon, authenticated;
grant select on public.notifications to authenticated;
grant select on public.notification_outbox to authenticated;
grant all on public.notifications, public.notification_outbox to service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'public.notify(uuid, text, text, text, text, text, uuid, boolean)',
    'public.notify_platform_team(text, text, text, text, text, uuid)',
    'public.notify_organization(uuid, text, text, text, text, text, uuid, boolean)',
    'public.notification_when(timestamptz)',
    'public.notify_inspection_change()',
    'public.notify_transport_change()',
    'public.notify_ad_change()',
    'public.notify_verification_change()',
    'public.notify_new_enquiry()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
revoke all on function public.notification_outbox_summary() from public, anon;
grant execute on function public.notification_outbox_summary() to authenticated;
-- The server calls these as an anonymous request; the token check inside protects them.
revoke all on function public.claim_notification_emails(text, int) from public;
grant execute on function public.claim_notification_emails(text, int) to anon, authenticated;
revoke all on function public.finish_notification_email(text, uuid, boolean, text) from public;
grant execute on function public.finish_notification_email(text, uuid, boolean, text) to anon, authenticated;
