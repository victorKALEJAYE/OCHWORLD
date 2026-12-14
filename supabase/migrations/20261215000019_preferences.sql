-- Migration 19: preference learning and search outcomes (architecture Phase 4,
-- proposal §5.3, §5.5, §10.3).
-- 1. user_preferences: per signed-in user, AGGREGATES ONLY (area, type and
--    sale/rent weights, a price centre), recalculated from the user's own
--    saves and enquiries. No new raw event log. Users read and reset their own.
-- 2. search_events: when a search leads to a click, save or enquiry, the
--    parsed filters (never the typed text), the result position and the
--    ranking version. No user or visitor id. Only admins read it.
-- 3. ranking_signals(ids): ranking signals for given listings (for ranked
--    search results); discovery_candidates() now uses it.
-- 4. ranking_settings.seen_multiplier: the homepage seen-penalty.
-- Safe to run twice.

-- ---------------------------------------------------------------------------
-- 1. Preference aggregates
-- ---------------------------------------------------------------------------
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  districts jsonb not null default '{}'::jsonb check (jsonb_typeof(districts) = 'object'),
  property_types jsonb not null default '{}'::jsonb check (jsonb_typeof(property_types) = 'object'),
  listing_types jsonb not null default '{}'::jsonb check (jsonb_typeof(listing_types) = 'object'),
  log_price numeric(6, 3),
  signal_weight numeric(8, 3) not null default 0,
  -- Actions before this moment are ignored ("Reset my recommendations").
  reset_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;
drop policy if exists "Users read their own preferences" on public.user_preferences;
create policy "Users read their own preferences" on public.user_preferences
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.user_preferences from anon, authenticated;
grant select on public.user_preferences to authenticated;

-- Recalculates the caller's aggregates from their own saves (weight 1) and
-- enquiries (1.5), last 180 days, decaying over ~90 days, since any reset.
create or replace function public.refresh_my_preferences()
returns public.user_preferences
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  since timestamptz;
  result public.user_preferences;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select reset_at into since from public.user_preferences where user_id = uid;
  since := greatest(coalesce(since, '-infinity'::timestamptz), now() - interval '180 days');

  with actions as (
    (select s.property_id, 1.0::numeric as base, s.created_at
       from public.saved_properties s where s.user_id = uid and s.created_at > since
       order by s.created_at desc limit 200)
    union all
    (select e.property_id, 1.5::numeric, e.created_at
       from public.enquiries e where e.sender_user_id = uid and e.created_at > since
       order by e.created_at desc limit 200)
  ),
  weighted as (
    select p.property_type::text as ptype, p.listing_type::text as ltype, d.slug, p.price,
           a.base * exp(-extract(epoch from now() - a.created_at)::numeric / 86400 / 90) as w
    from actions a
    join public.properties p on p.id = a.property_id
    join public.districts d on d.id = p.district_id
  )
  insert into public.user_preferences as up (user_id, districts, property_types, listing_types, log_price, signal_weight, updated_at)
  select uid,
    coalesce((select jsonb_object_agg(slug, round(w, 3)) from (select slug, sum(w) w from weighted group by slug) x), '{}'),
    coalesce((select jsonb_object_agg(ptype, round(w, 3)) from (select ptype, sum(w) w from weighted group by ptype) x), '{}'),
    coalesce((select jsonb_object_agg(ltype, round(w, 3)) from (select ltype, sum(w) w from weighted group by ltype) x), '{}'),
    (select round(sum(w * ln(price::numeric)) / nullif(sum(w), 0), 3) from weighted where price > 0),
    coalesce((select round(sum(w), 3) from weighted), 0),
    now()
  on conflict (user_id) do update set
    districts = excluded.districts,
    property_types = excluded.property_types,
    listing_types = excluded.listing_types,
    log_price = excluded.log_price,
    signal_weight = excluded.signal_weight,
    updated_at = excluded.updated_at
  returning * into result;
  return result;
end $$;

-- Forgets everything learned so far; later actions start a new profile.
create or replace function public.reset_my_preferences()
returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  insert into public.user_preferences (user_id, reset_at, updated_at) values (uid, now(), now())
  on conflict (user_id) do update set
    districts = '{}', property_types = '{}', listing_types = '{}', log_price = null,
    signal_weight = 0, reset_at = now(), updated_at = now();
end $$;

revoke all on function public.refresh_my_preferences() from public;
revoke all on function public.reset_my_preferences() from public;
grant execute on function public.refresh_my_preferences() to authenticated;
grant execute on function public.reset_my_preferences() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Search outcomes
-- ---------------------------------------------------------------------------
create table if not exists public.search_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  action text not null check (action in ('click', 'save', 'enquiry')),
  position int not null check (position between 1 and 500),
  sort text not null check (sort in ('best', 'newest', 'price_asc', 'price_desc')),
  -- Parsed filters only (listing, category, type, district, period, prices, beds,
  -- has_text). Never the words typed.
  filters jsonb not null check (jsonb_typeof(filters) = 'object' and pg_column_size(filters) <= 1000 and not filters ? 'q'),
  property_id uuid references public.properties (id) on delete set null,
  ranking_version int
);
create index if not exists search_events_created_idx on public.search_events (created_at desc);

alter table public.search_events enable row level security;
drop policy if exists "Anyone records a search outcome" on public.search_events;
create policy "Anyone records a search outcome" on public.search_events
  for insert to anon, authenticated with check (created_at > now() - interval '1 minute');
drop policy if exists "Admins read search outcomes" on public.search_events;
create policy "Admins read search outcomes" on public.search_events
  for select to authenticated using (public.is_platform_admin());
revoke all on public.search_events from anon, authenticated;
grant insert (action, position, sort, filters, property_id, ranking_version) on public.search_events to anon, authenticated;
grant select on public.search_events to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Ranking signals for given listings
-- ---------------------------------------------------------------------------
create or replace function public.ranking_signals(p_ids uuid[])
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
  from public.properties p
  join public.districts d on d.id = p.district_id
  join public.organizations o on o.id = p.organization_id
  where p.status = 'published'
    and p.id = any (p_ids[1:500]);
$$;
revoke all on function public.ranking_signals(uuid[]) from public;
grant execute on function public.ranking_signals(uuid[]) to anon, authenticated;

-- discovery_candidates(): same result, now built on ranking_signals.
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
  id uuid, organization_id uuid, district text, listing_type public.listing_type,
  category public.property_category, property_type public.property_type, price bigint,
  bedrooms int, published_at timestamptz, is_featured boolean, photo_count int,
  description_length int, has_address boolean, has_area boolean, feature_count int,
  trust text, views_30d int, enquiries_30d int, saves_30d int
)
language sql stable security definer set search_path = '' as $$
  select * from public.ranking_signals(array(
    select p.id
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
  ));
$$;

-- ---------------------------------------------------------------------------
-- 4. Seen-penalty setting
-- ---------------------------------------------------------------------------
alter table public.ranking_settings
  add column if not exists seen_multiplier numeric(3, 2) not null default 0.70 check (seen_multiplier between 0 and 1);
grant update (seen_multiplier) on public.ranking_settings to authenticated;
