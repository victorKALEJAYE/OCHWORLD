-- Migration 41: no second booking of the same home, and refund notices.
--
-- Owner, 28 Dec 2026:
--   * a customer can't book a home again while they still have a booking to
--     come that includes it (error 'already_booked'). Once that one is
--     cancelled or over, they can;
--   * cancelling a paid booking now tells the OCHWORLD team (before, the notice
--     was skipped), a late cancellation no longer promises a refund the team
--     still has to decide on, and the customer hears when the refund is made.
-- Safe to run twice. Same signatures, so the grants of migration 40 stay.

-- As migration 40, plus the check for an existing booking.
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
  -- One booking per home at a time: change or cancel the first one instead.
  if exists (
    select 1 from public.inspection_bookings o
    where o.customer_id = uid and o.ends_at > now()
      and (o.status = 'confirmed' or (o.status = 'expired' and o.payment_status = 'paid'))
      and (o.property_id = any (p_property || extra)
           or exists (select 1 from public.inspection_extra_homes x where x.booking_id = o.id and x.property_id = any (p_property || extra)))
  ) then
    raise exception 'already_booked' using errcode = 'P0001';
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

-- As migration 40, plus the refund notices.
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

  -- Cancelled after paying: the team has a refund to make or decide on.
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' and new.payment_status = 'refund_due' then
    perform public.notify_platform_team('inspection_refund',
      case when new.needs_attention = 'late_cancellation_refund_check' then 'Late cancellation: decide on the refund' else 'Refund to make' end,
      'Booking ' || new.reference || ' was cancelled after paying. Total: ' || to_char(new.total_price, 'FM999,999,999') || ' naira.',
      link, 'inspection', new.id);
  end if;
  if new.payment_status = 'refunded' and old.payment_status = 'refund_due' then
    perform public.notify(new.customer_id, 'inspection_refunded', 'Refund sent',
      'Your refund for booking ' || new.reference || ' has been made. Your bank may take a few days to show it.', link, 'inspection', new.id);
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
        || case
             when new.needs_attention = 'late_cancellation_refund_check' then ' The OCHWORLD team will review your refund.'
             when new.payment_status = 'refund_due' then ' You''ll be refunded.' else '' end, link, 'inspection', new.id);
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
