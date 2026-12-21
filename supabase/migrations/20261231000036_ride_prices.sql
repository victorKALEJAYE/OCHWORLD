-- Migration 36: rides have their own price again (owner, 21 Dec 2026).
--
-- Each ride option (Regular = motorcycle, Comfort = car) carries a price set by
-- the OCHWORLD team (platform admins, /dashboard/transport). The customer pays
-- the inspection fee plus the chosen ride's price; own transport adds nothing.
-- The rides are OCHWORLD's own, not a ride-hailing company's.
--
-- Migration 31 forced every ride price to 0; this lifts that rule and gives the
-- two rides starting prices the owner chose (Regular 4,200, Comfort 5,800),
-- only where they are still 0, so a price the team has set is never overwritten.
-- Bookings keep the price they were made with (inspection_bookings.transport_price,
-- transport_requests.price_naira); total_price already adds the two, and the
-- payment, refund and "ride unavailable" paths from migration 22 already handle
-- a ride with a price. Safe to run twice.

alter table public.transport_categories drop constraint if exists transport_categories_included;

update public.transport_categories set price_naira = 4200 where name = 'Regular' and price_naira = 0;
update public.transport_categories set price_naira = 5800 where name = 'Comfort' and price_naira = 0;

-- Same as migration 31, except the chosen ride's price is charged and recorded.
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
    t.price, case when transport then cat.price_naira else 0 end,
    (case when t.price + (case when transport then cat.price_naira else 0 end) = 0 then 'not_required' else 'unpaid' end)::public.inspection_payment_status,
    p_idempotency_key)
  returning id into b;

  if transport then
    insert into public.transport_requests (booking_id, category_id, category_name, passengers, pickup_details, price_naira)
    values (b, cat.id, cat.name, riders, left(trim(p_pickup), 300), cat.price_naira);
  end if;

  if not public.inspection_reserve(b, p_starts_at, null, null, expires) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';
  end if;
  return b;
end $$;
