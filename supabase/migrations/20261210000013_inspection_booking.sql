-- Migration 13: inspection booking.
-- Customers pick a free time, the database reserves the property, a property
-- assistant and (if asked) a vehicle for a short hold, and the booking is
-- confirmed once paid. See docs/inspection-scheduling.md.
--
-- Double bookings are prevented by the database itself:
--   * an exclusion constraint refuses two overlapping live reservations of the
--     same property / assistant / vehicle;
--   * every function that reserves takes one transaction-level advisory lock,
--     so availability checks (including travel gaps) and inserts never
--     interleave.
-- Customers never write these tables directly; only the functions below do.
-- Safe to run twice.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

do $$ begin
  create type public.inspection_status as enum ('held', 'confirmed', 'completed', 'no_show', 'cancelled', 'expired');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.inspection_payment_status as enum ('unpaid', 'pending', 'paid', 'refund_due', 'refunded', 'not_required');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.inspection_resource as enum ('property', 'assistant', 'vehicle');
exception when duplicate_object then null; end $$;

-- ───────────────────────────── Rules (admin-editable) ─────────────────────────────

create table if not exists public.inspection_settings (
  id boolean primary key default true check (id),
  time_zone text not null default 'Africa/Lagos',
  slot_step_minutes int not null default 30 check (slot_step_minutes between 5 and 240),
  hold_minutes int not null default 15 check (hold_minutes between 2 and 120),
  min_notice_hours int not null default 12 check (min_notice_hours between 0 and 336),
  max_advance_days int not null default 30 check (max_advance_days between 1 and 365),
  travel_buffer_minutes int not null default 30 check (travel_buffer_minutes between 0 and 480),
  same_district_travel_minutes int not null default 15 check (same_district_travel_minutes between 0 and 480),
  transport_price int not null default 5000 check (transport_price >= 0),
  transport_lead_minutes int not null default 45 check (transport_lead_minutes between 0 and 480),
  transport_return_minutes int not null default 45 check (transport_return_minutes between 0 and 480),
  cancellation_cutoff_hours int not null default 24 check (cancellation_cutoff_hours between 0 and 336),
  allow_group_inspections boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.inspection_settings (id) values (true) on conflict do nothing;

-- 0 = Sunday … 6 = Saturday. Null times = closed that day.
create table if not exists public.inspection_operating_hours (
  weekday smallint primary key check (weekday between 0 and 6),
  opens_at time,
  closes_at time,
  check ((opens_at is null) = (closes_at is null)),
  check (opens_at is null or opens_at < closes_at)
);
insert into public.inspection_operating_hours (weekday, opens_at, closes_at) values
  (0, null, null), (1, '09:00', '17:00'), (2, '09:00', '17:00'), (3, '09:00', '17:00'),
  (4, '09:00', '17:00'), (5, '09:00', '17:00'), (6, '10:00', '15:00')
on conflict do nothing;

create table if not exists public.inspection_closures (
  day date primary key,
  reason text check (char_length(reason) <= 120)
);

create table if not exists public.inspection_types (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (char_length(name) between 2 and 80),
  description text check (char_length(description) <= 300),
  duration_minutes int not null check (duration_minutes between 10 and 480),
  prep_minutes int not null default 0 check (prep_minutes between 0 and 240),
  price int not null check (price >= 0),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
-- Starting prices are placeholders for the operations team to change.
insert into public.inspection_types (slug, name, description, duration_minutes, prep_minutes, price, sort_order) values
  ('standard', 'Standard inspection', 'A guided visit to the property with an OCHWORLD property assistant.', 45, 15, 10000, 1),
  ('land', 'Land inspection', 'A visit to the plot to see its location, access and boundaries.', 90, 15, 20000, 2)
on conflict (slug) do nothing;

-- Minutes to drive between districts. Missing pairs use the default buffer.
create table if not exists public.inspection_travel_times (
  from_district_id smallint not null references public.districts (id) on delete cascade,
  to_district_id smallint not null references public.districts (id) on delete cascade,
  minutes int not null check (minutes between 0 and 480),
  primary key (from_district_id, to_district_id)
);

-- Per-property override of "allow group inspections" (admins only).
create table if not exists public.inspection_property_rules (
  property_id uuid primary key references public.properties (id) on delete cascade,
  allow_group_inspections boolean not null
);

-- ───────────────────────────── Resources ─────────────────────────────

create table if not exists public.inspection_assistants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  name text not null check (char_length(name) between 2 and 100),
  phone text check (char_length(phone) <= 20),
  base_district_id smallint references public.districts (id) on delete set null,
  work_days smallint[] not null default '{1,2,3,4,5,6}',
  starts_at time not null default '09:00',
  ends_at time not null default '17:00',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (starts_at < ends_at),
  check (work_days <@ '{0,1,2,3,4,5,6}'::smallint[])
);

create table if not exists public.inspection_vehicles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  seats int not null default 4 check (seats between 1 and 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Leave, sick days, servicing: periods an assistant or vehicle can't work.
create table if not exists public.inspection_time_off (
  id uuid primary key default gen_random_uuid(),
  resource public.inspection_resource not null check (resource <> 'property'),
  resource_id uuid not null,
  period tstzrange not null check (not isempty(period)),
  reason text check (char_length(reason) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists inspection_time_off_resource_idx on public.inspection_time_off (resource, resource_id);

-- ───────────────────────────── Bookings ─────────────────────────────

create table if not exists public.inspection_bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('INS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  property_id uuid not null references public.properties (id) on delete cascade,
  customer_id uuid not null references auth.users (id) on delete cascade,
  inspection_type_id uuid not null references public.inspection_types (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.inspection_status not null default 'held',
  hold_expires_at timestamptz,
  assistant_id uuid references public.inspection_assistants (id) on delete set null,
  needs_transport boolean not null default false,
  vehicle_id uuid references public.inspection_vehicles (id) on delete set null,
  pickup_details text check (char_length(pickup_details) <= 300),
  contact_name text not null check (char_length(contact_name) between 2 and 100),
  contact_phone text not null check (char_length(contact_phone) between 7 and 20),
  contact_email text,
  inspection_price int not null check (inspection_price >= 0),
  transport_price int not null default 0 check (transport_price >= 0),
  total_price int generated always as (inspection_price + transport_price) stored,
  payment_status public.inspection_payment_status not null default 'unpaid',
  payment_reference text,
  -- Something the operations team must look at, e.g. 'paid_needs_new_time'.
  needs_attention text,
  idempotency_key uuid not null,
  cancel_reason text check (char_length(cancel_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (not needs_transport or pickup_details is not null),
  unique (customer_id, idempotency_key)
);
create index if not exists inspection_bookings_starts_idx on public.inspection_bookings (starts_at);
create index if not exists inspection_bookings_customer_idx on public.inspection_bookings (customer_id, created_at desc);
create index if not exists inspection_bookings_property_idx on public.inspection_bookings (property_id);
create index if not exists inspection_bookings_status_idx on public.inspection_bookings (status);

-- What each booking occupies. Live = active and (no expiry or not yet expired).
create table if not exists public.inspection_reservations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.inspection_bookings (id) on delete cascade,
  resource public.inspection_resource not null,
  resource_id uuid not null,
  -- Where the job is, for travel gaps between an assistant's jobs.
  district_id smallint,
  period tstzrange not null check (not isempty(period)),
  is_active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
do $$ begin
  alter table public.inspection_reservations
    add constraint inspection_reservations_no_overlap
    exclude using gist (resource with =, resource_id with =, period with &&) where (is_active);
exception when duplicate_object or duplicate_table then null; end $$;
create index if not exists inspection_reservations_booking_idx on public.inspection_reservations (booking_id);

create table if not exists public.inspection_payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.inspection_bookings (id) on delete cascade,
  provider text not null default 'paystack',
  reference text not null unique,
  amount int not null,
  raw jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.inspection_booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.inspection_bookings (id) on delete cascade,
  actor_id uuid,
  event text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists inspection_booking_events_booking_idx on public.inspection_booking_events (booking_id, created_at);

-- Server-only token for recording payments (hash only; set with scripts/payment-token.mjs).
create schema if not exists private;
revoke all on schema private from public;
create table if not exists private.payment_server_token (
  id boolean primary key default true check (id),
  token_hash bytea not null,
  updated_at timestamptz not null default now()
);

-- ───────────────────────────── History trigger ─────────────────────────────

create or replace function public.log_inspection_booking_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.inspection_booking_events (booking_id, actor_id, event, details)
    values (new.id, auth.uid(), 'created', jsonb_build_object('starts_at', new.starts_at, 'status', new.status));
    return new;
  end if;
  new.updated_at := now();
  if new.status is distinct from old.status then
    insert into public.inspection_booking_events (booking_id, actor_id, event, details)
    values (new.id, auth.uid(), 'status', jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  if new.starts_at is distinct from old.starts_at then
    insert into public.inspection_booking_events (booking_id, actor_id, event, details)
    values (new.id, auth.uid(), 'rescheduled', jsonb_build_object('from', old.starts_at, 'to', new.starts_at));
  end if;
  if new.assistant_id is distinct from old.assistant_id then
    insert into public.inspection_booking_events (booking_id, actor_id, event, details)
    values (new.id, auth.uid(), 'assistant', jsonb_build_object('from', old.assistant_id, 'to', new.assistant_id));
  end if;
  if new.vehicle_id is distinct from old.vehicle_id then
    insert into public.inspection_booking_events (booking_id, actor_id, event, details)
    values (new.id, auth.uid(), 'vehicle', jsonb_build_object('from', old.vehicle_id, 'to', new.vehicle_id));
  end if;
  if new.payment_status is distinct from old.payment_status then
    insert into public.inspection_booking_events (booking_id, actor_id, event, details)
    values (new.id, auth.uid(), 'payment', jsonb_build_object('from', old.payment_status, 'to', new.payment_status));
  end if;
  return new;
end $$;

drop trigger if exists inspection_booking_insert_log on public.inspection_bookings;
create trigger inspection_booking_insert_log after insert on public.inspection_bookings
  for each row execute function public.log_inspection_booking_change();
drop trigger if exists inspection_booking_update_log on public.inspection_bookings;
create trigger inspection_booking_update_log before update on public.inspection_bookings
  for each row execute function public.log_inspection_booking_change();

-- ───────────────────────────── Availability helpers (internal) ─────────────────────────────

create or replace function public.inspection_travel_minutes(a smallint, b smallint)
returns int language sql stable security definer set search_path = public as $$
  select case
    when a is null or b is null then s.travel_buffer_minutes
    else coalesce(
      (select minutes from public.inspection_travel_times where from_district_id = a and to_district_id = b),
      (select minutes from public.inspection_travel_times where from_district_id = b and to_district_id = a),
      case when a = b then s.same_district_travel_minutes else s.travel_buffer_minutes end)
  end
  from public.inspection_settings s where s.id
$$;

-- Why a time can't be booked (null = fine): notice, advance limit, closures, opening hours.
create or replace function public.inspection_slot_problem(p_start timestamptz, p_end timestamptz)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  s public.inspection_settings;
  oh public.inspection_operating_hours;
  ls timestamp;
  le timestamp;
begin
  select * into s from public.inspection_settings where id;
  if p_start < now() + make_interval(hours => s.min_notice_hours) then return 'too_soon'; end if;
  if p_start > now() + make_interval(days => s.max_advance_days) then return 'too_far'; end if;
  ls := p_start at time zone s.time_zone;
  le := p_end at time zone s.time_zone;
  if exists (select 1 from public.inspection_closures where day = ls::date) then return 'closed'; end if;
  select * into oh from public.inspection_operating_hours where weekday = extract(dow from ls)::smallint;
  if oh.opens_at is null then return 'closed'; end if;
  if le::date <> ls::date or ls::time < oh.opens_at or le::time > oh.closes_at then return 'outside_hours'; end if;
  return null;
end $$;

create or replace function public.inspection_property_is_free(p_property uuid, p_start timestamptz, p_end timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
      (select allow_group_inspections from public.inspection_property_rules where property_id = p_property),
      (select allow_group_inspections from public.inspection_settings where id))
    or not exists (
      select 1 from public.inspection_reservations r
      where r.resource = 'property' and r.resource_id = p_property and r.is_active
        and (r.expires_at is null or r.expires_at > now())
        and r.period && tstzrange(p_start, p_end))
$$;

-- Free = active, working that day and time, not on leave, and the travel gap
-- to every other live job of theirs fits (before AND after).
create or replace function public.inspection_assistant_is_free(
  p_assistant uuid, p_start timestamptz, p_end timestamptz, p_prep int, p_district smallint)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  a public.inspection_assistants;
  tz text;
  ls timestamp;
  le timestamp;
begin
  select * into a from public.inspection_assistants where id = p_assistant and is_active;
  if not found then return false; end if;
  select time_zone into tz from public.inspection_settings where id;
  ls := (p_start - make_interval(mins => p_prep)) at time zone tz;
  le := p_end at time zone tz;
  if le::date <> ls::date then return false; end if;
  if not (extract(dow from ls)::smallint = any (a.work_days)) then return false; end if;
  if ls::time < a.starts_at or le::time > a.ends_at then return false; end if;
  if exists (
    select 1 from public.inspection_time_off t
    where t.resource = 'assistant' and t.resource_id = p_assistant
      and t.period && tstzrange(p_start - make_interval(mins => p_prep), p_end)
  ) then return false; end if;
  return not exists (
    select 1 from public.inspection_reservations r
    where r.resource = 'assistant' and r.resource_id = p_assistant and r.is_active
      and (r.expires_at is null or r.expires_at > now())
      and r.period && tstzrange(
        p_start - make_interval(mins => p_prep + public.inspection_travel_minutes(r.district_id, p_district)),
        p_end + make_interval(mins => public.inspection_travel_minutes(p_district, r.district_id)))
  );
end $$;

create or replace function public.inspection_vehicle_is_free(p_vehicle uuid, p_from timestamptz, p_to timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.inspection_vehicles where id = p_vehicle and is_active)
    and not exists (
      select 1 from public.inspection_time_off t
      where t.resource = 'vehicle' and t.resource_id = p_vehicle and t.period && tstzrange(p_from, p_to))
    and not exists (
      select 1 from public.inspection_reservations r
      where r.resource = 'vehicle' and r.resource_id = p_vehicle and r.is_active
        and (r.expires_at is null or r.expires_at > now())
        and r.period && tstzrange(p_from, p_to))
$$;

-- Best free assistant: the preferred one if free, then fewest jobs around that
-- time, then shortest drive from their base district.
create or replace function public.inspection_pick_assistant(
  p_start timestamptz, p_end timestamptz, p_prep int, p_district smallint, p_prefer uuid default null)
returns uuid language sql stable security definer set search_path = public as $$
  select a.id from public.inspection_assistants a
  where a.is_active and public.inspection_assistant_is_free(a.id, p_start, p_end, p_prep, p_district)
  order by (a.id = p_prefer) desc nulls last,
    (select count(*) from public.inspection_reservations r
      where r.resource = 'assistant' and r.resource_id = a.id and r.is_active
        and (r.expires_at is null or r.expires_at > now())
        and r.period && tstzrange(p_start - interval '12 hours', p_end + interval '12 hours')),
    public.inspection_travel_minutes(a.base_district_id, p_district),
    a.name
  limit 1
$$;

create or replace function public.inspection_pick_vehicle(p_from timestamptz, p_to timestamptz, p_prefer uuid default null)
returns uuid language sql stable security definer set search_path = public as $$
  select v.id from public.inspection_vehicles v
  where v.is_active and public.inspection_vehicle_is_free(v.id, p_from, p_to)
  order by (v.id = p_prefer) desc nulls last, v.name
  limit 1
$$;

-- Reserves everything a booking needs at p_start. The caller must hold the
-- scheduling lock and have released the booking's previous reservations.
-- Returns false (and changes nothing) when it can't.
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
    if v is null then return false; end if;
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

create or replace function public.inspection_lock()
returns void language sql volatile security definer set search_path = public as $$
  select pg_advisory_xact_lock(hashtext('ochworld.inspection_scheduling'))
$$;

-- Marks run-out holds as expired and frees what they held. Run by every
-- booking call and, where pg_cron exists, every minute.
create or replace function public.release_expired_inspection_holds()
returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  with x as (
    update public.inspection_bookings set status = 'expired'
    where status = 'held' and hold_expires_at <= now()
    returning id
  )
  update public.inspection_reservations r set is_active = false
  from x where r.booking_id = x.id and r.is_active;
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────────────────────── Public functions ─────────────────────────────

-- Free start times on one day (read-only; writes nothing).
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
      transport_available := public.inspection_pick_vehicle(
        cur - make_interval(mins => s.transport_lead_minutes), e + make_interval(mins => s.transport_return_minutes)) is not null;
      return next;
    end if;
    cur := cur + make_interval(mins => s.slot_step_minutes);
  end loop;
end $$;

-- Days in a range that have at least one free time (for greying out the calendar).
create or replace function public.inspection_available_days(p_property uuid, p_type uuid, p_from date, p_days int)
returns table (day date, slots int)
language sql stable security definer set search_path = public as $$
  select g::date, (select count(*)::int from public.inspection_available_slots(p_property, p_type, g::date))
  from generate_series(p_from, p_from + least(greatest(p_days, 1), 62) - 1, interval '1 day') g
$$;

-- Step 1 for a customer: hold a time. Returns the booking id.
-- Errors (message): sign_in_required, unknown_inspection_type, property_unavailable,
-- invalid_details, slot_unavailable (detail = reason), transport_unavailable.
create or replace function public.hold_inspection(
  p_property uuid, p_type uuid, p_starts_at timestamptz, p_needs_transport boolean,
  p_pickup text, p_contact_name text, p_contact_phone text, p_idempotency_key uuid)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  s public.inspection_settings;
  t public.inspection_types;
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
     or (p_needs_transport and coalesce(trim(p_pickup), '') = '') then
    raise exception 'invalid_details' using errcode = '22023';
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
    coalesce(p_needs_transport, false), nullif(trim(p_pickup), ''), trim(p_contact_name), trim(p_contact_phone), email,
    t.price, case when p_needs_transport then s.transport_price else 0 end,
    (case when t.price + (case when p_needs_transport then s.transport_price else 0 end) = 0 then 'not_required' else 'unpaid' end)::public.inspection_payment_status,
    p_idempotency_key)
  returning id into b;

  if not public.inspection_reserve(b, p_starts_at, null, null, expires) then
    if p_needs_transport and public.inspection_property_is_free(p_property, p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes)) then
      raise exception 'transport_unavailable' using errcode = 'P0001';
    end if;
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';
  end if;
  return b;
end $$;

-- Free inspections (price 0) are confirmed without payment.
create or replace function public.confirm_free_inspection(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  perform public.inspection_lock();
  perform public.release_expired_inspection_holds();
  select * into b from public.inspection_bookings where id = p_booking and customer_id = auth.uid() for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status <> 'held' then raise exception 'hold_expired' using errcode = 'P0001'; end if;
  if b.total_price <> 0 then raise exception 'payment_required' using errcode = 'P0001'; end if;
  update public.inspection_reservations set expires_at = null where booking_id = b.id and is_active;
  update public.inspection_bookings set status = 'confirmed', hold_expires_at = null where id = b.id;
end $$;

-- Step 2: start paying. Gives the server what Paystack needs.
create or replace function public.begin_inspection_payment(p_booking uuid)
returns table (payment_reference text, amount int, email text)
language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings; ref text;
begin
  perform public.release_expired_inspection_holds();
  select * into b from public.inspection_bookings where id = p_booking and customer_id = auth.uid() for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status <> 'held' then raise exception 'hold_expired' using errcode = 'P0001'; end if;
  if b.total_price = 0 then raise exception 'payment_not_required' using errcode = 'P0001'; end if;
  ref := b.reference || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  update public.inspection_bookings set payment_status = 'pending', payment_reference = ref where id = b.id;
  payment_reference := ref;
  amount := b.total_price;
  email := b.contact_email;
  return next;
end $$;

-- Called by the website's server only (it proves itself with the server token)
-- after Paystack confirmed the payment. Safe to call more than once.
-- Returns: confirmed, duplicate, underpaid, paid_needs_new_time, refund_due, already_paid.
create or replace function public.record_inspection_payment(
  p_token text, p_booking uuid, p_reference text, p_amount int, p_raw jsonb default null)
returns text language plpgsql volatile security definer set search_path = public, private as $$
declare b public.inspection_bookings;
begin
  if p_token is null or not exists (
    select 1 from private.payment_server_token where token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform public.inspection_lock();
  select * into b from public.inspection_bookings where id = p_booking for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  insert into public.inspection_payments (booking_id, reference, amount, raw)
  values (b.id, p_reference, p_amount, p_raw)
  on conflict (reference) do nothing;
  if not found then return 'duplicate'; end if;

  if b.payment_status in ('paid', 'refund_due', 'refunded') then
    update public.inspection_bookings set needs_attention = 'paid_twice' where id = b.id;
    return 'already_paid';
  end if;
  if p_amount < b.total_price then
    update public.inspection_bookings set needs_attention = 'underpaid' where id = b.id;
    return 'underpaid';
  end if;
  if b.status = 'cancelled' then
    update public.inspection_bookings set payment_status = 'refund_due', needs_attention = 'paid_after_cancel' where id = b.id;
    return 'refund_due';
  end if;

  update public.inspection_bookings set payment_status = 'paid', payment_reference = p_reference where id = b.id;

  if b.status = 'held' and b.hold_expires_at > now() then
    update public.inspection_reservations set expires_at = null where booking_id = b.id and is_active;
    update public.inspection_bookings set status = 'confirmed', hold_expires_at = null where id = b.id;
    return 'confirmed';
  end if;

  if b.status in ('held', 'expired') then
    -- Paid after the hold ran out: keep the same time if it is still free.
    update public.inspection_reservations set is_active = false where booking_id = b.id and is_active;
    if b.starts_at > now() and public.inspection_reserve(b.id, b.starts_at, b.assistant_id, b.vehicle_id, null) then
      update public.inspection_bookings set status = 'confirmed', hold_expires_at = null where id = b.id;
      return 'confirmed';
    end if;
    update public.inspection_bookings
    set status = 'expired', hold_expires_at = null, needs_attention = 'paid_needs_new_time' where id = b.id;
    return 'paid_needs_new_time';
  end if;
  return 'confirmed';
end $$;

-- Move a booking to a new time. The new time is reserved before the old one
-- is let go; if it can't be, nothing changes.
create or replace function public.reschedule_inspection(p_booking uuid, p_new_start timestamptz)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  b public.inspection_bookings;
  t public.inspection_types;
  s public.inspection_settings;
  admin boolean := public.is_platform_admin();
  problem text;
begin
  perform public.inspection_lock();
  select * into b from public.inspection_bookings where id = p_booking for update;
  if not found or (b.customer_id <> auth.uid() and not admin) then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into s from public.inspection_settings where id;
  select * into t from public.inspection_types where id = b.inspection_type_id;
  if not (b.status = 'confirmed'
          or (b.status = 'expired' and b.payment_status = 'paid')) then
    raise exception 'cannot_reschedule' using errcode = 'P0001';
  end if;
  if not admin and b.status = 'confirmed'
     and b.starts_at < now() + make_interval(hours => s.cancellation_cutoff_hours) then
    raise exception 'too_late_to_change' using errcode = 'P0001';
  end if;
  problem := public.inspection_slot_problem(p_new_start, p_new_start + make_interval(mins => t.duration_minutes));
  if problem is not null and not (admin and problem in ('too_soon', 'too_far')) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = problem;
  end if;

  update public.inspection_reservations set is_active = false where booking_id = b.id and is_active;
  if not public.inspection_reserve(b.id, p_new_start, b.assistant_id, b.vehicle_id, null) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';  -- rolls the release back
  end if;
  update public.inspection_bookings set status = 'confirmed', needs_attention = null where id = b.id;
end $$;

create or replace function public.cancel_inspection(p_booking uuid, p_reason text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  b public.inspection_bookings;
  s public.inspection_settings;
  admin boolean := public.is_platform_admin();
begin
  perform public.inspection_lock();
  select * into b from public.inspection_bookings where id = p_booking for update;
  if not found or (b.customer_id <> auth.uid() and not admin) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status not in ('held', 'confirmed', 'expired') then raise exception 'cannot_cancel' using errcode = 'P0001'; end if;
  select * into s from public.inspection_settings where id;
  update public.inspection_reservations set is_active = false where booking_id = b.id and is_active;
  update public.inspection_bookings
  set status = 'cancelled',
      cancel_reason = left(nullif(trim(p_reason), ''), 300),
      payment_status = case when payment_status = 'paid' then 'refund_due'::public.inspection_payment_status else payment_status end,
      needs_attention = case
        when payment_status = 'paid' and not admin and b.starts_at < now() + make_interval(hours => s.cancellation_cutoff_hours)
          then 'late_cancellation_refund_check'
        when payment_status = 'paid' then 'refund_due'
        else null end
  where id = b.id;
end $$;

-- ── Operations team (platform admins) ──

create or replace function public.assign_inspection_resources(p_booking uuid, p_assistant uuid, p_vehicle uuid default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform public.inspection_lock();
  select * into b from public.inspection_bookings where id = p_booking for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status not in ('held', 'confirmed') then raise exception 'cannot_change' using errcode = 'P0001'; end if;
  update public.inspection_reservations set is_active = false where booking_id = b.id and is_active;
  if not public.inspection_reserve(b.id, b.starts_at, p_assistant, coalesce(p_vehicle, b.vehicle_id),
       case when b.status = 'held' then b.hold_expires_at end, true) then
    raise exception 'resource_unavailable' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.set_inspection_outcome(p_booking uuid, p_status public.inspection_status)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_status not in ('completed', 'no_show') then raise exception 'invalid_status' using errcode = '22023'; end if;
  update public.inspection_bookings set status = p_status
  where id = p_booking and status = 'confirmed' and starts_at <= now();
  if not found then raise exception 'cannot_change' using errcode = 'P0001'; end if;
end $$;

create or replace function public.mark_inspection_refunded(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.inspection_bookings set payment_status = 'refunded', needs_attention = null
  where id = p_booking and payment_status = 'refund_due';
  if not found then raise exception 'cannot_change' using errcode = 'P0001'; end if;
end $$;

-- Upcoming bookings the operations team must fix (admins only; others get no rows).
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
  select b.id, case when v.id is null then 'Transport requested but no vehicle assigned'
                    when not v.is_active then 'Vehicle is no longer active'
                    else 'Vehicle is unavailable during this inspection' end
  from public.inspection_bookings b
  left join public.inspection_vehicles v on v.id = b.vehicle_id
  where public.is_platform_admin() and b.status in ('held', 'confirmed') and b.ends_at > now() and b.needs_transport
    and (v.id is null or not v.is_active or exists (
      select 1 from public.inspection_time_off t
      where t.resource = 'vehicle' and t.resource_id = v.id and t.period && tstzrange(b.starts_at, b.ends_at)))
$$;

-- Admin scripts only (secret key): store the hash of the website's payment token.
create or replace function public.set_payment_server_token_hash(p_hash text)
returns void language sql volatile security definer set search_path = public, private as $$
  insert into private.payment_server_token (id, token_hash, updated_at)
  values (true, decode(p_hash, 'hex'), now())
  on conflict (id) do update set token_hash = excluded.token_hash, updated_at = now()
$$;

-- ───────────────────────────── Security ─────────────────────────────

alter table public.inspection_settings enable row level security;
alter table public.inspection_operating_hours enable row level security;
alter table public.inspection_closures enable row level security;
alter table public.inspection_types enable row level security;
alter table public.inspection_travel_times enable row level security;
alter table public.inspection_property_rules enable row level security;
alter table public.inspection_assistants enable row level security;
alter table public.inspection_vehicles enable row level security;
alter table public.inspection_time_off enable row level security;
alter table public.inspection_bookings enable row level security;
alter table public.inspection_reservations enable row level security;
alter table public.inspection_payments enable row level security;
alter table public.inspection_booking_events enable row level security;

-- Public rules (prices, hours) are readable by everyone; only admins change them.
do $$
declare tbl text;
begin
  foreach tbl in array array['inspection_settings', 'inspection_operating_hours', 'inspection_closures', 'inspection_types'] loop
    execute format('drop policy if exists "Anyone reads %1$s" on public.%1$I', tbl);
    execute format('create policy "Anyone reads %1$s" on public.%1$I for select using (true)', tbl);
  end loop;
  foreach tbl in array array['inspection_settings', 'inspection_operating_hours', 'inspection_closures', 'inspection_types',
                             'inspection_travel_times', 'inspection_property_rules', 'inspection_vehicles', 'inspection_time_off'] loop
    execute format('drop policy if exists "Admins manage %1$s" on public.%1$I', tbl);
    execute format('create policy "Admins manage %1$s" on public.%1$I for all using (public.is_platform_admin()) with check (public.is_platform_admin())', tbl);
  end loop;
end $$;

drop policy if exists "Admins manage inspection_assistants" on public.inspection_assistants;
create policy "Admins manage inspection_assistants" on public.inspection_assistants
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());
drop policy if exists "Assistants read their own record" on public.inspection_assistants;
create policy "Assistants read their own record" on public.inspection_assistants
  for select using (user_id = (select auth.uid()));

-- Bookings: the customer, the assigned assistant, the listing's organization and admins may read.
drop policy if exists "Read own or related inspection bookings" on public.inspection_bookings;
create policy "Read own or related inspection bookings" on public.inspection_bookings
  for select using (
    customer_id = (select auth.uid())
    or public.is_platform_admin()
    or exists (select 1 from public.inspection_assistants a where a.id = assistant_id and a.user_id = (select auth.uid()))
    or exists (select 1 from public.properties p where p.id = property_id and public.is_org_member(p.organization_id))
  );

drop policy if exists "Admins read reservations" on public.inspection_reservations;
create policy "Admins read reservations" on public.inspection_reservations
  for select using (public.is_platform_admin());

drop policy if exists "Read own or admin payments" on public.inspection_payments;
create policy "Read own or admin payments" on public.inspection_payments
  for select using (
    public.is_platform_admin()
    or exists (select 1 from public.inspection_bookings b where b.id = booking_id and b.customer_id = (select auth.uid())));

drop policy if exists "Read own or admin booking history" on public.inspection_booking_events;
create policy "Read own or admin booking history" on public.inspection_booking_events
  for select using (
    public.is_platform_admin()
    or exists (select 1 from public.inspection_bookings b where b.id = booking_id and b.customer_id = (select auth.uid())));

-- Table privileges (RLS still decides the rows). Guests get nothing beyond the
-- public rules, even where the project's default privileges would grant more.
revoke all on public.inspection_travel_times, public.inspection_property_rules, public.inspection_assistants,
  public.inspection_vehicles, public.inspection_time_off, public.inspection_bookings, public.inspection_reservations,
  public.inspection_payments, public.inspection_booking_events from anon;
revoke insert, update, delete, truncate on public.inspection_settings, public.inspection_operating_hours,
  public.inspection_closures, public.inspection_types from anon;
grant select on public.inspection_settings, public.inspection_operating_hours, public.inspection_closures,
  public.inspection_types to anon, authenticated;
grant insert, update, delete on public.inspection_settings, public.inspection_operating_hours, public.inspection_closures,
  public.inspection_types to authenticated;
grant select, insert, update, delete on public.inspection_travel_times, public.inspection_property_rules,
  public.inspection_assistants, public.inspection_vehicles, public.inspection_time_off to authenticated;
grant select on public.inspection_bookings, public.inspection_reservations, public.inspection_payments,
  public.inspection_booking_events to authenticated;
revoke insert, update, delete on public.inspection_bookings, public.inspection_reservations, public.inspection_payments,
  public.inspection_booking_events from anon, authenticated;
grant all on public.inspection_settings, public.inspection_operating_hours, public.inspection_closures,
  public.inspection_types, public.inspection_travel_times, public.inspection_property_rules,
  public.inspection_assistants, public.inspection_vehicles, public.inspection_time_off,
  public.inspection_bookings, public.inspection_reservations, public.inspection_payments,
  public.inspection_booking_events to service_role;

-- Internal helpers: nobody calls them directly (they skip the checks).
revoke all on function public.log_inspection_booking_change() from public, anon, authenticated;
revoke all on function public.inspection_travel_minutes(smallint, smallint) from public, anon, authenticated;
revoke all on function public.inspection_slot_problem(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.inspection_property_is_free(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.inspection_assistant_is_free(uuid, timestamptz, timestamptz, int, smallint) from public, anon, authenticated;
revoke all on function public.inspection_vehicle_is_free(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.inspection_pick_assistant(timestamptz, timestamptz, int, smallint, uuid) from public, anon, authenticated;
revoke all on function public.inspection_pick_vehicle(timestamptz, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.inspection_reserve(uuid, timestamptz, uuid, uuid, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.inspection_lock() from public, anon, authenticated;
revoke all on function public.release_expired_inspection_holds() from public, anon, authenticated;
revoke all on function public.set_payment_server_token_hash(text) from public, anon, authenticated;
grant execute on function public.set_payment_server_token_hash(text) to service_role;
grant execute on function public.release_expired_inspection_holds() to service_role;

-- Public entry points.
revoke all on function public.inspection_available_slots(uuid, uuid, date) from public;
revoke all on function public.inspection_available_days(uuid, uuid, date, int) from public;
grant execute on function public.inspection_available_slots(uuid, uuid, date) to anon, authenticated;
grant execute on function public.inspection_available_days(uuid, uuid, date, int) to anon, authenticated;
-- The server calls this as an anonymous request; the token check inside is what protects it.
revoke all on function public.record_inspection_payment(text, uuid, text, int, jsonb) from public;
grant execute on function public.record_inspection_payment(text, uuid, text, int, jsonb) to anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.hold_inspection(uuid, uuid, timestamptz, boolean, text, text, text, uuid)',
    'public.confirm_free_inspection(uuid)',
    'public.begin_inspection_payment(uuid)',
    'public.reschedule_inspection(uuid, timestamptz)',
    'public.cancel_inspection(uuid, text)',
    'public.assign_inspection_resources(uuid, uuid, uuid)',
    'public.set_inspection_outcome(uuid, public.inspection_status)',
    'public.mark_inspection_refunded(uuid)',
    'public.inspection_conflicts()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Release run-out holds every minute where pg_cron is available (Supabase).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('release-expired-inspection-holds')
      where exists (select 1 from cron.job where jobname = 'release-expired-inspection-holds');
    perform cron.schedule('release-expired-inspection-holds', '* * * * *',
      'select public.release_expired_inspection_holds()');
  end if;
end $$;
