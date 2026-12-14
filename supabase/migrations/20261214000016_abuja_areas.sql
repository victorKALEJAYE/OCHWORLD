-- Migration 16: Abuja areas for location-aware discovery (architecture Phase 2).
-- Adds the areas missing from the original 25 (satellite towns and the airport
-- corridor), and gives every area a kind, common alternative spellings and an
-- approximate centre. Travel times between areas are added by a separate,
-- generated migration (scripts/travel-times.mjs, Google Routes API).
-- Source list: supabase/data/abuja-areas.json (a unit test keeps them in step).
-- Safe to run twice.

-- ---------------------------------------------------------------------------
-- New columns
-- ---------------------------------------------------------------------------
alter table public.districts add column if not exists kind text not null default 'district';
alter table public.districts add column if not exists aliases text[] not null default '{}';
alter table public.districts add column if not exists lat numeric(7, 5);
alter table public.districts add column if not exists lng numeric(8, 5);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'districts_kind_check') then
    alter table public.districts add constraint districts_kind_check
      check (kind in ('district', 'satellite_town', 'corridor'));
  end if;
  -- Centres must fall inside the Federal Capital Territory (roughly).
  if not exists (select 1 from pg_constraint where conname = 'districts_centre_check') then
    alter table public.districts add constraint districts_centre_check
      check ((lat is null) = (lng is null) and (lat is null or (lat between 8.3 and 9.6 and lng between 6.7 and 7.9)));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- New areas
-- ---------------------------------------------------------------------------
insert into public.districts (name, slug) values
  ('Airport Road', 'airport-road'),
  ('Dutse', 'dutse'),
  ('Gwagwalada', 'gwagwalada'),
  ('Idu', 'idu'),
  ('Karu', 'karu'),
  ('Kuje', 'kuje'),
  ('Mpape', 'mpape'),
  ('Nyanya', 'nyanya')
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- Kind, aliases and centre for every area. A centre already set (for example
-- by the maps script) is kept: only empty centres are filled here.
-- ---------------------------------------------------------------------------
update public.districts d
set kind = v.kind,
    aliases = v.aliases,
    lat = coalesce(d.lat, v.lat),
    lng = coalesce(d.lng, v.lng)
from (values
  ('airport-road', 'corridor', array['Airport Rd']::text[], null, null),
  ('apo', 'district', '{}'::text[], 8.995, 7.495),
  ('asokoro', 'district', '{}'::text[], 9.043, 7.524),
  ('central-business-district', 'district', array['CBD', 'Central Area']::text[], 9.056, 7.49),
  ('dawaki', 'satellite_town', '{}'::text[], 9.135, 7.43),
  ('durumi', 'district', '{}'::text[], 9.025, 7.45),
  ('dutse', 'satellite_town', array['Dutse Alhaji']::text[], null, null),
  ('galadimawa', 'district', '{}'::text[], 8.99, 7.43),
  ('garki', 'district', array['Garki 2', 'Garki II']::text[], 9.033, 7.488),
  ('gudu', 'district', '{}'::text[], 9.01, 7.475),
  ('guzape', 'district', '{}'::text[], 9.017, 7.505),
  ('gwagwalada', 'satellite_town', '{}'::text[], null, null),
  ('gwarinpa', 'district', array['Gwarimpa']::text[], 9.11, 7.4),
  ('idu', 'district', array['Idu Industrial']::text[], null, null),
  ('jabi', 'district', '{}'::text[], 9.067, 7.427),
  ('jahi', 'district', '{}'::text[], 9.095, 7.44),
  ('kado', 'district', '{}'::text[], 9.085, 7.435),
  ('karsana', 'district', '{}'::text[], 9.165, 7.38),
  ('karu', 'satellite_town', array['Karu Site']::text[], null, null),
  ('katampe', 'district', array['Katampe Extension']::text[], 9.12, 7.46),
  ('kubwa', 'satellite_town', '{}'::text[], 9.155, 7.322),
  ('kuje', 'satellite_town', '{}'::text[], null, null),
  ('life-camp', 'district', array['Lifecamp']::text[], 9.08, 7.4),
  ('lokogoma', 'district', '{}'::text[], 8.978, 7.46),
  ('lugbe', 'district', '{}'::text[], 8.975, 7.38),
  ('mabushi', 'district', '{}'::text[], 9.08, 7.45),
  ('maitama', 'district', '{}'::text[], 9.089, 7.493),
  ('mpape', 'satellite_town', '{}'::text[], null, null),
  ('nyanya', 'satellite_town', '{}'::text[], null, null),
  ('utako', 'district', '{}'::text[], 9.07, 7.44),
  ('wuse', 'district', '{}'::text[], 9.065, 7.475),
  ('wuse-ii', 'district', array['Wuse 2']::text[], 9.079, 7.47),
  ('wuye', 'district', '{}'::text[], 9.055, 7.44)
) as v (slug, kind, aliases, lat, lng)
where d.slug = v.slug;

-- ---------------------------------------------------------------------------
-- Travel times: typical car minutes off-peak (minutes, used by the booking
-- engine) and at the morning peak, and where each row came from. Rows typed in
-- by the team ('manual') are never overwritten by the maps script.
-- ---------------------------------------------------------------------------
alter table public.inspection_travel_times add column if not exists peak_minutes int;
alter table public.inspection_travel_times add column if not exists source text not null default 'manual';
alter table public.inspection_travel_times add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'inspection_travel_times_peak_check') then
    alter table public.inspection_travel_times add constraint inspection_travel_times_peak_check
      check (peak_minutes is null or peak_minutes between 0 and 480);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'inspection_travel_times_source_check') then
    alter table public.inspection_travel_times add constraint inspection_travel_times_source_check
      check (source in ('manual', 'maps'));
  end if;
end $$;
