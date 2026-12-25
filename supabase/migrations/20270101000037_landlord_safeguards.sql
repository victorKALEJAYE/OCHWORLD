-- Landlord safeguards (owner asked for a logic check, 25 Dec 2026).
--
-- 1. Deleting a listing removed its inspection bookings, payments and ads with
--    it (foreign keys cascade). A listing with an inspection still to come, or
--    with any payment on record, can no longer be deleted: archive it instead.
-- 2. bulk_set_listing_status() let an agent who is limited to their own
--    listings (migration 26) publish or hide the organization's other ones.
-- 3. When a listing is unpublished or archived while customers have confirmed
--    inspections, the OCHWORLD team is told ('listing_withdrawn').
-- Safe to run twice.

-- ───────────────────────────── 1. Deleting ─────────────────────────────

create or replace function public.properties_guard_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.inspection_bookings b
    where b.property_id = old.id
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
revoke all on function public.properties_guard_delete() from public, anon, authenticated;

drop trigger if exists properties_guard_delete on public.properties;
create trigger properties_guard_delete before delete on public.properties
  for each row execute function public.properties_guard_delete();

-- ───────────────────────────── 2. Bulk status ─────────────────────────────

create or replace function public.bulk_set_listing_status(property_ids uuid[], next_status public.listing_status)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  requested_count integer;
  matched_count integer;
  changed_count integer;
begin
  requested_count := coalesce(cardinality(property_ids), 0);
  if requested_count < 1 or requested_count > 200 then
    raise invalid_parameter_value using message = 'Select between 1 and 200 listings';
  end if;

  select count(distinct submitted.id) into matched_count
  from unnest(property_ids) as submitted(id);
  if matched_count <> requested_count then
    raise invalid_parameter_value using message = 'Duplicate listing ids are not allowed';
  end if;

  -- The same rule as editing one listing (migration 26).
  select count(*) into matched_count
  from public.properties p
  where p.id = any(property_ids)
    and public.can_work_on_listing(p.organization_id, p.id);
  if matched_count <> requested_count then
    raise insufficient_privilege using message = 'You must be able to edit every selected listing';
  end if;

  update public.properties p
  set status = next_status
  where p.id = any(property_ids);
  get diagnostics changed_count = row_count;
  return changed_count;
end;
$$;
revoke all on function public.bulk_set_listing_status(uuid[], public.listing_status) from public, anon;
grant execute on function public.bulk_set_listing_status(uuid[], public.listing_status) to authenticated;

-- ───────────────────────────── 3. Withdrawn listings ─────────────────────────────

create or replace function public.properties_flag_withdrawn()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'published' and new.status <> 'published' then
    update public.inspection_bookings set needs_attention = 'listing_withdrawn'
    where property_id = new.id and status = 'confirmed' and starts_at > now() and needs_attention is null;
  elsif old.status <> 'published' and new.status = 'published' then
    update public.inspection_bookings set needs_attention = null
    where property_id = new.id and needs_attention = 'listing_withdrawn';
  end if;
  return null;
end $$;
revoke all on function public.properties_flag_withdrawn() from public, anon, authenticated;

drop trigger if exists properties_flag_withdrawn on public.properties;
create trigger properties_flag_withdrawn after update of status on public.properties
  for each row execute function public.properties_flag_withdrawn();

-- A hold made before the listing was hidden can still be confirmed or paid:
-- flag it at that moment. (The name sorts before the history trigger.)
create or replace function public.inspection_booking_flag_withdrawn()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'confirmed' and old.status <> 'confirmed' and new.needs_attention is null
     and exists (select 1 from public.properties p where p.id = new.property_id and p.status <> 'published') then
    new.needs_attention := 'listing_withdrawn';
  end if;
  return new;
end $$;
revoke all on function public.inspection_booking_flag_withdrawn() from public, anon, authenticated;

drop trigger if exists inspection_booking_a_withdrawn on public.inspection_bookings;
create trigger inspection_booking_a_withdrawn before update of status on public.inspection_bookings
  for each row execute function public.inspection_booking_flag_withdrawn();
