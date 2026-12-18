-- Migration 31: physical and virtual inspections, rides included in the fee.
--
-- Owner's choices (18 Dec 2026):
--   * only two inspection types: Physical (the customer visits) and Virtual
--     (a live video call with an OCHWORLD property assistant at the booked time);
--     Land inspection is no longer offered (kept, inactive, for old bookings);
--   * the inspection fee is set by the OCHWORLD team (platform admins) and covers
--     the ride: the customer never pays a separate transport fare;
--   * two ride options for physical inspections: Regular (motorcycle) and Comfort
--     (car). The choice is still recorded in transport_requests so the team can
--     arrange the vehicle and driver;
--   * virtual inspections never have a ride.
--
-- Old bookings keep their snapshot prices (inspection_price, transport_price).
-- Safe to run twice.

-- ───────────────────────────── Inspection types ─────────────────────────────

alter table public.inspection_types
  add column if not exists mode text not null default 'physical';
do $$ begin
  alter table public.inspection_types add constraint inspection_types_mode_check check (mode in ('physical', 'virtual'));
exception when duplicate_object then null; end $$;

-- The old "Standard inspection" becomes Physical (same row, so past bookings stay linked).
update public.inspection_types
set name = 'Physical inspection',
    description = 'Visit the property with an OCHWORLD property assistant.',
    mode = 'physical'
where slug = 'standard' and name = 'Standard inspection';

-- Land inspections are no longer offered.
update public.inspection_types set is_active = false where slug = 'land';

insert into public.inspection_types (slug, name, description, duration_minutes, prep_minutes, price, sort_order, mode)
select 'virtual', 'Virtual inspection',
       'A live video call: an OCHWORLD property assistant walks you through the property at the booked time.',
       30, 10, coalesce((select price from public.inspection_types where slug = 'standard'), 10000), 2, 'virtual'
where not exists (select 1 from public.inspection_types where slug = 'virtual');

-- ───────────────────────────── Ride options ─────────────────────────────

alter table public.transport_categories
  add column if not exists vehicle text not null default 'car';
do $$ begin
  alter table public.transport_categories add constraint transport_categories_vehicle_check check (vehicle in ('motorcycle', 'car'));
exception when duplicate_object then null; end $$;

-- The first type ("Car") becomes Comfort; any other old type is retired.
update public.transport_categories
set name = 'Comfort', vehicle = 'car', description = 'Air-conditioned car, up to 4 people', seats = 4, sort_order = 2
where name = 'Car';
insert into public.transport_categories (name, description, seats, price_naira, sort_order, vehicle)
select 'Regular', 'Motorcycle, for one person', 1, 0, 1, 'motorcycle'
where not exists (select 1 from public.transport_categories where name = 'Regular');
insert into public.transport_categories (name, description, seats, price_naira, sort_order, vehicle)
select 'Comfort', 'Air-conditioned car, up to 4 people', 4, 0, 2, 'car'
where not exists (select 1 from public.transport_categories where name = 'Comfort');
update public.transport_categories set is_active = false where name not in ('Regular', 'Comfort');

-- Rides are part of the inspection fee: no ride type can carry a price.
update public.transport_categories set price_naira = 0 where price_naira <> 0;
do $$ begin
  alter table public.transport_categories add constraint transport_categories_included check (price_naira = 0);
exception when duplicate_object then null; end $$;

-- ───────────────────────────── Holding a time ─────────────────────────────

-- Same as migration 22, except: a virtual type never has a ride, and the ride
-- is never charged (fare 0). The price comes only from inspection_types.
-- Errors (message): sign_in_required, unknown_inspection_type, property_unavailable,
-- invalid_details, slot_unavailable (detail = reason), transport_unavailable (no type fits).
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
  -- Nobody travels for a virtual inspection.
  if t.mode = 'virtual' then transport := false; end if;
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
      where is_active and seats >= riders order by sort_order, seats limit 1;
      if not found then raise exception 'transport_unavailable' using errcode = 'P0001'; end if;
    end if;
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
    t.price, 0,
    (case when t.price = 0 then 'not_required' else 'unpaid' end)::public.inspection_payment_status,
    p_idempotency_key)
  returning id into b;

  if transport then
    insert into public.transport_requests (booking_id, category_id, category_name, passengers, pickup_details, price_naira)
    values (b, cat.id, cat.name, riders, left(trim(p_pickup), 300), 0);
  end if;

  if not public.inspection_reserve(b, p_starts_at, null, null, expires) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';
  end if;
  return b;
end $$;
