-- Migration 22: transport for inspections (architecture proposal §8.2, Phase 7).
--
-- Owner's choices (14 Dec 2026):
--   * vehicle types, each with one flat price set by the OCHWORLD team (Car to start);
--   * the customer pays with the booking, as before;
--   * transport never blocks a time: the OCHWORLD team or the booking's assistant
--     arranges a car and driver afterwards and records who is driving;
--   * drivers are not accounts; if no car can be found the transport part is
--     dropped (unpaid) or marked for refund (paid).
--
-- A booking with transport has one row in transport_requests. Only the
-- customer, the booking's assistant and the OCHWORLD team can read it: the
-- listing's organization never sees pickup or driver details.
-- Safe to run twice.

-- ───────────────────────────── Types and tables ─────────────────────────────

do $$ begin
  create type public.transport_status as enum ('requested', 'arranged', 'en_route', 'completed', 'cancelled', 'unavailable');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.transport_refund_status as enum ('none', 'due', 'refunded');
exception when duplicate_object then null; end $$;

create table if not exists public.transport_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 40),
  description text check (char_length(description) <= 200),
  seats int not null check (seats between 1 and 60),
  price_naira int not null check (price_naira between 0 and 10000000),
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Start with one type, priced at the old flat transport price.
insert into public.transport_categories (name, description, seats, price_naira, sort_order)
select 'Car', 'Saloon car, up to 4 passengers', 4, coalesce((select transport_price from public.inspection_settings where id), 5000), 1
where not exists (select 1 from public.transport_categories);

create table if not exists public.transport_requests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.inspection_bookings (id) on delete cascade,
  category_id uuid references public.transport_categories (id) on delete set null,
  -- Snapshots, so later price or name changes don't rewrite a booking.
  category_name text not null check (char_length(category_name) between 1 and 40),
  passengers int not null default 1 check (passengers between 1 and 60),
  pickup_details text not null check (char_length(pickup_details) between 1 and 300),
  price_naira int not null check (price_naira >= 0),
  status public.transport_status not null default 'requested',
  -- Filled in by whoever arranges the trip; shown to the customer.
  driver_name text check (char_length(driver_name) between 2 and 100),
  driver_phone text check (char_length(driver_phone) between 7 and 20),
  vehicle_details text check (char_length(vehicle_details) <= 120),
  note text check (char_length(note) <= 300),
  arranged_by uuid references auth.users (id) on delete set null,
  arranged_at timestamptz,
  refund_status public.transport_refund_status not null default 'none',
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status not in ('arranged', 'en_route', 'completed') or (driver_name is not null and driver_phone is not null))
);
create index if not exists transport_requests_status_idx on public.transport_requests (status);

-- Bookings made before this migration get a request with what they had.
insert into public.transport_requests (booking_id, category_id, category_name, passengers, pickup_details, price_naira, status)
select b.id, c.id, coalesce(c.name, 'Car'), 1, coalesce(b.pickup_details, 'Not given'), b.transport_price,
  (case when b.status = 'cancelled' then 'cancelled' else 'requested' end)::public.transport_status
from public.inspection_bookings b
left join lateral (select id, name from public.transport_categories order by sort_order, price_naira limit 1) c on true
where b.needs_transport
on conflict (booking_id) do nothing;

-- ───────────────────────────── Helpers ─────────────────────────────

-- The OCHWORLD team, or the assistant assigned to the booking.
create or replace function public.can_handle_transport(p_booking uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from public.inspection_bookings b
    join public.inspection_assistants a on a.id = b.assistant_id
    where b.id = p_booking and a.user_id = (select auth.uid()))
$$;

create or replace function public.transport_touch()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists transport_categories_touch on public.transport_categories;
create trigger transport_categories_touch before update on public.transport_categories
  for each row execute function public.transport_touch();
drop trigger if exists transport_requests_touch on public.transport_requests;
create trigger transport_requests_touch before update on public.transport_requests
  for each row execute function public.transport_touch();

-- Keeps the request in step with its booking: a cancelled booking cancels the
-- trip; a new time sends an arranged trip back to "requested" for re-checking.
create or replace function public.sync_transport_with_booking()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.transport_requests set status = 'cancelled'
    where booking_id = new.id and status in ('requested', 'arranged', 'en_route');
  elsif new.starts_at is distinct from old.starts_at then
    update public.transport_requests set status = 'requested'
    where booking_id = new.id and status in ('arranged', 'en_route');
    if found then
      insert into public.inspection_booking_events (booking_id, actor_id, event, details)
      values (new.id, auth.uid(), 'transport', jsonb_build_object('to', 'requested', 'why', 'rescheduled'));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists inspection_booking_transport_sync on public.inspection_bookings;
create trigger inspection_booking_transport_sync after update of status, starts_at on public.inspection_bookings
  for each row execute function public.sync_transport_with_booking();

-- ───────────────────────────── Booking engine changes ─────────────────────────────

-- Same as migration 13, except a free company vehicle is no longer required:
-- one is reserved if free, otherwise the trip is arranged by hand.
create or replace function public.inspection_reserve(
  p_booking uuid, p_start timestamptz, p_assistant uuid, p_vehicle uuid, p_expires timestamptz, p_strict boolean default false)
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare
  b public.inspection_bookings;
  t public.inspection_types;
  s public.inspection_settings;
  d smallint;
  e timestamptz;
  a uuid;
  v uuid;
begin
  select * into b from public.inspection_bookings where id = p_booking;
  select * into t from public.inspection_types where id = b.inspection_type_id;
  select * into s from public.inspection_settings where id;
  select district_id into d from public.properties where id = b.property_id;
  e := p_start + make_interval(mins => t.duration_minutes);

  if not public.inspection_property_is_free(b.property_id, p_start, e) then return false; end if;

  if p_assistant is not null and public.inspection_assistant_is_free(p_assistant, p_start, e, t.prep_minutes, d) then
    a := p_assistant;
  elsif p_strict and p_assistant is not null then
    return false;
  else
    a := public.inspection_pick_assistant(p_start, e, t.prep_minutes, d);
  end if;
  if a is null then return false; end if;

  if b.needs_transport then
    if p_vehicle is not null and public.inspection_vehicle_is_free(p_vehicle,
         p_start - make_interval(mins => s.transport_lead_minutes), e + make_interval(mins => s.transport_return_minutes)) then
      v := p_vehicle;
    elsif p_strict and p_vehicle is not null then
      return false;
    else
      v := public.inspection_pick_vehicle(p_start - make_interval(mins => s.transport_lead_minutes),
                                          e + make_interval(mins => s.transport_return_minutes));
    end if;
    -- No free company vehicle is fine (migration 22): the trip is arranged by hand.
  end if;

  if not coalesce(
      (select allow_group_inspections from public.inspection_property_rules where property_id = b.property_id),
      s.allow_group_inspections) then
    insert into public.inspection_reservations (booking_id, resource, resource_id, district_id, period, expires_at)
    values (b.id, 'property', b.property_id, d, tstzrange(p_start, e), p_expires);
  end if;
  insert into public.inspection_reservations (booking_id, resource, resource_id, district_id, period, expires_at)
  values (b.id, 'assistant', a, d, tstzrange(p_start - make_interval(mins => t.prep_minutes), e), p_expires);
  if v is not null then
    insert into public.inspection_reservations (booking_id, resource, resource_id, district_id, period, expires_at)
    values (b.id, 'vehicle', v, d,
      tstzrange(p_start - make_interval(mins => s.transport_lead_minutes), e + make_interval(mins => s.transport_return_minutes)),
      p_expires);
  end if;

  update public.inspection_bookings
  set starts_at = p_start, ends_at = e, assistant_id = a, vehicle_id = v
  where id = b.id;
  return true;
end $$;

-- Free start times. Transport is offered whenever a vehicle type is on offer.
create or replace function public.inspection_available_slots(p_property uuid, p_type uuid, p_day date)
returns table (starts_at timestamptz, ends_at timestamptz, transport_available boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  s public.inspection_settings;
  t public.inspection_types;
  oh public.inspection_operating_hours;
  d smallint;
  cur timestamptz;
  fin timestamptz;
  e timestamptz;
  offered boolean := exists (select 1 from public.transport_categories where is_active);
begin
  select * into s from public.inspection_settings where id;
  select * into t from public.inspection_types where id = p_type and is_active;
  if not found then return; end if;
  select district_id into d from public.properties where id = p_property and status = 'published';
  if not found then return; end if;
  select * into oh from public.inspection_operating_hours where weekday = extract(dow from p_day)::smallint;
  if oh.opens_at is null then return; end if;
  cur := (p_day + oh.opens_at) at time zone s.time_zone;
  fin := (p_day + oh.closes_at) at time zone s.time_zone;
  while cur + make_interval(mins => t.duration_minutes) <= fin loop
    e := cur + make_interval(mins => t.duration_minutes);
    if public.inspection_slot_problem(cur, e) is null
       and public.inspection_property_is_free(p_property, cur, e)
       and public.inspection_pick_assistant(cur, e, t.prep_minutes, d) is not null then
      starts_at := cur;
      ends_at := e;
      transport_available := offered;
      return next;
    end if;
    cur := cur + make_interval(mins => s.slot_step_minutes);
  end loop;
end $$;

-- Hold a time. New in migration 22: the vehicle type and number of passengers.
-- Without a type, the cheapest active type with enough seats is used.
-- Errors (message): sign_in_required, unknown_inspection_type, property_unavailable,
-- invalid_details, slot_unavailable (detail = reason), transport_unavailable (no type fits).
drop function if exists public.hold_inspection(uuid, uuid, timestamptz, boolean, text, text, text, uuid);
create or replace function public.hold_inspection(
  p_property uuid, p_type uuid, p_starts_at timestamptz, p_needs_transport boolean,
  p_pickup text, p_contact_name text, p_contact_phone text, p_idempotency_key uuid,
  p_transport_category uuid default null, p_passengers int default null)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  s public.inspection_settings;
  t public.inspection_types;
  cat public.transport_categories;
  riders int := coalesce(p_passengers, 1);
  transport boolean := coalesce(p_needs_transport, false);
  fare int := 0;
  existing uuid;
  problem text;
  b uuid;
  expires timestamptz;
  email text;
begin
  if uid is null then raise exception 'sign_in_required' using errcode = '28000'; end if;
  select id into existing from public.inspection_bookings where customer_id = uid and idempotency_key = p_idempotency_key;
  if found then return existing; end if;

  perform public.inspection_lock();
  select id into existing from public.inspection_bookings where customer_id = uid and idempotency_key = p_idempotency_key;
  if found then return existing; end if;
  perform public.release_expired_inspection_holds();

  select * into s from public.inspection_settings where id;
  select * into t from public.inspection_types where id = p_type and is_active;
  if not found then raise exception 'unknown_inspection_type' using errcode = '22023'; end if;
  if not exists (select 1 from public.properties where id = p_property and status = 'published') then
    raise exception 'property_unavailable' using errcode = 'P0002';
  end if;
  if p_contact_name is null or char_length(trim(p_contact_name)) < 2
     or p_contact_phone is null or char_length(trim(p_contact_phone)) < 7
     or (transport and coalesce(trim(p_pickup), '') = '')
     or (transport and (riders < 1 or riders > 60)) then
    raise exception 'invalid_details' using errcode = '22023';
  end if;

  if transport then
    if p_transport_category is not null then
      select * into cat from public.transport_categories where id = p_transport_category and is_active;
      if not found then raise exception 'transport_unavailable' using errcode = 'P0001'; end if;
      if cat.seats < riders then raise exception 'invalid_details' using errcode = '22023', detail = 'too_many_passengers'; end if;
    else
      select * into cat from public.transport_categories
      where is_active and seats >= riders order by price_naira, seats, sort_order limit 1;
      if not found then raise exception 'transport_unavailable' using errcode = 'P0001'; end if;
    end if;
    fare := cat.price_naira;
  end if;

  problem := public.inspection_slot_problem(p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes));
  if problem is not null then raise exception 'slot_unavailable' using errcode = 'P0001', detail = problem; end if;

  -- One live hold per customer: starting a new one lets the old one go.
  with old as (
    update public.inspection_bookings set status = 'expired'
    where customer_id = uid and status = 'held' returning id
  )
  update public.inspection_reservations r set is_active = false from old where r.booking_id = old.id and r.is_active;

  select u.email into email from auth.users u where u.id = uid;
  expires := now() + make_interval(mins => s.hold_minutes);
  insert into public.inspection_bookings (
    property_id, customer_id, inspection_type_id, starts_at, ends_at, status, hold_expires_at,
    needs_transport, pickup_details, contact_name, contact_phone, contact_email,
    inspection_price, transport_price, payment_status, idempotency_key)
  values (
    p_property, uid, t.id, p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes), 'held', expires,
    transport, case when transport then left(trim(p_pickup), 300) end, trim(p_contact_name), trim(p_contact_phone), email,
    t.price, fare,
    (case when t.price + fare = 0 then 'not_required' else 'unpaid' end)::public.inspection_payment_status,
    p_idempotency_key)
  returning id into b;

  if transport then
    insert into public.transport_requests (booking_id, category_id, category_name, passengers, pickup_details, price_naira)
    values (b, cat.id, cat.name, riders, left(trim(p_pickup), 300), fare);
  end if;

  if not public.inspection_reserve(b, p_starts_at, null, null, expires) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';
  end if;
  return b;
end $$;

-- Upcoming bookings the operations team must fix. The vehicle check of
-- migration 13 is replaced by trips that still need arranging or refunding.
create or replace function public.inspection_conflicts()
returns table (booking_id uuid, reason text)
language sql stable security definer set search_path = public as $$
  select b.id, case when a.id is null then 'No assistant assigned'
                    when not a.is_active then 'Assistant is no longer active'
                    else 'Assistant has time off during this inspection' end
  from public.inspection_bookings b
  left join public.inspection_assistants a on a.id = b.assistant_id
  where public.is_platform_admin() and b.status in ('held', 'confirmed') and b.ends_at > now()
    and (a.id is null or not a.is_active or exists (
      select 1 from public.inspection_time_off t
      where t.resource = 'assistant' and t.resource_id = a.id and t.period && tstzrange(b.starts_at, b.ends_at)))
  union all
  select b.id, 'Transport not arranged yet'
  from public.inspection_bookings b
  join public.transport_requests r on r.booking_id = b.id
  where public.is_platform_admin() and b.status = 'confirmed' and b.ends_at > now() and r.status = 'requested'
  union all
  select b.id, 'Transport could not be arranged: refund due'
  from public.inspection_bookings b
  join public.transport_requests r on r.booking_id = b.id
  where public.is_platform_admin() and r.refund_status = 'due'
$$;

-- ───────────────────────────── Arranging trips ─────────────────────────────

-- Record who is driving (or change it). The team or the booking's assistant.
create or replace function public.arrange_transport(
  p_request uuid, p_driver_name text, p_driver_phone text, p_vehicle text default null, p_note text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r public.transport_requests; b public.inspection_bookings;
begin
  select * into r from public.transport_requests where id = p_request for update;
  if not found or not public.can_handle_transport(r.booking_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into b from public.inspection_bookings where id = r.booking_id;
  if b.status <> 'confirmed' or r.status not in ('requested', 'arranged') then
    raise exception 'cannot_change' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_driver_name, ''))) < 2 or char_length(trim(coalesce(p_driver_phone, ''))) < 7 then
    raise exception 'invalid_details' using errcode = '22023';
  end if;
  update public.transport_requests
  set status = 'arranged', driver_name = left(trim(p_driver_name), 100), driver_phone = left(trim(p_driver_phone), 20),
      vehicle_details = left(nullif(trim(p_vehicle), ''), 120), note = left(nullif(trim(p_note), ''), 300),
      arranged_by = (select auth.uid()), arranged_at = now()
  where id = r.id;
  insert into public.inspection_booking_events (booking_id, actor_id, event, details)
  values (r.booking_id, (select auth.uid()), 'transport', jsonb_build_object('from', r.status, 'to', 'arranged'));
end $$;

-- Move a trip along: arranged → en_route → completed, or mark it unavailable.
-- Unavailable on an unpaid booking drops the transport price; on a paid one
-- it is marked for refund (the team refunds by hand in Paystack).
create or replace function public.set_transport_status(p_request uuid, p_status public.transport_status)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r public.transport_requests; b public.inspection_bookings;
begin
  select * into r from public.transport_requests where id = p_request for update;
  if not found or not public.can_handle_transport(r.booking_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into b from public.inspection_bookings where id = r.booking_id for update;
  if not ((r.status = 'arranged' and p_status in ('en_route', 'requested'))
       or (r.status = 'en_route' and p_status = 'completed')
       or (r.status in ('requested', 'arranged') and p_status = 'unavailable' and b.status in ('held', 'confirmed', 'expired'))) then
    raise exception 'cannot_change' using errcode = 'P0001';
  end if;
  if p_status in ('en_route', 'completed') and b.status not in ('confirmed', 'completed') then
    raise exception 'cannot_change' using errcode = 'P0001';
  end if;

  if p_status = 'unavailable' then
    if b.payment_status in ('paid', 'refund_due') then
      update public.transport_requests set status = 'unavailable', refund_status = 'due' where id = r.id;
      update public.inspection_bookings set needs_attention = coalesce(needs_attention, 'transport_refund_due') where id = b.id;
    else
      update public.transport_requests set status = 'unavailable' where id = r.id;
      update public.inspection_bookings
      set transport_price = 0,
          payment_status = case when inspection_price = 0 then 'not_required'::public.inspection_payment_status else payment_status end
      where id = b.id;
    end if;
  else
    update public.transport_requests set status = p_status where id = r.id;
  end if;
  insert into public.inspection_booking_events (booking_id, actor_id, event, details)
  values (r.booking_id, (select auth.uid()), 'transport', jsonb_build_object('from', r.status, 'to', p_status));
end $$;

-- The team records that the transport part was refunded.
create or replace function public.mark_transport_refunded(p_request uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r public.transport_requests;
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.transport_requests set refund_status = 'refunded', refunded_at = now()
  where id = p_request and refund_status = 'due'
  returning * into r;
  if r.id is null then raise exception 'cannot_change' using errcode = 'P0001'; end if;
  update public.inspection_bookings set needs_attention = null
  where id = r.booking_id and needs_attention = 'transport_refund_due';
  insert into public.inspection_booking_events (booking_id, actor_id, event, details)
  values (r.booking_id, (select auth.uid()), 'transport_refunded', jsonb_build_object('amount', r.price_naira));
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values ((select auth.uid()), 'transport_refunded', 'transport_request', r.id, jsonb_build_object('amount', r.price_naira));
end $$;

-- ───────────────────────────── Security ─────────────────────────────

alter table public.transport_categories enable row level security;
alter table public.transport_requests enable row level security;

drop policy if exists "Anyone reads active transport types" on public.transport_categories;
create policy "Anyone reads active transport types" on public.transport_categories
  for select using (is_active or public.is_platform_admin());
drop policy if exists "Admins manage transport types" on public.transport_categories;
create policy "Admins manage transport types" on public.transport_categories
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());

-- Customer, the booking's assistant and the team. Not the listing's organization.
drop policy if exists "Read own or handled transport" on public.transport_requests;
create policy "Read own or handled transport" on public.transport_requests
  for select using (
    exists (select 1 from public.inspection_bookings b where b.id = booking_id and b.customer_id = (select auth.uid()))
    or public.can_handle_transport(booking_id)
  );

revoke all on public.transport_categories, public.transport_requests from anon, authenticated;
grant select on public.transport_categories to anon, authenticated;
grant insert, update, delete on public.transport_categories to authenticated;
grant select on public.transport_requests to authenticated;
grant all on public.transport_categories, public.transport_requests to service_role;

revoke all on function public.can_handle_transport(uuid) from public, anon;
grant execute on function public.can_handle_transport(uuid) to authenticated;
revoke all on function public.sync_transport_with_booking() from public, anon, authenticated;
revoke all on function public.transport_touch() from public, anon, authenticated;
revoke all on function public.inspection_reserve(uuid, timestamptz, uuid, uuid, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.inspection_available_slots(uuid, uuid, date) from public;
grant execute on function public.inspection_available_slots(uuid, uuid, date) to anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.hold_inspection(uuid, uuid, timestamptz, boolean, text, text, text, uuid, uuid, int)',
    'public.inspection_conflicts()',
    'public.arrange_transport(uuid, text, text, text, text)',
    'public.set_transport_status(uuid, public.transport_status)',
    'public.mark_transport_refunded(uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
