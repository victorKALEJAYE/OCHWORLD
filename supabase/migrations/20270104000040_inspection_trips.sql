-- Migration 40: several homes in one trip, Start and End, agent ratings, Keke.
--
-- Owner, 27 Dec 2026:
--   * a customer can see up to 5 homes in the same district in one physical
--     inspection. The super admin (platform admin) decides whether it is on
--     and how extra homes are charged; it starts OFF. One trip, one assistant,
--     one ride. Each home is blocked only while the customer is there;
--   * the booking's assistant (or the team) presses Start and End; ending
--     completes the inspection;
--   * the customer then rates the assistant, 1 to 5 stars and a comment. Only
--     the platform team can read ratings;
--   * a third ride, Keke Napep (tricycle). It starts switched off with no
--     price: the super admin sets the price and turns it on.
--
-- The first home stays in inspection_bookings.property_id; only the others are
-- in inspection_extra_homes, so older bookings need no change.
-- Safe to run twice.

-- ───────────────────────────── Settings ─────────────────────────────

alter table public.inspection_settings
  add column if not exists extra_homes_pricing text not null default 'off',
  add column if not exists extra_home_price int not null default 0,
  add column if not exists max_homes int not null default 5;
do $$ begin
  alter table public.inspection_settings add constraint inspection_settings_extra_homes_check check (
    extra_homes_pricing in ('off', 'extra_fee', 'full_fee', 'one_fee')
    and extra_home_price between 0 and 100000000
    and max_homes between 2 and 5
    and (extra_homes_pricing <> 'extra_fee' or extra_home_price > 0));
exception when duplicate_object then null; end $$;

-- ───────────────────────────── Keke Napep ─────────────────────────────

alter table public.transport_categories drop constraint if exists transport_categories_vehicle_check;
alter table public.transport_categories add constraint transport_categories_vehicle_check
  check (vehicle in ('motorcycle', 'tricycle', 'car'));
insert into public.transport_categories (name, description, seats, price_naira, is_active, sort_order, vehicle)
select 'Keke Napep', 'Tricycle, up to 3 people', 3, 0, false, 2, 'tricycle'
where not exists (select 1 from public.transport_categories where vehicle = 'tricycle' or name = 'Keke Napep');
-- Listed between the motorcycle and the car.
update public.transport_categories set sort_order = 3 where name = 'Comfort' and sort_order = 2;

-- ───────────────────────────── Bookings ─────────────────────────────

alter table public.inspection_bookings
  -- Part of inspection_price: what the extra homes cost, frozen when booked.
  add column if not exists extra_homes_price int not null default 0 check (extra_homes_price >= 0),
  add column if not exists started_at timestamptz,
  add column if not exists ended_at timestamptz;

create table if not exists public.inspection_extra_homes (
  booking_id uuid not null references public.inspection_bookings (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  position int not null check (position between 2 and 5),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- Not (booking_id, property_id): Supabase's API would take this for a link
  -- table, making "a booking's property" ambiguous in every existing query.
  primary key (booking_id, position),
  unique (booking_id, property_id),
  check (ends_at > starts_at)
);
create index if not exists inspection_extra_homes_property_idx on public.inspection_extra_homes (property_id);

alter table public.inspection_extra_homes enable row level security;
-- Whoever may read the booking (its own policies decide) may read its homes.
drop policy if exists "Read homes of readable bookings" on public.inspection_extra_homes;
create policy "Read homes of readable bookings" on public.inspection_extra_homes
  for select using (exists (select 1 from public.inspection_bookings b where b.id = booking_id));
revoke all on public.inspection_extra_homes from anon, authenticated;
grant select on public.inspection_extra_homes to authenticated;
grant all on public.inspection_extra_homes to service_role;

-- ───────────────────────────── Trip times ─────────────────────────────

-- The end of a trip: the first home plus p_extra more, with the drive between them.
create or replace function public.inspection_trip_end(p_start timestamptz, p_minutes int, p_extra int)
returns timestamptz language sql stable security definer set search_path = public as $$
  select p_start + make_interval(mins => p_minutes * (p_extra + 1) + p_extra * s.same_district_travel_minutes)
  from public.inspection_settings s where s.id
$$;

-- Is every home free at its own part of the trip?
create or replace function public.inspection_trip_is_free(p_property uuid, p_extra uuid[], p_start timestamptz, p_minutes int)
returns boolean language sql stable security definer set search_path = public as $$
  select bool_and(public.inspection_property_is_free(h.id, h.at, h.at + make_interval(mins => p_minutes)))
  from (
    select x.id, p_start + make_interval(mins => (x.n - 1)::int * (p_minutes + s.same_district_travel_minutes)) as at
    from unnest(p_property || coalesce(p_extra, '{}')) with ordinality x(id, n), public.inspection_settings s
    where s.id
  ) h
$$;

-- The versions without extra homes stay (older pages call them) and use these.
create or replace function public.inspection_available_slots(p_property uuid, p_type uuid, p_day date, p_extra uuid[])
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
  extra uuid[] := coalesce(p_extra, '{}');
  offered boolean := exists (select 1 from public.transport_categories where is_active);
begin
  select * into s from public.inspection_settings where id;
  select * into t from public.inspection_types where id = p_type and is_active;
  if not found then return; end if;
  select district_id into d from public.properties where id = p_property and status = 'published';
  if not found then return; end if;
  select * into oh from public.inspection_operating_hours where weekday = extract(dow from p_day)::smallint;
  if oh.opens_at is null or cardinality(extra) > 4 then return; end if;
  cur := (p_day + oh.opens_at) at time zone s.time_zone;
  fin := (p_day + oh.closes_at) at time zone s.time_zone;
  loop
    e := public.inspection_trip_end(cur, t.duration_minutes, cardinality(extra));
    exit when e > fin;
    if public.inspection_slot_problem(cur, e) is null
       and public.inspection_trip_is_free(p_property, extra, cur, t.duration_minutes)
       and public.inspection_pick_assistant(cur, e, t.prep_minutes, d) is not null then
      starts_at := cur;
      ends_at := e;
      transport_available := offered;
      return next;
    end if;
    cur := cur + make_interval(mins => s.slot_step_minutes);
  end loop;
end $$;

create or replace function public.inspection_available_slots(p_property uuid, p_type uuid, p_day date)
returns table (starts_at timestamptz, ends_at timestamptz, transport_available boolean)
language sql stable security definer set search_path = public as $$
  select * from public.inspection_available_slots(p_property, p_type, p_day, '{}'::uuid[])
$$;

create or replace function public.inspection_available_days(p_property uuid, p_type uuid, p_from date, p_days int, p_extra uuid[])
returns table (day date, slots int)
language sql stable security definer set search_path = public as $$
  select g::date, (select count(*)::int from public.inspection_available_slots(p_property, p_type, g::date, p_extra))
  from generate_series(p_from, p_from + least(greatest(p_days, 1), 62) - 1, interval '1 day') g
$$;

-- ───────────────────────────── Holding, reserving, moving ─────────────────────────────

-- As migration 33, for every home of the trip.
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
  extra uuid[];
  home uuid;
  i int := 0;
  h_start timestamptz;
  h_end timestamptz;
begin
  select * into b from public.inspection_bookings where id = p_booking;
  select * into t from public.inspection_types where id = b.inspection_type_id;
  select * into s from public.inspection_settings where id;
  select district_id into d from public.properties where id = b.property_id;
  select coalesce(array_agg(x.property_id order by x.position), '{}') into extra
  from public.inspection_extra_homes x where x.booking_id = b.id;
  e := public.inspection_trip_end(p_start, t.duration_minutes, cardinality(extra));

  if not public.inspection_trip_is_free(b.property_id, extra, p_start, t.duration_minutes) then return false; end if;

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

  -- The exclusion constraint is the final word: if a reservation still blocks
  -- this time (e.g. a hold that ran out but wasn't released), it's "taken".
  begin
    -- Each home is only blocked while the customer is there.
    foreach home in array b.property_id || extra loop
      h_start := p_start + make_interval(mins => i * (t.duration_minutes + s.same_district_travel_minutes));
      h_end := h_start + make_interval(mins => t.duration_minutes);
      if not coalesce(
          (select allow_group_inspections from public.inspection_property_rules where property_id = home),
          s.allow_group_inspections) then
        insert into public.inspection_reservations (booking_id, resource, resource_id, district_id, period, expires_at)
        values (b.id, 'property', home, d, tstzrange(h_start, h_end), p_expires);
      end if;
      update public.inspection_extra_homes set starts_at = h_start, ends_at = h_end
      where booking_id = b.id and property_id = home;
      i := i + 1;
    end loop;
    insert into public.inspection_reservations (booking_id, resource, resource_id, district_id, period, expires_at)
    values (b.id, 'assistant', a, d, tstzrange(p_start - make_interval(mins => t.prep_minutes), e), p_expires);
    if v is not null then
      insert into public.inspection_reservations (booking_id, resource, resource_id, district_id, period, expires_at)
      values (b.id, 'vehicle', v, d,
        tstzrange(p_start - make_interval(mins => s.transport_lead_minutes), e + make_interval(mins => s.transport_return_minutes)),
        p_expires);
    end if;
  exception when exclusion_violation then
    return false;
  end;

  update public.inspection_bookings
  set starts_at = p_start, ends_at = e, assistant_id = a, vehicle_id = v
  where id = b.id;
  return true;
end $$;

-- As migration 36, plus the extra homes. New errors: extra_homes_off,
-- too_many_homes, extra_home_unavailable.
drop function if exists public.hold_inspection(uuid, uuid, timestamptz, boolean, text, text, text, uuid, uuid, int);
create or replace function public.hold_inspection(
  p_property uuid, p_type uuid, p_starts_at timestamptz, p_needs_transport boolean,
  p_pickup text, p_contact_name text, p_contact_phone text, p_idempotency_key uuid,
  p_transport_category uuid default null, p_passengers int default null,
  p_extra_homes uuid[] default null)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  s public.inspection_settings;
  t public.inspection_types;
  cat public.transport_categories;
  riders int := coalesce(p_passengers, 1);
  transport boolean := coalesce(p_needs_transport, false);
  existing uuid;
  problem text;
  b uuid;
  expires timestamptz;
  email text;
  extra uuid[] := coalesce(p_extra_homes, '{}');
  extra_price int := 0;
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
  -- Nobody travels for a virtual inspection.
  if t.mode = 'virtual' then transport := false; end if;
  if not exists (select 1 from public.properties where id = p_property and status = 'published') then
    raise exception 'property_unavailable' using errcode = 'P0002';
  end if;
  if cardinality(extra) > 0 then
    if s.extra_homes_pricing = 'off' or t.mode <> 'physical' then
      raise exception 'extra_homes_off' using errcode = 'P0001';
    end if;
    if cardinality(extra) > s.max_homes - 1 then raise exception 'too_many_homes' using errcode = '22023'; end if;
    -- Different, published homes in the same district as the first one.
    if p_property = any (extra)
       or (select count(distinct x) from unnest(extra) x) <> cardinality(extra)
       or (select count(*) from public.properties p
           where p.id = any (extra) and p.status = 'published'
             and p.district_id = (select l.district_id from public.properties l where l.id = p_property)) <> cardinality(extra) then
      raise exception 'extra_home_unavailable' using errcode = 'P0001';
    end if;
    extra_price := cardinality(extra) * case s.extra_homes_pricing
      when 'full_fee' then t.price when 'extra_fee' then s.extra_home_price else 0 end;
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
      where is_active and seats >= riders order by sort_order, seats limit 1;
      if not found then raise exception 'transport_unavailable' using errcode = 'P0001'; end if;
    end if;
  end if;

  problem := public.inspection_slot_problem(p_starts_at, public.inspection_trip_end(p_starts_at, t.duration_minutes, cardinality(extra)));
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
    inspection_price, extra_homes_price, transport_price, payment_status, idempotency_key)
  values (
    p_property, uid, t.id, p_starts_at, public.inspection_trip_end(p_starts_at, t.duration_minutes, cardinality(extra)), 'held', expires,
    transport, case when transport then left(trim(p_pickup), 300) end, trim(p_contact_name), trim(p_contact_phone), email,
    t.price + extra_price, extra_price, case when transport then cat.price_naira else 0 end,
    (case when t.price + extra_price + (case when transport then cat.price_naira else 0 end) = 0 then 'not_required' else 'unpaid' end)::public.inspection_payment_status,
    p_idempotency_key)
  returning id into b;

  insert into public.inspection_extra_homes (booking_id, property_id, position, starts_at, ends_at)
  select b, x.id, x.n + 1, p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes)
  from unnest(extra) with ordinality x(id, n);  -- inspection_reserve sets each home's real time

  if transport then
    insert into public.transport_requests (booking_id, category_id, category_name, passengers, pickup_details, price_naira)
    values (b, cat.id, cat.name, riders, left(trim(p_pickup), 300), cat.price_naira);
  end if;

  if not public.inspection_reserve(b, p_starts_at, null, null, expires) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';
  end if;
  return b;
end $$;

-- As migration 33, for the whole trip.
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
  perform public.release_expired_inspection_holds();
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
  problem := public.inspection_slot_problem(p_new_start, public.inspection_trip_end(p_new_start, t.duration_minutes,
    (select count(*)::int from public.inspection_extra_homes x where x.booking_id = b.id)));
  if problem is not null and not (admin and problem in ('too_soon', 'too_far')) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = problem;
  end if;

  update public.inspection_reservations set is_active = false where booking_id = b.id and is_active;
  if not public.inspection_reserve(b.id, p_new_start, b.assistant_id, b.vehicle_id, null) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';  -- rolls the release back
  end if;
  update public.inspection_bookings set status = 'confirmed', needs_attention = null where id = b.id;
end $$;

-- ───────────────────────────── Start and End ─────────────────────────────

-- The team or the booking's assistant, from an hour before until 12 hours after.
create or replace function public.start_inspection(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  if not public.can_handle_transport(p_booking) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into b from public.inspection_bookings where id = p_booking for update;
  if b.status <> 'confirmed' or b.started_at is not null then raise exception 'cannot_change' using errcode = 'P0001'; end if;
  if now() < b.starts_at - interval '1 hour' then raise exception 'too_early' using errcode = 'P0001'; end if;
  if now() > b.ends_at + interval '12 hours' then raise exception 'too_late' using errcode = 'P0001'; end if;
  update public.inspection_bookings set started_at = now() where id = b.id;
  insert into public.inspection_booking_events (booking_id, actor_id, event) values (b.id, auth.uid(), 'started');
end $$;

create or replace function public.end_inspection(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  if not public.can_handle_transport(p_booking) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into b from public.inspection_bookings where id = p_booking for update;
  if b.status <> 'confirmed' or b.started_at is null then raise exception 'cannot_change' using errcode = 'P0001'; end if;
  update public.inspection_bookings set ended_at = now(), status = 'completed' where id = b.id;
  insert into public.inspection_booking_events (booking_id, actor_id, event) values (b.id, auth.uid(), 'ended');
end $$;

-- Once it has started, the customer can't cancel or move it; if the team gives
-- it a new time, it hasn't started any more.
create or replace function public.inspection_booking_progress()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.started_at is not null and old.status = 'confirmed' and not public.is_platform_admin() then
    if new.status = 'cancelled' then raise exception 'cannot_cancel' using errcode = 'P0001'; end if;
    if new.starts_at is distinct from old.starts_at then raise exception 'cannot_reschedule' using errcode = 'P0001'; end if;
  end if;
  if new.starts_at is distinct from old.starts_at then new.started_at := null; end if;
  return new;
end $$;
drop trigger if exists inspection_booking_b_progress on public.inspection_bookings;
create trigger inspection_booking_b_progress before update of status, starts_at on public.inspection_bookings
  for each row execute function public.inspection_booking_progress();

-- ───────────────────────────── Ratings ─────────────────────────────

create table if not exists public.inspection_ratings (
  booking_id uuid primary key references public.inspection_bookings (id) on delete cascade,
  assistant_id uuid references public.inspection_assistants (id) on delete set null,
  customer_id uuid not null references auth.users (id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text check (char_length(comment) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists inspection_ratings_assistant_idx on public.inspection_ratings (assistant_id, created_at desc);
create index if not exists inspection_ratings_customer_idx on public.inspection_ratings (customer_id);

alter table public.inspection_ratings enable row level security;
-- The rated assistant can't read it.
drop policy if exists "Team and author read ratings" on public.inspection_ratings;
create policy "Team and author read ratings" on public.inspection_ratings
  for select using (customer_id = (select auth.uid()) or public.is_platform_admin());
revoke all on public.inspection_ratings from anon, authenticated;
grant select on public.inspection_ratings to authenticated;
grant all on public.inspection_ratings to service_role;

create or replace function public.rate_inspection(p_booking uuid, p_stars int, p_comment text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  select * into b from public.inspection_bookings where id = p_booking;
  if not found or b.customer_id is distinct from auth.uid() then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status <> 'completed' or b.assistant_id is null
     or exists (select 1 from public.inspection_assistants a where a.id = b.assistant_id and a.user_id = b.customer_id) then
    raise exception 'cannot_rate' using errcode = 'P0001';
  end if;
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'invalid_details' using errcode = '22023'; end if;
  insert into public.inspection_ratings (booking_id, assistant_id, customer_id, stars, comment)
  values (b.id, b.assistant_id, b.customer_id, p_stars, left(nullif(trim(p_comment), ''), 500))
  on conflict (booking_id) do nothing;
  if not found then raise exception 'already_rated' using errcode = 'P0001'; end if;
end $$;

-- ───────────────────────────── Listings' organizations, notices, safeguards ─────────────────────────────

-- As migration 25, with every home of a trip.
create or replace function public.organization_inspections(p_org uuid)
returns table (
  reference text, property_title text, property_slug text, inspection_type text,
  starts_at timestamptz, ends_at timestamptz, status public.inspection_status)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_org_member(p_org) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query
  select b.reference, p.title, p.slug, t.name, h.starts_at, h.ends_at, b.status
  from public.inspection_bookings b
  -- Every home of the trip, each at its own time.
  cross join lateral (
    select b.property_id, b.starts_at, b.starts_at + make_interval(mins => coalesce(
      (select it.duration_minutes from public.inspection_types it where it.id = b.inspection_type_id), 45)) as ends_at
    where exists (select 1 from public.inspection_extra_homes x where x.booking_id = b.id)
    union all
    select b.property_id, b.starts_at, b.ends_at
    where not exists (select 1 from public.inspection_extra_homes x where x.booking_id = b.id)
    union all
    select x.property_id, x.starts_at, x.ends_at from public.inspection_extra_homes x where x.booking_id = b.id
  ) h
  join public.properties p on p.id = h.property_id
  left join public.inspection_types t on t.id = b.inspection_type_id
  where p.organization_id = p_org
    and b.status in ('confirmed', 'completed', 'no_show')
    and b.starts_at >= now() - interval '30 days'
  order by h.starts_at
  limit 200;
end $$;

-- As migration 23, naming the whole trip and asking for a rating at the end.
create or replace function public.notify_inspection_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  title text;
  trip text;     -- the first home and how many more, for the customer and the assistant
  agent text;
  more int;
  x record;
  org uuid;
  assistant_user uuid;
  old_assistant_user uuid;
  link text := '/dashboard/inspections/' || new.id;
  at_text text := public.notification_when(new.starts_at);
begin
  select p.title, p.organization_id into title, org from public.properties p where p.id = new.property_id;
  select user_id, name into assistant_user, agent from public.inspection_assistants where id = new.assistant_id;
  select count(*) into more from public.inspection_extra_homes h where h.booking_id = new.id;
  trip := title || case when more = 0 then '' when more = 1 then ' and 1 more home' else ' and ' || more || ' more homes' end;

  -- The other homes' organizations hear about their own listing and time only.
  if more > 0 and ((new.status = 'confirmed' and (old.status is distinct from 'confirmed' or new.starts_at is distinct from old.starts_at))
                   or (new.status = 'cancelled' and old.status = 'confirmed')) then
    for x in select p.title, p.organization_id, public.notification_when(h.starts_at) as at
             from public.inspection_extra_homes h join public.properties p on p.id = h.property_id
             where h.booking_id = new.id order by h.position loop
      if new.status = 'cancelled' then
        perform public.notify_organization(x.organization_id, 'inspection_cancelled', 'Inspection cancelled',
          'The inspection of ' || x.title || ' on ' || x.at || ' was cancelled.', '/dashboard', 'inspection', new.id);
      elsif old.status = 'confirmed' then
        perform public.notify_organization(x.organization_id, 'inspection_moved', 'Inspection moved',
          'The inspection of ' || x.title || ' is now on ' || x.at || '.', '/dashboard', 'inspection', new.id);
      else
        perform public.notify_organization(x.organization_id, 'inspection_booked', 'Inspection booked',
          'An OCHWORLD assistant will show ' || x.title || ' on ' || x.at || '.', '/dashboard', 'inspection', new.id);
      end if;
    end loop;
  end if;

  -- Finished: ask the customer to rate the agent.
  if new.status = 'completed' and old.status is distinct from 'completed' and agent is not null then
    perform public.notify(new.customer_id, 'inspection_completed', 'How was your inspection?',
      'Rate ' || agent || ', who showed you ' || coalesce(trip, 'the property') || '. Only the OCHWORLD team sees your rating.',
      link, 'inspection', new.id);
  end if;

  -- Confirmed (paid, free, pay-later, or a paid booking given a new time).
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    perform public.notify(new.customer_id, 'inspection_confirmed', 'Inspection confirmed',
      'Your inspection of ' || coalesce(trip, 'the property') || ' is confirmed for ' || at_text || '.', link, 'inspection', new.id);
    perform public.notify(assistant_user, 'inspection_assigned', 'New inspection: ' || at_text,
      coalesce(trip, 'A property') || '. Open OCHWORLD for the customer and pickup details.', '/dashboard/assignments', 'inspection', new.id);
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
        'Your inspection of ' || coalesce(trip, 'the property') || ' on ' || at_text || ' was cancelled.'
        || case when new.payment_status = 'refund_due' then ' You''ll be refunded.' else '' end, link, 'inspection', new.id);
    end if;
    if old.status = 'confirmed' then
      perform public.notify(assistant_user, 'inspection_cancelled', 'Inspection cancelled: ' || at_text,
        coalesce(trip, 'A property') || ' is no longer booked.', '/dashboard/assignments', 'inspection', new.id);
      perform public.notify_organization(org, 'inspection_cancelled', 'Inspection cancelled',
        'The inspection of ' || coalesce(title, 'your listing') || ' on ' || at_text || ' was cancelled.', '/dashboard', 'inspection', new.id);
    end if;
    return new;
  end if;

  if new.status = 'confirmed' and old.status = 'confirmed' and new.starts_at is distinct from old.starts_at then
    perform public.notify(new.customer_id, 'inspection_moved', 'Inspection moved',
      'Your inspection of ' || coalesce(trip, 'the property') || ' is now on ' || at_text || '.', link, 'inspection', new.id);
    if new.assistant_id is not distinct from old.assistant_id then
      perform public.notify(assistant_user, 'inspection_moved', 'Inspection moved to ' || at_text,
        coalesce(trip, 'A property') || ' (was ' || public.notification_when(old.starts_at) || ').', '/dashboard/assignments', 'inspection', new.id);
    end if;
    perform public.notify_organization(org, 'inspection_moved', 'Inspection moved',
      'The inspection of ' || coalesce(title, 'your listing') || ' is now on ' || at_text || '.', '/dashboard', 'inspection', new.id);
  end if;

  if new.status = 'confirmed' and old.status = 'confirmed' and new.assistant_id is distinct from old.assistant_id then
    select user_id into old_assistant_user from public.inspection_assistants where id = old.assistant_id;
    perform public.notify(assistant_user, 'inspection_assigned', 'New inspection: ' || at_text,
      coalesce(trip, 'A property') || '. Open OCHWORLD for the customer and pickup details.', '/dashboard/assignments', 'inspection', new.id);
    perform public.notify(old_assistant_user, 'inspection_unassigned', 'Inspection reassigned',
      coalesce(trip, 'A property') || ' on ' || at_text || ' was given to another assistant.', '/dashboard/assignments', 'inspection', new.id);
  end if;

  if new.needs_attention is not null and new.needs_attention is distinct from old.needs_attention then
    perform public.notify_platform_team('inspection_attention', 'Booking needs attention',
      'Booking ' || new.reference || ': ' || replace(new.needs_attention, '_', ' ') || '.', link, 'inspection', new.id);
  end if;
  return new;
end $$;

-- As migration 37, counting the extra homes too.
create or replace function public.properties_guard_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.inspection_bookings b
    where (b.property_id = old.id
           or exists (select 1 from public.inspection_extra_homes x where x.booking_id = b.id and x.property_id = old.id))
      and (b.payment_status in ('pending', 'paid', 'refund_due', 'refunded')
           or (b.status = 'confirmed' and b.ends_at > now())
           or (b.status = 'held' and b.hold_expires_at > now())
           or exists (select 1 from public.inspection_payments p where p.booking_id = b.id))
  ) then
    raise exception 'listing_has_inspections' using errcode = 'OCH03';
  end if;
  if exists (
    select 1 from public.ad_campaigns c
    where c.property_id = old.id
      and (c.paid_at is not null or exists (select 1 from public.ad_payments p where p.campaign_id = c.id))
  ) then
    raise exception 'listing_has_paid_ads' using errcode = 'OCH03';
  end if;
  return old;
end $$;

create or replace function public.properties_flag_withdrawn()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'published' and new.status <> 'published' then
    update public.inspection_bookings b set needs_attention = 'listing_withdrawn'
    where (b.property_id = new.id
           or exists (select 1 from public.inspection_extra_homes x where x.booking_id = b.id and x.property_id = new.id))
      and status = 'confirmed' and starts_at > now() and needs_attention is null;
  elsif old.status <> 'published' and new.status = 'published' then
    -- Cleared only when every home of the trip is back.
    update public.inspection_bookings b set needs_attention = null
    where needs_attention = 'listing_withdrawn'
      and (b.property_id = new.id
           or exists (select 1 from public.inspection_extra_homes x where x.booking_id = b.id and x.property_id = new.id))
      and not exists (
        select 1 from public.properties p
        where p.status <> 'published'
          and (p.id = b.property_id or p.id in (select x.property_id from public.inspection_extra_homes x where x.booking_id = b.id)));
  end if;
  return null;
end $$;

create or replace function public.inspection_booking_flag_withdrawn()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'confirmed' and old.status <> 'confirmed' and new.needs_attention is null
     and exists (select 1 from public.properties p where p.status <> 'published'
       and (p.id = new.property_id or p.id in (select x.property_id from public.inspection_extra_homes x where x.booking_id = new.id))) then
    new.needs_attention := 'listing_withdrawn';
  end if;
  return new;
end $$;

-- ───────────────────────────── Who may call what ─────────────────────────────

revoke all on function public.inspection_trip_end(timestamptz, int, int) from public, anon, authenticated;
revoke all on function public.inspection_trip_is_free(uuid, uuid[], timestamptz, int) from public, anon, authenticated;
revoke all on function public.inspection_booking_progress() from public, anon, authenticated;
revoke all on function public.inspection_available_slots(uuid, uuid, date, uuid[]) from public;
revoke all on function public.inspection_available_days(uuid, uuid, date, int, uuid[]) from public;
grant execute on function public.inspection_available_slots(uuid, uuid, date, uuid[]) to anon, authenticated;
grant execute on function public.inspection_available_days(uuid, uuid, date, int, uuid[]) to anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.hold_inspection(uuid, uuid, timestamptz, boolean, text, text, text, uuid, uuid, int, uuid[])',
    'public.start_inspection(uuid)',
    'public.end_inspection(uuid)',
    'public.rate_inspection(uuid, int, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
