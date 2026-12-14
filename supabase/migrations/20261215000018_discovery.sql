-- Migration 18: discovery engine (architecture Phase 3, proposal §5, ADR-0002).
-- 1. ranking_settings: the weights the ranking module uses, editable by
--    platform admins, versioned so results can be compared before and after.
-- 2. Travel times become readable by everyone: typical road minutes between
--    public areas are not private, and discovery needs them for guests.
-- 3. discovery_candidates(): stage 1 of ranking. Published listings that pass
--    the hard filters, with the signals the ranker needs (photo count, text
--    length, 30-day views/enquiries/saves as counts only, organization trust).
-- Organic ranking reads no advertising data (ADR-0003). Safe to run twice.

-- ---------------------------------------------------------------------------
-- 1. Ranking settings (one row)
-- ---------------------------------------------------------------------------
create table if not exists public.ranking_settings (
  id boolean primary key default true check (id),
  version int not null default 1,
  w_location numeric(4, 3) not null default 0.25 check (w_location between 0 and 1),
  w_preference numeric(4, 3) not null default 0.20 check (w_preference between 0 and 1),
  w_quality numeric(4, 3) not null default 0.20 check (w_quality between 0 and 1),
  w_freshness numeric(4, 3) not null default 0.10 check (w_freshness between 0 and 1),
  w_engagement numeric(4, 3) not null default 0.10 check (w_engagement between 0 and 1),
  w_affinity numeric(4, 3) not null default 0.15 check (w_affinity between 0 and 1),
  unverified_multiplier numeric(3, 2) not null default 0.80 check (unverified_multiplier between 0 and 1),
  legacy_multiplier numeric(3, 2) not null default 0.90 check (legacy_multiplier between 0 and 1),
  freshness_days int not null default 30 check (freshness_days between 1 and 365),
  location_tau_minutes int not null default 25 check (location_tau_minutes between 5 and 120),
  location_floor numeric(3, 2) not null default 0.15 check (location_floor between 0 and 1),
  max_per_organization int not null default 2 check (max_per_organization between 1 and 10),
  max_per_district int not null default 4 check (max_per_district between 1 and 20),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.ranking_settings (id) values (true) on conflict (id) do nothing;

-- Every change bumps the version and records who made it.
create or replace function public.ranking_settings_touch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.id := true;
  new.version := old.version + 1;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists ranking_settings_touch on public.ranking_settings;
create trigger ranking_settings_touch before update on public.ranking_settings
  for each row execute function public.ranking_settings_touch();

alter table public.ranking_settings enable row level security;
drop policy if exists "Anyone reads ranking settings" on public.ranking_settings;
create policy "Anyone reads ranking settings" on public.ranking_settings for select using (true);
drop policy if exists "Admins change ranking settings" on public.ranking_settings;
create policy "Admins change ranking settings" on public.ranking_settings
  for update using (public.is_platform_admin()) with check (public.is_platform_admin());

revoke all on public.ranking_settings from anon, authenticated;
grant select on public.ranking_settings to anon, authenticated;
grant update (w_location, w_preference, w_quality, w_freshness, w_engagement, w_affinity,
  unverified_multiplier, legacy_multiplier, freshness_days, location_tau_minutes, location_floor,
  max_per_organization, max_per_district) on public.ranking_settings to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Travel times: readable by everyone (still only admins change them)
-- ---------------------------------------------------------------------------
drop policy if exists "Anyone reads travel times" on public.inspection_travel_times;
create policy "Anyone reads travel times" on public.inspection_travel_times for select using (true);
grant select on public.inspection_travel_times to anon;

-- ---------------------------------------------------------------------------
-- 3. Candidates for ranking
-- ---------------------------------------------------------------------------
-- Counting saves per listing needs its own index (the key starts with user_id).
create index if not exists saved_properties_property_idx on public.saved_properties (property_id, created_at);

-- ---------------------------------------------------------------------------
create or replace function public.discovery_candidates(
  p_listing public.listing_type default null,
  p_category public.property_category default null,
  p_type public.property_type default null,
  p_period public.rent_period default null,
  p_max_price bigint default null,
  p_min_beds int default null,
  p_featured_only boolean default false,
  p_limit int default 300
)
returns table (
  id uuid,
  organization_id uuid,
  district text,
  listing_type public.listing_type,
  category public.property_category,
  property_type public.property_type,
  price bigint,
  bedrooms int,
  published_at timestamptz,
  is_featured boolean,
  photo_count int,
  description_length int,
  has_address boolean,
  has_area boolean,
  feature_count int,
  trust text,
  views_30d int,
  enquiries_30d int,
  saves_30d int
)
language sql stable security definer set search_path = '' as $$
  with picked as (
    select p.*
    from public.properties p
    where p.status = 'published'
      and (p_listing is null or p.listing_type = p_listing)
      and (p_category is null or p.category = p_category)
      and (p_type is null or p.property_type = p_type)
      and (p_period is null or p.rent_period = p_period)
      and (p_max_price is null or p.price <= p_max_price)
      and (p_min_beds is null or p.bedrooms >= p_min_beds)
      and (not coalesce(p_featured_only, false) or p.is_featured)
    order by p.published_at desc nulls last, p.id
    limit least(greatest(coalesce(p_limit, 300), 1), 500)
  )
  select
    p.id,
    p.organization_id,
    d.slug,
    p.listing_type,
    p.category,
    p.property_type,
    p.price,
    p.bedrooms::int,
    p.published_at,
    p.is_featured,
    (select count(*) from public.property_images i where i.property_id = p.id)::int,
    char_length(coalesce(p.description, ''))::int,
    coalesce(p.address, '') <> '',
    p.area_sqm is not null,
    coalesce(cardinality(p.features), 0)::int,
    case
      when o.verification_status = 'approved' and (o.verified_until is null or o.verified_until > now()) then 'verified'
      when o.publish_limit_exempt then 'legacy'
      else 'unverified'
    end,
    (select count(*) from public.property_views v where v.property_id = p.id and v.viewed_on > current_date - 30)::int,
    (select count(*) from public.enquiries e where e.property_id = p.id and e.created_at > now() - interval '30 days')::int,
    (select count(*) from public.saved_properties s where s.property_id = p.id and s.created_at > now() - interval '30 days')::int
  from picked p
  join public.districts d on d.id = p.district_id
  join public.organizations o on o.id = p.organization_id;
$$;

revoke all on function public.discovery_candidates(public.listing_type, public.property_category, public.property_type,
  public.rent_period, bigint, int, boolean, int) from public;
grant execute on function public.discovery_candidates(public.listing_type, public.property_category, public.property_type,
  public.rent_period, bigint, int, boolean, int) to anon, authenticated;
