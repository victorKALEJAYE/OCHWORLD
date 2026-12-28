-- Migration 44: the booking map (owner, 29 Dec 2026).
--
-- * inspection_exact_locations(): the exact pin of each home on a booking, only
--   for the customer and the assistant of a confirmed physical inspection (and
--   the OCHWORLD team), until 12 hours after it ends. Everyone else keeps the
--   approximate point; property_locations itself stays closed to them.
-- * inspection_pickups: the pickup spot a customer chose on the map, for the
--   customer, the booking's assistant and the team. Written only by
--   set_inspection_pickup(), and deleted once the inspection is over or off.
-- Safe to run twice.

create or replace function public.inspection_exact_locations(p_booking uuid)
returns table (property_id uuid, lat double precision, lng double precision)
language sql stable security definer set search_path = public as $$
  select l.property_id, l.lat, l.lng
  from public.inspection_bookings b
  join public.inspection_types t on t.id = b.inspection_type_id and t.mode = 'physical'
  join public.property_locations l
    on l.property_id = b.property_id
    or l.property_id in (select x.property_id from public.inspection_extra_homes x where x.booking_id = b.id)
  where b.id = p_booking
    and b.status = 'confirmed'
    and now() < b.ends_at + interval '12 hours'
    and (b.customer_id = (select auth.uid()) or public.can_handle_transport(b.id))
$$;
revoke all on function public.inspection_exact_locations(uuid) from public, anon;
grant execute on function public.inspection_exact_locations(uuid) to authenticated;

create table if not exists public.inspection_pickups (
  booking_id uuid primary key references public.inspection_bookings (id) on delete cascade,
  -- Abuja and its satellite towns, as for listing pins.
  lat double precision not null check (lat between 8.5 and 9.55),
  lng double precision not null check (lng between 6.75 and 7.9)
);
alter table public.inspection_pickups enable row level security;
drop policy if exists "Customer, assistant and team see the pickup spot" on public.inspection_pickups;
create policy "Customer, assistant and team see the pickup spot" on public.inspection_pickups
  for select to authenticated using (
    exists (select 1 from public.inspection_bookings b where b.id = booking_id and b.customer_id = (select auth.uid()))
    or public.can_handle_transport(booking_id)
  );
revoke all on public.inspection_pickups from anon, authenticated;
grant select on public.inspection_pickups to authenticated;
grant all on public.inspection_pickups to service_role;

create or replace function public.set_inspection_pickup(p_booking uuid, p_lat double precision, p_lng double precision)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform 1 from public.inspection_bookings b
  where b.id = p_booking and b.customer_id = (select auth.uid())
    and b.needs_transport and b.status in ('held', 'confirmed') and b.starts_at > now()
  for update;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.inspection_pickups (booking_id, lat, lng) values (p_booking, p_lat, p_lng)
  on conflict (booking_id) do update set lat = excluded.lat, lng = excluded.lng;
end $$;
revoke all on function public.set_inspection_pickup(uuid, double precision, double precision) from public, anon;
grant execute on function public.set_inspection_pickup(uuid, double precision, double precision) to authenticated;

create or replace function public.forget_inspection_pickup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.inspection_pickups where booking_id = new.id;
  return null;
end $$;
revoke all on function public.forget_inspection_pickup() from public, anon, authenticated;
drop trigger if exists inspection_booking_forget_pickup on public.inspection_bookings;
create trigger inspection_booking_forget_pickup after update of status on public.inspection_bookings
  for each row when (new.status not in ('held', 'confirmed')) execute function public.forget_inspection_pickup();
