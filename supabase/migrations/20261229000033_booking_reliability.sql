-- Booking reliability (owner's brief, 18 Dec 2026). The booking engine from
-- migrations 13-31 already serialises every change with one advisory lock,
-- blocks overlapping live reservations with an exclusion constraint, expires
-- holds, ignores repeated submissions (idempotency key) and repeated payment
-- notices (unique reference), and handles late payments. This closes the gaps
-- found in the audit:
--
-- 1. A hold that had run out but was not released yet still counts for the
--    exclusion constraint, so moving a booking, changing its assistant or a
--    late payment onto that time raised a raw constraint error. Those paths now
--    release run-out holds first, and inspection_reserve treats a constraint
--    clash as "taken" (false) instead of an error.
-- 2. Drivers: the same driver (by phone number) can no longer be given two
--    trips whose times overlap. Enforced by an exclusion constraint, so it
--    holds under any race.
-- 3. History: cancellation reasons and "needs attention" flags are now
--    recorded in inspection_booking_events too.
--
-- Safe to run twice.

-- ───────────────────────────── 1. Run-out holds ─────────────────────────────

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

  -- The exclusion constraint is the final word: if a reservation still blocks
  -- this time (e.g. a hold that ran out but wasn't released), it's "taken".
  begin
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
  exception when exclusion_violation then
    return false;
  end;

  update public.inspection_bookings
  set starts_at = p_start, ends_at = e, assistant_id = a, vehicle_id = v
  where id = b.id;
  return true;
end $$;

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

create or replace function public.assign_inspection_resources(p_booking uuid, p_assistant uuid, p_vehicle uuid default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform public.inspection_lock();
  perform public.release_expired_inspection_holds();
  select * into b from public.inspection_bookings where id = p_booking for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status not in ('held', 'confirmed') then raise exception 'cannot_change' using errcode = 'P0001'; end if;
  update public.inspection_reservations set is_active = false where booking_id = b.id and is_active;
  if not public.inspection_reserve(b.id, b.starts_at, p_assistant, coalesce(p_vehicle, b.vehicle_id),
       case when b.status = 'held' then b.hold_expires_at end, true) then
    raise exception 'resource_unavailable' using errcode = 'P0001';
  end if;
end $$;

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
  -- Run-out holds (this one included) let go first, so a late payment is judged on what is really free.
  perform public.release_expired_inspection_holds();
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

-- ───────────────────────────── 2. Drivers ─────────────────────────────

-- Who drives (phone digits) and when the trip runs, kept while it is arranged.
alter table public.transport_requests add column if not exists driver_key text;
alter table public.transport_requests add column if not exists trip_period tstzrange;
do $$ begin
  alter table public.transport_requests
    add constraint transport_requests_driver_no_overlap
    exclude using gist (driver_key with =, trip_period with &&)
    where (driver_key is not null and trip_period is not null and status in ('arranged', 'en_route'));
exception when duplicate_object or duplicate_table then null; end $$;

create or replace function public.arrange_transport(
  p_request uuid, p_driver_name text, p_driver_phone text, p_vehicle text default null, p_note text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  r public.transport_requests;
  b public.inspection_bookings;
  s public.inspection_settings;
  driver text;
  trip tstzrange;
begin
  perform public.inspection_lock();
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

  -- The same driver, however the number is typed: the last 10 digits.
  driver := right(regexp_replace(p_driver_phone, '\D', '', 'g'), 10);
  select * into s from public.inspection_settings where id;
  trip := tstzrange(b.starts_at - make_interval(mins => s.transport_lead_minutes),
                    b.ends_at + make_interval(mins => s.transport_return_minutes));

  begin
    update public.transport_requests
    set status = 'arranged', driver_name = left(trim(p_driver_name), 100), driver_phone = left(trim(p_driver_phone), 20),
        vehicle_details = left(nullif(trim(p_vehicle), ''), 120), note = left(nullif(trim(p_note), ''), 300),
        arranged_by = (select auth.uid()), arranged_at = now(),
        driver_key = nullif(driver, ''), trip_period = trip
    where id = r.id;
  exception when exclusion_violation then
    raise exception 'driver_busy' using errcode = 'P0001';
  end;
  insert into public.inspection_booking_events (booking_id, actor_id, event, details)
  values (r.booking_id, (select auth.uid()), 'transport', jsonb_build_object('from', r.status, 'to', 'arranged'));
end $$;

-- ───────────────────────────── 3. History ─────────────────────────────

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
    values (new.id, auth.uid(), 'status', jsonb_strip_nulls(jsonb_build_object('from', old.status, 'to', new.status,
      'reason', case when new.status = 'cancelled' then new.cancel_reason end)));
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
  if new.needs_attention is distinct from old.needs_attention then
    insert into public.inspection_booking_events (booking_id, actor_id, event, details)
    values (new.id, auth.uid(), 'attention', jsonb_build_object('from', old.needs_attention, 'to', new.needs_attention));
  end if;
  return new;
end $$;
