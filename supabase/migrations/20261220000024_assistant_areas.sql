-- Migration 24: assistant areas and assignment suggestions (Phase 9).
--
-- Owner's decision (14 Dec 2026): property assistants are OCHWORLD office
-- staff, each looking after particular areas. So:
-- * inspection_assistants.area_ids: the districts an assistant covers
--   (empty = no fixed areas, can go anywhere).
-- * The automatic pick at booking time prefers an assistant who covers the
--   property's area, then one with no fixed areas, then anyone free. A
--   booking is never refused just because the area's assistant is busy.
-- * Assistants can see every booking in their areas (not only their own),
--   with the customer's contact details: they are staff.
-- * inspection_assistant_options(booking): for the OCHWORLD team, each active
--   assistant with whether they are free, cover the area, the drive from
--   their previous job and how busy their day is. src/algorithms/assignment
--   ranks these and explains why; the team assigns with the existing
--   assign_inspection_resources(), which re-checks everything.
-- Safe to run twice.

alter table public.inspection_assistants
  add column if not exists area_ids smallint[] not null default '{}';
create index if not exists inspection_assistants_area_ids_idx on public.inspection_assistants using gin (area_ids);

-- How well an assistant fits an area: 2 covers it, 1 has no fixed areas, 0 covers other areas.
create or replace function public.inspection_area_fit(p_areas smallint[], p_district smallint)
returns int language sql immutable as $$
  select case when p_district = any (p_areas) then 2 when cardinality(p_areas) = 0 then 1 else 0 end
$$;

-- Same signature as before (migration 13): area fit now comes straight after
-- "keep the same assistant", then the least busy, then the nearest base.
create or replace function public.inspection_pick_assistant(
  p_start timestamptz, p_end timestamptz, p_prep int, p_district smallint, p_prefer uuid default null)
returns uuid language sql stable security definer set search_path = public as $$
  select a.id from public.inspection_assistants a
  where a.is_active and public.inspection_assistant_is_free(a.id, p_start, p_end, p_prep, p_district)
  order by (a.id = p_prefer) desc nulls last,
    public.inspection_area_fit(a.area_ids, p_district) desc,
    (select count(*) from public.inspection_reservations r
      where r.resource = 'assistant' and r.resource_id = a.id and r.is_active
        and (r.expires_at is null or r.expires_at > now())
        and r.period && tstzrange(p_start - interval '12 hours', p_end + interval '12 hours')),
    public.inspection_travel_minutes(a.base_district_id, p_district),
    a.name
  limit 1
$$;

-- True when the signed-in person is an active assistant covering this property's area.
create or replace function public.inspection_in_my_area(p_property uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.inspection_assistants a
    join public.properties p on p.id = p_property
    where a.user_id = auth.uid() and a.is_active and p.district_id = any (a.area_ids))
$$;

drop policy if exists "Assistants read bookings in their areas" on public.inspection_bookings;
create policy "Assistants read bookings in their areas" on public.inspection_bookings
  for select using (status in ('confirmed', 'completed', 'no_show') and public.inspection_in_my_area(property_id));

-- For the OCHWORLD team: every active assistant, measured against one booking.
create or replace function public.inspection_assistant_options(p_booking uuid)
returns table (
  assistant_id uuid, name text, is_current boolean, is_free boolean, area_fit int,
  from_district text, travel_minutes int, idle_minutes int, jobs_that_day int)
language plpgsql stable security definer set search_path = public as $$
declare
  b public.inspection_bookings;
  d smallint;
  prep int;
  tz text;
  day_start timestamptz;
  day_end timestamptz;
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into b from public.inspection_bookings where id = p_booking;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select p.district_id into d from public.properties p where p.id = b.property_id;
  select t.prep_minutes into prep from public.inspection_types t where t.id = b.inspection_type_id;
  select time_zone into tz from public.inspection_settings where id;
  day_start := date_trunc('day', b.starts_at at time zone tz) at time zone tz;
  day_end := day_start + interval '1 day';
  return query
  select a.id, a.name, a.id is not distinct from b.assistant_id,
    a.id is not distinct from b.assistant_id
      or public.inspection_assistant_is_free(a.id, b.starts_at, b.ends_at, coalesce(prep, 0), d),
    public.inspection_area_fit(a.area_ids, d),
    coalesce(prev.district_name, base.name),
    public.inspection_travel_minutes(coalesce(prev.district_id, a.base_district_id), d),
    case when prev.ends_at is null then null
         else greatest(0, (extract(epoch from (b.starts_at - prev.ends_at)) / 60)::int
                          - public.inspection_travel_minutes(prev.district_id, d)) end,
    (select count(*)::int from public.inspection_reservations r
      where r.resource = 'assistant' and r.resource_id = a.id and r.is_active and r.booking_id <> b.id
        and (r.expires_at is null or r.expires_at > now())
        and r.period && tstzrange(day_start, day_end))
  from public.inspection_assistants a
  left join public.districts base on base.id = a.base_district_id
  left join lateral (
    select r.district_id, upper(r.period) as ends_at, dd.name as district_name
    from public.inspection_reservations r
    left join public.districts dd on dd.id = r.district_id
    where r.resource = 'assistant' and r.resource_id = a.id and r.is_active and r.booking_id <> b.id
      and (r.expires_at is null or r.expires_at > now())
      and upper(r.period) <= b.starts_at and lower(r.period) >= day_start
    order by upper(r.period) desc
    limit 1
  ) prev on true
  where a.is_active
  order by a.name;
end $$;

revoke all on function public.inspection_area_fit(smallint[], smallint) from public, anon, authenticated;
revoke all on function public.inspection_pick_assistant(timestamptz, timestamptz, int, smallint, uuid) from public, anon, authenticated;
revoke all on function public.inspection_in_my_area(uuid) from public, anon;
grant execute on function public.inspection_in_my_area(uuid) to authenticated;
revoke all on function public.inspection_assistant_options(uuid) from public, anon;
grant execute on function public.inspection_assistant_options(uuid) to authenticated;
