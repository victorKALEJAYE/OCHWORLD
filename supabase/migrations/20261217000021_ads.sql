-- Phase 6: sponsored listings (docs/plans/2026-12-architecture-proposal.md §7, ADR-0003).
--
-- Paid placements are separate from organic ranking: nothing here is read by
-- discovery_candidates() or ranking_signals(). Sponsored cards fill fixed,
-- labelled slots chosen by algorithms/sponsored.
--
-- Flow: an owner or admin of a VERIFIED organization picks one of its
-- published listings and an active package -> OCHWORLD reviews it -> the
-- organization pays with Paystack -> record_ad_payment() (server token, like
-- inspections) makes it live for the package's days.
-- Placements at launch: search_results and home_featured. Packages and prices
-- are created by the OCHWORLD team in the dashboard; none exist until then.

-- ---------------------------------------------------------------------------
-- Placements and packages (OCHWORLD team)
-- ---------------------------------------------------------------------------
create table if not exists public.ad_placements (
  key          text primary key check (key ~ '^[a-z_]{3,40}$'),
  name         text not null check (char_length(name) between 3 and 60),
  description  text not null check (char_length(description) <= 300),
  slot_rule    text not null check (char_length(slot_rule) <= 200),
  is_active    boolean not null default true,
  updated_at   timestamptz not null default now()
);
insert into public.ad_placements (key, name, description, slot_rule) values
  ('search_results', 'Search results', 'A Sponsored card among "Best match" results on the properties page.', 'One in every six results, never the first.'),
  ('home_featured', 'Homepage', 'A Sponsored card in the homepage''s featured row.', 'Third card of the row.')
on conflict (key) do nothing;

create table if not exists public.ad_packages (
  id                  uuid primary key default gen_random_uuid(),
  placement           text not null references public.ad_placements (key),
  name                text not null check (char_length(name) between 3 and 80),
  description         text check (char_length(description) <= 300),
  days                int not null check (days between 1 and 365),
  price_naira         int not null check (price_naira between 1000 and 100000000),
  impressions_cap     int check (impressions_cap is null or impressions_cap >= 100),
  organization_types  public.organization_type[] not null default '{agency,landlord,developer}',
  is_active           boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  updated_by          uuid references auth.users (id) on delete set null
);
create index if not exists ad_packages_placement_idx on public.ad_packages (placement, is_active);

-- ---------------------------------------------------------------------------
-- Campaigns
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.ad_campaign_status as enum ('pending_review', 'approved', 'rejected', 'active', 'paused', 'ended', 'cancelled');
exception when duplicate_object then null; end $$;

create table if not exists public.ad_campaigns (
  id                 uuid primary key default gen_random_uuid(),
  reference          text not null unique default ('AD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  property_id        uuid not null references public.properties (id) on delete cascade,
  package_id         uuid not null references public.ad_packages (id) on delete restrict,
  placement          text not null references public.ad_placements (key),
  -- Copied from the package when the campaign is made, so later price changes don't affect it.
  days               int not null check (days between 1 and 365),
  price_naira        int not null check (price_naira > 0),
  impressions_cap    int,
  status             public.ad_campaign_status not null default 'pending_review',
  rejection_reason   text check (char_length(rejection_reason) <= 500),
  starts_at          timestamptz,
  ends_at            timestamptz,
  impressions        int not null default 0,
  clicks             int not null default 0,
  enquiries          int not null default 0,
  payment_reference  text,
  amount_paid        int,
  paid_at            timestamptz,
  needs_attention    text,
  created_by         uuid references auth.users (id) on delete set null,
  reviewed_by        uuid references auth.users (id) on delete set null,
  reviewed_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((status <> 'active' and status <> 'paused') or (starts_at is not null and ends_at > starts_at))
);
create index if not exists ad_campaigns_org_idx on public.ad_campaigns (organization_id, created_at desc);
create index if not exists ad_campaigns_live_idx on public.ad_campaigns (placement, status, ends_at);
create index if not exists ad_campaigns_review_idx on public.ad_campaigns (status, created_at) where status = 'pending_review';
-- One open campaign per listing and placement.
create unique index if not exists ad_campaigns_open_idx on public.ad_campaigns (property_id, placement)
  where status in ('pending_review', 'approved', 'active', 'paused');

create table if not exists public.ad_payments (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references public.ad_campaigns (id) on delete cascade,
  reference    text not null unique,
  amount       int not null,
  raw          jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists ad_payments_campaign_idx on public.ad_payments (campaign_id);

-- Views, clicks and enquiries. `visitor` is a random id the browser makes
-- each day (not linked to a person or across days). The key makes a refresh
-- or a second click the same day count once.
create table if not exists public.ad_events (
  campaign_id  uuid not null references public.ad_campaigns (id) on delete cascade,
  visitor      text not null check (visitor ~ '^[A-Za-z0-9_-]{16,64}$'),
  kind         text not null check (kind in ('impression', 'click', 'enquiry')),
  day          date not null default current_date,
  created_at   timestamptz not null default now(),
  primary key (campaign_id, visitor, kind, day)
);

-- ---------------------------------------------------------------------------
-- Row level security: reads only; every write goes through the functions below.
-- ---------------------------------------------------------------------------
alter table public.ad_placements enable row level security;
alter table public.ad_packages enable row level security;
alter table public.ad_campaigns enable row level security;
alter table public.ad_payments enable row level security;
alter table public.ad_events enable row level security;

revoke all on public.ad_placements, public.ad_packages, public.ad_campaigns, public.ad_payments, public.ad_events from anon, authenticated;
grant select on public.ad_placements to anon, authenticated;
grant select on public.ad_packages, public.ad_campaigns, public.ad_payments, public.ad_events to authenticated;
grant update (name, description, is_active) on public.ad_placements to authenticated;
grant insert (placement, name, description, days, price_naira, impressions_cap, organization_types, is_active)
  on public.ad_packages to authenticated;
grant update (name, description, days, price_naira, impressions_cap, organization_types, is_active)
  on public.ad_packages to authenticated;
grant delete on public.ad_packages to authenticated;

drop policy if exists "Anyone reads placements" on public.ad_placements;
create policy "Anyone reads placements" on public.ad_placements for select to anon, authenticated using (true);
drop policy if exists "Admins edit placements" on public.ad_placements;
create policy "Admins edit placements" on public.ad_placements for update to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists "Members read active packages; admins read all" on public.ad_packages;
create policy "Members read active packages; admins read all" on public.ad_packages for select to authenticated
  using (is_active or public.is_platform_admin());
drop policy if exists "Admins add packages" on public.ad_packages;
create policy "Admins add packages" on public.ad_packages for insert to authenticated with check (public.is_platform_admin());
drop policy if exists "Admins edit packages" on public.ad_packages;
create policy "Admins edit packages" on public.ad_packages for update to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());
drop policy if exists "Admins delete unused packages" on public.ad_packages;
create policy "Admins delete unused packages" on public.ad_packages for delete to authenticated
  using (public.is_platform_admin());

drop policy if exists "Owners, admins and the team read campaigns" on public.ad_campaigns;
create policy "Owners, admins and the team read campaigns" on public.ad_campaigns for select to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());

drop policy if exists "Owners, admins and the team read ad payments" on public.ad_payments;
create policy "Owners, admins and the team read ad payments" on public.ad_payments for select to authenticated
  using (exists (
    select 1 from public.ad_campaigns c where c.id = campaign_id
      and (public.has_org_role(c.organization_id, '{owner,admin}') or public.is_platform_admin())
  ));

drop policy if exists "The team reads ad events" on public.ad_events;
create policy "The team reads ad events" on public.ad_events for select to authenticated
  using (public.is_platform_admin());

create or replace function public.ad_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_table_name = 'ad_packages' then new.updated_by := (select auth.uid()); end if;
  return new;
end $$;
drop trigger if exists ad_packages_touch on public.ad_packages;
create trigger ad_packages_touch before insert or update on public.ad_packages for each row execute function public.ad_touch();
drop trigger if exists ad_placements_touch on public.ad_placements;
create trigger ad_placements_touch before update on public.ad_placements for each row execute function public.ad_touch();

-- ---------------------------------------------------------------------------
-- Organizations: request, cancel, pay
-- ---------------------------------------------------------------------------
create or replace function public.create_ad_campaign(p_property uuid, p_package uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  prop public.properties;
  pkg public.ad_packages;
  org public.organizations;
  new_id uuid;
begin
  select * into prop from public.properties where id = p_property;
  if prop.id is null or not public.has_org_role(prop.organization_id, '{owner,admin}') then
    raise exception 'Only owners and admins can promote listings' using errcode = '42501';
  end if;
  if prop.status <> 'published' then
    raise exception 'listing_not_published' using errcode = '55000';
  end if;
  if not public.organization_is_verified(prop.organization_id) then
    raise exception 'not_verified' using errcode = '55000';
  end if;
  select * into pkg from public.ad_packages where id = p_package;
  select * into org from public.organizations where id = prop.organization_id;
  if pkg.id is null or not pkg.is_active
     or not exists (select 1 from public.ad_placements pl where pl.key = pkg.placement and pl.is_active)
     or not (org.type = any (pkg.organization_types)) then
    raise exception 'package_unavailable' using errcode = '22023';
  end if;
  if exists (select 1 from public.ad_campaigns c where c.property_id = p_property and c.placement = pkg.placement
             and c.status in ('pending_review', 'approved', 'active', 'paused')
             and (c.ends_at is null or c.ends_at > now())) then
    raise exception 'already_promoted' using errcode = '23505';
  end if;
  -- An earlier campaign that has run its course no longer blocks a new one.
  update public.ad_campaigns c set status = 'ended', updated_at = now()
  where c.property_id = p_property and c.placement = pkg.placement
    and c.status in ('active', 'paused') and c.ends_at <= now();

  insert into public.ad_campaigns
    (organization_id, property_id, package_id, placement, days, price_naira, impressions_cap, created_by)
  values
    (prop.organization_id, prop.id, pkg.id, pkg.placement, pkg.days, pkg.price_naira, pkg.impressions_cap, (select auth.uid()))
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.cancel_ad_campaign(p_campaign uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare c public.ad_campaigns;
begin
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null or not public.has_org_role(c.organization_id, '{owner,admin}') then
    raise exception 'Campaign not found' using errcode = '42501';
  end if;
  if c.status not in ('pending_review', 'approved') then
    raise exception 'cannot_cancel' using errcode = '55000';
  end if;
  update public.ad_campaigns set status = 'cancelled', updated_at = now() where id = c.id;
end;
$$;

-- Starts Paystack checkout for an approved campaign.
create or replace function public.begin_ad_payment(p_campaign uuid)
returns table (payment_reference text, amount int, email text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare c public.ad_campaigns; ref text;
begin
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null or not public.has_org_role(c.organization_id, '{owner,admin}') then
    raise exception 'Campaign not found' using errcode = '42501';
  end if;
  if c.status <> 'approved' then
    raise exception 'not_payable' using errcode = '55000';
  end if;
  if not public.organization_is_verified(c.organization_id) then
    raise exception 'not_verified' using errcode = '55000';
  end if;
  ref := c.reference || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  update public.ad_campaigns set payment_reference = ref, updated_at = now() where id = c.id;
  return query select ref, c.price_naira, (select u.email::text from auth.users u where u.id = (select auth.uid()));
end;
$$;

-- Called by the website's server only (server token) after Paystack confirmed
-- the payment. Safe to call more than once.
-- Returns: activated, duplicate, underpaid, needs_attention.
create or replace function public.record_ad_payment(
  p_token text, p_campaign uuid, p_reference text, p_amount int, p_raw jsonb default null)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare c public.ad_campaigns;
begin
  if p_token is null or not exists (
    select 1 from private.payment_server_token t where t.token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_reference is null or p_reference not like c.reference || '-%' then
    raise exception 'reference_mismatch' using errcode = '22023';
  end if;

  insert into public.ad_payments (campaign_id, reference, amount, raw)
  values (c.id, p_reference, p_amount, p_raw)
  on conflict (reference) do nothing;
  if not found then return 'duplicate'; end if;

  if c.status <> 'approved' then
    update public.ad_campaigns set needs_attention = 'paid_while_' || c.status, updated_at = now() where id = c.id;
    return 'needs_attention';
  end if;
  if p_amount < c.price_naira then
    update public.ad_campaigns set needs_attention = 'underpaid', updated_at = now() where id = c.id;
    return 'underpaid';
  end if;

  update public.ad_campaigns
  set status = 'active', starts_at = now(), ends_at = now() + make_interval(days => c.days),
      payment_reference = p_reference, amount_paid = p_amount, paid_at = now(), updated_at = now()
  where id = c.id;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (null, 'ad_campaign_paid', 'ad_campaign', c.id, jsonb_build_object('reference', p_reference, 'amount', p_amount));
  return 'activated';
end;
$$;

-- ---------------------------------------------------------------------------
-- OCHWORLD team: review and pause
-- ---------------------------------------------------------------------------
create or replace function public.review_ad_campaign(p_campaign uuid, p_approve boolean, p_reason text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare c public.ad_campaigns;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the OCHWORLD team reviews ads' using errcode = '42501';
  end if;
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if c.status <> 'pending_review' then raise exception 'already_reviewed' using errcode = '55000'; end if;
  if not p_approve and char_length(coalesce(trim(p_reason), '')) < 5 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  update public.ad_campaigns
  set status = case when p_approve then 'approved'::public.ad_campaign_status else 'rejected'::public.ad_campaign_status end,
      rejection_reason = case when p_approve then null else left(trim(p_reason), 500) end,
      reviewed_by = (select auth.uid()), reviewed_at = now(), updated_at = now()
  where id = c.id;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values ((select auth.uid()), case when p_approve then 'ad_campaign_approved' else 'ad_campaign_rejected' end,
          'ad_campaign', c.id, jsonb_build_object('reason', p_reason));
end;
$$;

-- Pausing doesn't extend the end date.
create or replace function public.set_ad_campaign_paused(p_campaign uuid, p_paused boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare c public.ad_campaigns;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the OCHWORLD team pauses ads' using errcode = '42501';
  end if;
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if c.status <> (case when p_paused then 'active' else 'paused' end)::public.ad_campaign_status then
    raise exception 'wrong_state' using errcode = '55000';
  end if;
  update public.ad_campaigns
  set status = case when p_paused then 'paused'::public.ad_campaign_status else 'active'::public.ad_campaign_status end,
      updated_at = now()
  where id = c.id;
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values ((select auth.uid()), case when p_paused then 'ad_campaign_paused' else 'ad_campaign_resumed' end, 'ad_campaign', c.id, '{}');
end;
$$;

-- ---------------------------------------------------------------------------
-- Serving and counting (public)
-- ---------------------------------------------------------------------------
-- Live campaigns for a placement whose listing is still published and whose
-- organization is still verified. No prices or payment details.
create or replace function public.sponsored_candidates(p_placement text)
returns table (campaign_id uuid, property_id uuid, organization_id uuid,
               starts_at timestamptz, ends_at timestamptz, impressions int, impressions_cap int)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.property_id, c.organization_id, c.starts_at, c.ends_at, c.impressions, c.impressions_cap
  from public.ad_campaigns c
  join public.ad_placements pl on pl.key = c.placement and pl.is_active
  join public.properties p on p.id = c.property_id and p.status = 'published'
  where c.placement = p_placement
    and c.status = 'active'
    and c.starts_at <= now() and c.ends_at > now()
    and (c.impressions_cap is null or c.impressions < c.impressions_cap)
    and public.organization_is_verified(c.organization_id)
  order by c.starts_at
  limit 50;
$$;

-- Counts views, clicks and enquiries for live campaigns (enquiries up to 7
-- days after the end). At most 20 events a call; each visitor counts once per
-- campaign, kind and day.
create or replace function public.record_ad_events(p_visitor text, p_events jsonb)
returns int
language plpgsql volatile security definer set search_path = ''
as $$
declare
  e jsonb;
  cid uuid;
  k text;
  counted int := 0;
begin
  if p_visitor is null or p_visitor !~ '^[A-Za-z0-9_-]{16,64}$'
     or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'invalid_events' using errcode = '22023';
  end if;
  for e in select * from jsonb_array_elements(p_events) loop
    begin
      cid := (e->>'c')::uuid;
    exception when invalid_text_representation then
      continue;
    end;
    k := e->>'k';
    if k not in ('impression', 'click', 'enquiry') then continue; end if;
    if not exists (
      select 1 from public.ad_campaigns c
      where c.id = cid
        and c.status in ('active', 'paused')
        and c.starts_at <= now()
        and (case when k = 'enquiry' then c.ends_at + interval '7 days' else c.ends_at end) > now()
    ) then continue; end if;

    insert into public.ad_events (campaign_id, visitor, kind) values (cid, p_visitor, k)
    on conflict do nothing;
    if found then
      counted := counted + 1;
      update public.ad_campaigns c
      set impressions = c.impressions + (k = 'impression')::int,
          clicks = c.clicks + (k = 'click')::int,
          enquiries = c.enquiries + (k = 'enquiry')::int
      where c.id = cid;
    end if;
  end loop;
  return counted;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.create_ad_campaign(uuid, uuid)',
    'public.cancel_ad_campaign(uuid)',
    'public.begin_ad_payment(uuid)',
    'public.review_ad_campaign(uuid, boolean, text)',
    'public.set_ad_campaign_paused(uuid, boolean)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function public.record_ad_payment(text, uuid, text, int, jsonb) from public;
grant execute on function public.record_ad_payment(text, uuid, text, int, jsonb) to anon, authenticated;
revoke all on function public.sponsored_candidates(text) from public;
grant execute on function public.sponsored_candidates(text) to anon, authenticated;
revoke all on function public.record_ad_events(text, jsonb) from public;
grant execute on function public.record_ad_events(text, jsonb) to anon, authenticated;
revoke all on function public.ad_touch() from public, anon, authenticated;
