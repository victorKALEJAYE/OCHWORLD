-- Migration 29: listing pins on SnapMap (owner's choices, 16 Dec 2026:
-- approximate pins for the public; agents place the pin on a map, with a
-- suggestion from the address when a Google key is set).
--
-- * property_locations holds the exact point a listing's team placed. Only
--   people who may manage the listing (can_manage_property: the agency's
--   owners and admins, its agents within the migration 26 rules, platform
--   admins) can read or change it. Visitors never see it.
-- * properties.map_lat / map_lng is the public, approximate point: the exact
--   point moved 150 to 350 metres in a random direction. It is drawn once
--   when the pin is placed or moved and then kept, so reloading the map
--   never reveals the spot by averaging. Only the trigger below writes it.
-- Safe to run twice.

create table if not exists public.property_locations (
  property_id uuid primary key references public.properties (id) on delete cascade,
  -- Abuja and its satellite towns (the SnapMap bounds).
  lat double precision not null check (lat between 8.5 and 9.55),
  lng double precision not null check (lng between 6.75 and 7.9)
);

alter table public.properties
  add column if not exists map_lat double precision,
  add column if not exists map_lng double precision;

-- ───────────────────── The public point is written only here ─────────────────────

create or replace function public.properties_guard_map_point()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('ochworld.map_point_write', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      new.map_lat := null;
      new.map_lng := null;
    else
      new.map_lat := old.map_lat;
      new.map_lng := old.map_lng;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists properties_guard_map_point on public.properties;
create trigger properties_guard_map_point before insert or update on public.properties
  for each row execute function public.properties_guard_map_point();

create or replace function public.property_locations_blur()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  bearing double precision;
  metres double precision;
begin
  if tg_op = 'UPDATE' and new.lat = old.lat and new.lng = old.lng then
    return null;
  end if;

  perform set_config('ochworld.map_point_write', 'on', true);
  if tg_op = 'DELETE' then
    update public.properties set map_lat = null, map_lng = null where id = old.property_id;
  else
    bearing := random() * 2 * pi();
    metres := 150 + random() * 200;
    update public.properties
    set map_lat = new.lat + metres * cos(bearing) / 111320.0,
        map_lng = new.lng + metres * sin(bearing) / (111320.0 * cos(radians(new.lat)))
    where id = new.property_id;
  end if;
  perform set_config('ochworld.map_point_write', 'off', true);
  return null;
end $$;

drop trigger if exists property_locations_blur on public.property_locations;
create trigger property_locations_blur after insert or update or delete on public.property_locations
  for each row execute function public.property_locations_blur();

-- ───────────────────────────── Access ─────────────────────────────

alter table public.property_locations enable row level security;

drop policy if exists "Listing teams see the exact point" on public.property_locations;
create policy "Listing teams see the exact point" on public.property_locations for select to authenticated
  using (public.can_manage_property(property_id));
drop policy if exists "Listing teams place the pin" on public.property_locations;
create policy "Listing teams place the pin" on public.property_locations for insert to authenticated
  with check (public.can_manage_property(property_id));
drop policy if exists "Listing teams move the pin" on public.property_locations;
create policy "Listing teams move the pin" on public.property_locations for update to authenticated
  using (public.can_manage_property(property_id))
  with check (public.can_manage_property(property_id));
drop policy if exists "Listing teams remove the pin" on public.property_locations;
create policy "Listing teams remove the pin" on public.property_locations for delete to authenticated
  using (public.can_manage_property(property_id));

revoke all on public.property_locations from anon, authenticated;
grant select, insert, update, delete on public.property_locations to authenticated;
grant all on public.property_locations to service_role;

revoke all on function public.properties_guard_map_point() from public, anon, authenticated;
revoke all on function public.property_locations_blur() from public, anon, authenticated;

-- SnapMap reads published listings that have a pin.
create index if not exists properties_map_point_idx on public.properties (status) where map_lat is not null;
