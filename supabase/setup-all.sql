-- OCHWORLD: full database setup (all migrations in order). Paste this whole file into the Supabase SQL Editor and click Run ONCE on a NEW project.
-- Generated from supabase/migrations/. Do not edit here; edit the migration files.

-- ===================== supabase/migrations/20261119000001_profiles.sql =====================
-- Migration 1: user profiles (originally supabase/schema.sql).
-- Creates a profile row for every new sign-up (email, Google or Apple).
-- Known issue (fixed in Phase 4): the UPDATE policy lets a user change their own `role`.

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  phone       text,
  role        text not null default 'seeker' check (role in ('seeker', 'agent')),
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Profiles are viewable by their owner" on public.profiles;
create policy "Profiles are viewable by their owner"
  on public.profiles for select using (auth.uid() = id);

drop policy if exists "Profiles are editable by their owner" on public.profiles;
create policy "Profiles are editable by their owner"
  on public.profiles for update using (auth.uid() = id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, role, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'phone',
    case when new.raw_user_meta_data ->> 'role' = 'agent' then 'agent' else 'seeker' end,
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===================== supabase/migrations/20261119000002_listings.sql =====================
-- Migration 2: property marketplace (Phase 3)
--
-- Tables
--   organizations     the tenant that owns listings (agency, landlord, developer).
--                     Membership and roles are added in Phase 4.
--   districts         Abuja districts (reference data, seeded below).
--   properties        listings. Only `published` rows are visible to the public.
--   property_images   photos per listing (public URLs from the `property-images` bucket).
--   enquiries         messages from visitors to the listing's organization.
--   saved_properties  a signed-in user's shortlist.
--
-- Security model in this migration
--   * Public (anon + authenticated) can READ organizations, districts and
--     published listings with their images. Nothing else.
--   * Anyone can CREATE an enquiry on a published listing; nobody can read
--     enquiries yet (organization members get read access in Phase 4).
--   * Signed-in users manage only their own saved_properties rows.
--   * There are no INSERT/UPDATE/DELETE policies for listings or organizations:
--     until Phase 4/5 adds membership-based policies, only the service role
--     (dashboard / seed) can write them. Secure by default.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.organization_type as enum ('agency', 'landlord', 'developer');
create type public.listing_type as enum ('sale', 'rent');
create type public.listing_status as enum ('draft', 'published', 'archived');
create type public.property_category as enum ('residential', 'commercial', 'land');
create type public.property_type as enum (
  'apartment', 'duplex', 'detached_house', 'semi_detached_house', 'terrace',
  'bungalow', 'penthouse', 'land', 'office', 'shop', 'warehouse'
);
create type public.rent_period as enum ('year', 'month');

-- Keeps updated_at current on every UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Organizations (tenants)
-- ---------------------------------------------------------------------------
create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 120),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  type        public.organization_type not null,
  about       text check (char_length(about) <= 2000),
  phone       text,
  email       text,
  website     text,
  logo_url    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger organizations_set_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Districts (reference data)
-- ---------------------------------------------------------------------------
create table public.districts (
  id    smallint generated always as identity primary key,
  name  text not null unique,
  slug  text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

insert into public.districts (name, slug) values
  ('Apo', 'apo'),
  ('Asokoro', 'asokoro'),
  ('Central Business District', 'central-business-district'),
  ('Dawaki', 'dawaki'),
  ('Durumi', 'durumi'),
  ('Galadimawa', 'galadimawa'),
  ('Garki', 'garki'),
  ('Gudu', 'gudu'),
  ('Guzape', 'guzape'),
  ('Gwarinpa', 'gwarinpa'),
  ('Jabi', 'jabi'),
  ('Jahi', 'jahi'),
  ('Kado', 'kado'),
  ('Karsana', 'karsana'),
  ('Katampe', 'katampe'),
  ('Kubwa', 'kubwa'),
  ('Life Camp', 'life-camp'),
  ('Lokogoma', 'lokogoma'),
  ('Lugbe', 'lugbe'),
  ('Mabushi', 'mabushi'),
  ('Maitama', 'maitama'),
  ('Utako', 'utako'),
  ('Wuse', 'wuse'),
  ('Wuse II', 'wuse-ii'),
  ('Wuye', 'wuye');

-- ---------------------------------------------------------------------------
-- Properties (listings)
-- ---------------------------------------------------------------------------
create table public.properties (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  district_id      smallint not null references public.districts (id),
  slug             text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title            text not null check (char_length(title) between 5 and 120),
  description      text check (char_length(description) <= 5000),
  listing_type     public.listing_type not null,
  category         public.property_category not null,
  property_type    public.property_type not null,
  status           public.listing_status not null default 'draft',
  -- Whole naira. bigint: Abuja prices exceed the int range (₦2.1bn).
  price            bigint not null check (price > 0),
  -- Required for rentals, forbidden for sales.
  rent_period      public.rent_period,
  address          text check (char_length(address) <= 200),
  bedrooms         smallint check (bedrooms between 0 and 50),
  bathrooms        smallint check (bathrooms between 0 and 50),
  area_sqm         integer check (area_sqm > 0),
  is_furnished     boolean not null default false,
  is_featured      boolean not null default false,
  features         text[] not null default '{}',
  published_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint properties_rent_period_matches_listing
    check ((listing_type = 'rent') = (rent_period is not null)),
  constraint properties_published_has_date
    check (status <> 'published' or published_at is not null)
);

comment on column public.properties.price is 'Whole naira. For rentals, per rent_period.';

-- Indexes follow the public search: status is always filtered, then listing
-- type / district / price, newest first.
create index properties_search_idx
  on public.properties (status, listing_type, district_id, published_at desc);
create index properties_price_idx on public.properties (status, price);
create index properties_featured_idx
  on public.properties (published_at desc) where status = 'published' and is_featured;
create index properties_organization_idx on public.properties (organization_id);
create index properties_district_idx on public.properties (district_id);

create trigger properties_set_updated_at
  before update on public.properties
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Property images
-- ---------------------------------------------------------------------------
create table public.property_images (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties (id) on delete cascade,
  -- Public URL served to browsers.
  url           text not null check (url ~ '^https://'),
  -- Path inside the `property-images` bucket, used to delete the file later.
  storage_path  text,
  alt           text check (char_length(alt) <= 200),
  position      smallint not null default 0,
  created_at    timestamptz not null default now()
);

create index property_images_property_idx on public.property_images (property_id, position);

-- ---------------------------------------------------------------------------
-- Enquiries
-- ---------------------------------------------------------------------------
create table public.enquiries (
  id               uuid primary key default gen_random_uuid(),
  property_id      uuid not null references public.properties (id) on delete cascade,
  -- Always copied from the property by trigger, never trusted from the client.
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  -- Set from the session by trigger; null for guests.
  sender_user_id   uuid references auth.users (id) on delete set null,
  name             text not null check (char_length(name) between 2 and 100),
  email            text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone            text check (char_length(phone) <= 20),
  message          text not null check (char_length(message) between 10 and 2000),
  created_at       timestamptz not null default now()
);

create index enquiries_organization_idx on public.enquiries (organization_id, created_at desc);
create index enquiries_property_idx on public.enquiries (property_id);
create index enquiries_sender_idx on public.enquiries (sender_user_id);

-- Fills organization_id and sender_user_id server-side so a client can't
-- address an enquiry to another tenant or impersonate a user.
-- security definer: it must read the property even though RLS hides drafts.
create or replace function public.enquiries_fill_server_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select p.organization_id into new.organization_id
  from public.properties p
  where p.id = new.property_id;

  new.sender_user_id := auth.uid();
  return new;
end;
$$;

create trigger enquiries_fill_server_fields
  before insert on public.enquiries
  for each row execute function public.enquiries_fill_server_fields();

-- ---------------------------------------------------------------------------
-- Saved properties
-- ---------------------------------------------------------------------------
create table public.saved_properties (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  property_id  uuid not null references public.properties (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (user_id, property_id)
);

create index saved_properties_property_idx on public.saved_properties (property_id);

-- ---------------------------------------------------------------------------
-- Listing counts per district (respects RLS of the caller: security_invoker)
-- ---------------------------------------------------------------------------
create view public.district_listing_counts
with (security_invoker = on) as
  select d.id, d.name, d.slug, count(p.id)::int as listing_count
  from public.districts d
  left join public.properties p on p.district_id = d.id and p.status = 'published'
  group by d.id;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.organizations    enable row level security;
alter table public.districts        enable row level security;
alter table public.properties       enable row level security;
alter table public.property_images  enable row level security;
alter table public.enquiries        enable row level security;
alter table public.saved_properties enable row level security;

create policy "Organizations are public"
  on public.organizations for select to anon, authenticated
  using (true);

-- Contact details are not public columns: RLS can't hide columns, so the public
-- roles get column-level SELECT on profile fields only. Phone numbers are
-- exposed through `organization_contacts`, which withholds private landlords'
-- numbers (they are reached through enquiries instead). Emails are never public.
revoke select on public.organizations from anon, authenticated;
grant select (id, name, slug, type, about, website, logo_url, created_at, updated_at)
  on public.organizations to anon, authenticated;

-- Runs with the view owner's rights (security_invoker off) so it can read the
-- phone column the public roles can't; it only ever returns business numbers.
create view public.organization_contacts as
  select id, case when type <> 'landlord' then phone end as phone
  from public.organizations;
grant select on public.organization_contacts to anon, authenticated;

create policy "Districts are public"
  on public.districts for select to anon, authenticated
  using (true);

create policy "Published listings are public"
  on public.properties for select to anon, authenticated
  using (status = 'published');

create policy "Images of published listings are public"
  on public.property_images for select to anon, authenticated
  using (exists (
    select 1 from public.properties p
    where p.id = property_images.property_id and p.status = 'published'
  ));

create policy "Anyone can enquire about a published listing"
  on public.enquiries for insert to anon, authenticated
  with check (exists (
    select 1 from public.properties p
    where p.id = enquiries.property_id and p.status = 'published'
  ));

create policy "Users see their saved properties"
  on public.saved_properties for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users save published properties"
  on public.saved_properties for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.properties p
      where p.id = saved_properties.property_id and p.status = 'published'
    )
  );

create policy "Users remove their saved properties"
  on public.saved_properties for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Storage: public bucket for listing photos (uploads are added in Phase 5)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('property-images', 'property-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ===================== supabase/migrations/20261120000003_tenancy.sql =====================
-- Migration 3: authentication, roles and multi-tenant access (Phase 4)
--
-- Model
--   * A tenant is an ORGANIZATION (agency, landlord, developer). People belong to
--     organizations through ORGANIZATION_MEMBERS with a role:
--       owner  - full control, the only role that can grant/revoke owner
--       admin  - manages members (except owners), listings and enquiries
--       agent  - creates and edits the organization's listings, handles enquiries
--   * Home seekers are signed-in users with no membership.
--   * PLATFORM_ADMINS (super admins) are kept in a separate table that only the
--     service role can write. They are never derived from anything a user can edit.
--
-- Authorization lives in the database (RLS), through small SECURITY DEFINER
-- helpers so policies stay readable and don't recurse through each other's RLS.
-- The app never relies on a client-side role check for security.
--
-- Fixes from the Phase 1 audit
--   * profiles.role (user-editable) is removed; users can now update only
--     full_name, phone and avatar_url on their own profile.
--   * Sign-up metadata no longer influences any permission.

-- ---------------------------------------------------------------------------
-- Profiles: remove the self-assignable role, add onboarding state
-- ---------------------------------------------------------------------------
alter table public.profiles drop column if exists role;
alter table public.profiles add column if not exists onboarded_at timestamptz;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Column-level privileges: RLS limits WHICH rows, grants limit WHICH columns.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;

drop policy if exists "Profiles are editable by their owner" on public.profiles;
create policy "Profiles are editable by their owner"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- New users get a profile; nothing from user metadata affects access.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'phone',
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Membership and platform administration
-- ---------------------------------------------------------------------------
create type public.org_role as enum ('owner', 'admin', 'agent');
create type public.enquiry_status as enum ('new', 'responded', 'closed');

alter table public.organizations
  add column if not exists created_by uuid references auth.users (id) on delete set null;

create table public.organization_members (
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  user_id          uuid not null references auth.users (id) on delete cascade,
  role             public.org_role not null default 'agent',
  created_at       timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_user_idx on public.organization_members (user_id);

create table public.platform_admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  note        text,
  created_at  timestamptz not null default now()
);

alter table public.enquiries
  add column status public.enquiry_status not null default 'new',
  add column updated_at timestamptz not null default now();
create trigger enquiries_set_updated_at
  before update on public.enquiries
  for each row execute function public.set_updated_at();
create index enquiries_status_idx on public.enquiries (organization_id, status);

-- ---------------------------------------------------------------------------
-- Authorization helpers
-- SECURITY DEFINER so they can read membership without triggering RLS on the
-- tables they check; STABLE so Postgres evaluates them once per statement.
-- ---------------------------------------------------------------------------
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;

create or replace function public.is_org_member(org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = org and user_id = (select auth.uid())
  );
$$;

create or replace function public.has_org_role(org uuid, roles public.org_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = org and user_id = (select auth.uid()) and role = any (roles)
  );
$$;

-- True when the current user and `other` belong to at least one common organization.
create or replace function public.shares_organization_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members mine
    join public.organization_members theirs on theirs.organization_id = mine.organization_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = other
  );
$$;

-- ---------------------------------------------------------------------------
-- Keep published_at consistent and protect the last owner
-- ---------------------------------------------------------------------------
create or replace function public.properties_set_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

create trigger properties_set_published_at
  before insert or update of status on public.properties
  for each row execute function public.properties_set_published_at();

-- An organization must always keep at least one owner. (Deleting the whole
-- organization cascades past this, because the organization row is gone.)
create or replace function public.organization_members_keep_an_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner')
     and exists (select 1 from public.organizations where id = old.organization_id)
     and not exists (
       select 1 from public.organization_members
       where organization_id = old.organization_id and role = 'owner' and user_id <> old.user_id
     )
  then
    raise exception 'An organization must keep at least one owner' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger organization_members_keep_an_owner
  before update or delete on public.organization_members
  for each row execute function public.organization_members_keep_an_owner();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.organization_members enable row level security;
alter table public.platform_admins enable row level security;

-- Profiles ------------------------------------------------------------------
create policy "Teammates and platform admins can see profiles"
  on public.profiles for select to authenticated
  using (public.shares_organization_with(id) or public.is_platform_admin());

-- Platform admins -----------------------------------------------------------
-- Readable by the admin themself (so the app can check) and by other admins.
-- No write policies: grant super admin with SQL as the service role.
create policy "Admins can see the admin list"
  on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()) or public.is_platform_admin());

-- Organizations -------------------------------------------------------------
-- Creating an organization goes through complete_onboarding() so the creator
-- always becomes its owner; there is deliberately no INSERT policy.
-- Only profile fields are editable; slug, type and created_by are fixed after creation.
revoke insert, update on public.organizations from anon, authenticated;
grant update (name, about, phone, email, website, logo_url) on public.organizations to authenticated;

create policy "Owners and admins update their organization"
  on public.organizations for update to authenticated
  using (public.has_org_role(id, '{owner,admin}') or public.is_platform_admin())
  with check (public.has_org_role(id, '{owner,admin}') or public.is_platform_admin());

create policy "Platform admins delete organizations"
  on public.organizations for delete to authenticated
  using (public.is_platform_admin());

-- Organization members ------------------------------------------------------
create policy "Members see their team"
  on public.organization_members for select to authenticated
  using (public.is_org_member(organization_id) or public.is_platform_admin());

-- Owners manage everyone; admins manage non-owners; only owners create owners.
create policy "Owners and admins add members"
  on public.organization_members for insert to authenticated
  with check (
    public.is_platform_admin()
    or public.has_org_role(organization_id, '{owner}')
    or (public.has_org_role(organization_id, '{admin}') and role <> 'owner')
  );

create policy "Owners and admins change roles"
  on public.organization_members for update to authenticated
  using (
    public.is_platform_admin()
    or public.has_org_role(organization_id, '{owner}')
    or (public.has_org_role(organization_id, '{admin}') and role <> 'owner')
  )
  with check (
    public.is_platform_admin()
    or public.has_org_role(organization_id, '{owner}')
    or (public.has_org_role(organization_id, '{admin}') and role <> 'owner')
  );

create policy "Members leave; owners and admins remove members"
  on public.organization_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_platform_admin()
    or public.has_org_role(organization_id, '{owner}')
    or (public.has_org_role(organization_id, '{admin}') and role <> 'owner')
  );

-- Properties ----------------------------------------------------------------
-- (Public read of published listings is in migration 2.)
create policy "Members see all their organization's listings"
  on public.properties for select to authenticated
  using (public.is_org_member(organization_id) or public.is_platform_admin());

create policy "Members create listings for their organization"
  on public.properties for insert to authenticated
  with check (public.is_org_member(organization_id) or public.is_platform_admin());

-- WITH CHECK stops a member moving a listing into an organization they don't belong to.
create policy "Members edit their organization's listings"
  on public.properties for update to authenticated
  using (public.is_org_member(organization_id) or public.is_platform_admin())
  with check (public.is_org_member(organization_id) or public.is_platform_admin());

create policy "Owners and admins delete listings"
  on public.properties for delete to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());

-- Property images -----------------------------------------------------------
create or replace function public.can_manage_property(property uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.properties p
    where p.id = property
      and (public.is_org_member(p.organization_id) or public.is_platform_admin())
  );
$$;

create policy "Members see their listings' images"
  on public.property_images for select to authenticated
  using (public.can_manage_property(property_id));

create policy "Members add images to their listings"
  on public.property_images for insert to authenticated
  with check (public.can_manage_property(property_id));

create policy "Members edit their listings' images"
  on public.property_images for update to authenticated
  using (public.can_manage_property(property_id))
  with check (public.can_manage_property(property_id));

create policy "Members delete their listings' images"
  on public.property_images for delete to authenticated
  using (public.can_manage_property(property_id));

-- Enquiries -----------------------------------------------------------------
-- Members read their organization's inbox; senders read what they sent.
-- Only `status` can be changed, and only by the organization.
revoke update on public.enquiries from anon, authenticated;
grant update (status) on public.enquiries to authenticated;

create policy "Organizations read their enquiries; senders read their own"
  on public.enquiries for select to authenticated
  using (
    public.is_org_member(organization_id)
    or sender_user_id = (select auth.uid())
    or public.is_platform_admin()
  );

create policy "Members update enquiry status"
  on public.enquiries for update to authenticated
  using (public.is_org_member(organization_id) or public.is_platform_admin())
  with check (public.is_org_member(organization_id) or public.is_platform_admin());

create policy "Owners and admins delete enquiries"
  on public.enquiries for delete to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Storage: listing photos at  property-images/<organization_id>/<property_id>/<file>
-- ---------------------------------------------------------------------------
create or replace function public.organization_id_from_path(path text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return split_part(path, '/', 1)::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

create policy "Members upload their organization's listing photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'property-images'
    and public.is_org_member(public.organization_id_from_path(name))
  );

create policy "Members replace their organization's listing photos"
  on storage.objects for update to authenticated
  using (bucket_id = 'property-images' and public.is_org_member(public.organization_id_from_path(name)))
  with check (bucket_id = 'property-images' and public.is_org_member(public.organization_id_from_path(name)));

create policy "Members delete their organization's listing photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'property-images' and public.is_org_member(public.organization_id_from_path(name)));

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function public.slugify(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(lower(value), '[^a-z0-9]+', '-', 'g'));
$$;

-- Finishes sign-up. Seekers are just marked onboarded. Agents, landlords and
-- developers get a new organization with themselves as owner, in one
-- transaction. Returns the organization id (null for seekers).
create or replace function public.complete_onboarding(
  account_type text,
  organization_name text default null,
  organization_phone text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  org_type public.organization_type;
  base_slug text;
  final_slug text;
  new_org uuid;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  insert into public.profiles (id) values (uid) on conflict (id) do nothing;

  if account_type = 'seeker' then
    update public.profiles set onboarded_at = coalesce(onboarded_at, now()) where id = uid;
    return null;
  end if;

  if account_type not in ('agency', 'landlord', 'developer') then
    raise exception 'Unknown account type' using errcode = '22023';
  end if;
  org_type := account_type::public.organization_type;

  organization_name := trim(organization_name);
  if organization_name is null or char_length(organization_name) not between 2 and 120 then
    raise exception 'Organization name must be 2 to 120 characters' using errcode = '22023';
  end if;
  if organization_phone is not null and char_length(organization_phone) > 20 then
    raise exception 'Phone number is too long' using errcode = '22023';
  end if;

  -- One self-created organization per user; more come through invitations.
  if exists (select 1 from public.organization_members where user_id = uid and role = 'owner') then
    raise exception 'You already own an organization' using errcode = '23505';
  end if;

  base_slug := coalesce(nullif(public.slugify(organization_name), ''), 'organization');
  final_slug := base_slug;
  while exists (select 1 from public.organizations where slug = final_slug) loop
    final_slug := base_slug || '-' || substr(md5(random()::text), 1, 4);
  end loop;

  insert into public.organizations (name, slug, type, phone, created_by)
  values (organization_name, final_slug, org_type, nullif(trim(organization_phone), ''), uid)
  returning id into new_org;

  insert into public.organization_members (organization_id, user_id, role)
  values (new_org, uid, 'owner');

  update public.profiles set onboarded_at = coalesce(onboarded_at, now()) where id = uid;
  return new_org;
end;
$$;

-- The signed-in user's organizations, including contact columns that aren't
-- publicly readable on `organizations`.
create or replace function public.my_organizations()
returns table (
  id uuid,
  name text,
  slug text,
  type public.organization_type,
  phone text,
  email text,
  role public.org_role
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.name, o.slug, o.type, o.phone, o.email, m.role
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = (select auth.uid())
  order by m.created_at;
$$;

-- RPCs are for signed-in users only.
revoke execute on function public.complete_onboarding(text, text, text) from public, anon;
grant execute on function public.complete_onboarding(text, text, text) to authenticated;
revoke execute on function public.my_organizations() from public, anon;
grant execute on function public.my_organizations() to authenticated;

-- ===================== supabase/migrations/20261120000004_explicit_grants.sql =====================
-- Migration 4: explicit table privileges for the API roles.
--
-- Earlier migrations relied on Supabase's default privileges (which grant the
-- `anon` and `authenticated` roles access to new tables). Newer Supabase
-- projects can have those defaults turned off, which makes every query fail
-- with "permission denied". This migration grants exactly what the app needs,
-- explicitly. RLS policies still decide which ROWS each user sees; these grants
-- decide which TABLES/COLUMNS the roles may touch at all. Safe to re-run.

grant usage on schema public to anon, authenticated, service_role;

-- The service role (admin scripts, server jobs) bypasses RLS but still needs table privileges.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;

-- Reference data and public listings
grant select on public.districts to anon, authenticated;
grant select on public.district_listing_counts to anon, authenticated;
grant select on public.organization_contacts to anon, authenticated;
grant select on public.properties to anon, authenticated;
grant select on public.property_images to anon, authenticated;

-- Organizations: public profile columns only (contact columns stay private).
grant select (id, name, slug, type, about, website, logo_url, created_at, updated_at)
  on public.organizations to anon, authenticated;
grant update (name, about, phone, email, website, logo_url) on public.organizations to authenticated;
grant delete on public.organizations to authenticated;

-- Listings management (RLS: organization members / platform admins only)
grant insert, update, delete on public.properties to authenticated;
grant insert, update, delete on public.property_images to authenticated;

-- Enquiries: anyone may send; members read and change status (RLS + column grant).
grant insert on public.enquiries to anon, authenticated;
grant select, delete on public.enquiries to authenticated;
grant update (status) on public.enquiries to authenticated;

-- Favourites
grant select, insert, delete on public.saved_properties to authenticated;

-- Accounts and membership
grant select on public.profiles to authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;
grant select, insert, update, delete on public.organization_members to authenticated;
grant select on public.platform_admins to authenticated;

-- Functions used inside RLS policies must be executable by the caller.
grant execute on function public.is_platform_admin() to anon, authenticated;
grant execute on function public.is_org_member(uuid) to anon, authenticated;
grant execute on function public.has_org_role(uuid, public.org_role[]) to anon, authenticated;
grant execute on function public.shares_organization_with(uuid) to anon, authenticated;
grant execute on function public.can_manage_property(uuid) to anon, authenticated;
grant execute on function public.organization_id_from_path(text) to authenticated;
grant execute on function public.complete_onboarding(text, text, text) to authenticated;
grant execute on function public.my_organizations() to authenticated;

-- ===================== supabase/migrations/20261121000005_listing_management.sql =====================
-- ============================================================================
-- Phase 5: listing management and teams
-- ============================================================================
--   1. Only platform admins can feature a listing (agents can't promote their own).
--   2. Team invitations: owners/admins create a link, the invitee signs in with
--      the invited email and accepts it. No email service needed: the link can
--      be shared by WhatsApp, SMS or email.
--   3. organization_team(): the member list for the team page.
-- Safe to run more than once (applied automatically by .github/workflows/database.yml).

-- 1. Featured listings ---------------------------------------------------------
-- End users (requests with a signed-in user) who aren't platform admins can't
-- change is_featured. Admin scripts using the secret key, and the SQL editor,
-- have no auth.uid() and are unaffected.
create or replace function public.properties_guard_featured()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_platform_admin() then
    if tg_op = 'INSERT' then
      new.is_featured := false;
    else
      new.is_featured := old.is_featured;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists properties_guard_featured on public.properties;
create trigger properties_guard_featured
  before insert or update on public.properties
  for each row execute function public.properties_guard_featured();

-- 2. Invitations ---------------------------------------------------------------
create table if not exists public.organization_invitations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  email            text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  role             public.org_role not null default 'agent' check (role <> 'owner'),
  -- 256 random bits, no extension needed.
  token            text not null unique
                   default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  invited_by       uuid references auth.users (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '14 days',
  accepted_at      timestamptz,
  accepted_by      uuid references auth.users (id) on delete set null
);

-- One open invitation per person per organization.
create unique index if not exists organization_invitations_open_idx
  on public.organization_invitations (organization_id, lower(email)) where accepted_at is null;

alter table public.organization_invitations enable row level security;

drop policy if exists "Owners and admins see their invitations" on public.organization_invitations;
create policy "Owners and admins see their invitations"
  on public.organization_invitations for select to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());

drop policy if exists "Owners and admins invite" on public.organization_invitations;
create policy "Owners and admins invite"
  on public.organization_invitations for insert to authenticated
  with check (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());

drop policy if exists "Owners and admins cancel invitations" on public.organization_invitations;
create policy "Owners and admins cancel invitations"
  on public.organization_invitations for delete to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());

revoke all on public.organization_invitations from anon, authenticated;
grant select, delete on public.organization_invitations to authenticated;
grant insert (organization_id, email, role) on public.organization_invitations to authenticated;
grant all on public.organization_invitations to service_role;

-- What the accept page shows. Anyone holding the link may see it.
create or replace function public.invitation_preview(invite_token text)
returns table (organization_name text, role public.org_role, email text, expired boolean, accepted boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name, i.role, i.email, i.expires_at < now(), i.accepted_at is not null
  from public.organization_invitations i
  join public.organizations o on o.id = i.organization_id
  where i.token = invite_token;
$$;

-- Joins the organization. The signed-in user's email must match the invitation.
-- Errors: OCH01 invalid/used/expired, OCH02 different email, 28000 not signed in.
create or replace function public.accept_invitation(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  user_email text;
  inv public.organization_invitations;
begin
  if uid is null then
    raise exception 'Sign in to accept this invitation' using errcode = '28000';
  end if;

  select * into inv from public.organization_invitations where token = invite_token for update;
  if not found or inv.accepted_at is not null or inv.expires_at < now() then
    raise exception 'This invitation is invalid, already used or expired' using errcode = 'OCH01';
  end if;

  select email into user_email from auth.users where id = uid;
  if lower(inv.email) <> lower(coalesce(user_email, '')) then
    raise exception 'This invitation was sent to a different email address' using errcode = 'OCH02';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (inv.organization_id, uid, inv.role)
  on conflict (organization_id, user_id) do nothing;

  update public.organization_invitations set accepted_at = now(), accepted_by = uid where id = inv.id;
  -- Invited team members skip the onboarding questions.
  update public.profiles set onboarded_at = coalesce(onboarded_at, now()) where id = uid;
  return inv.organization_id;
end;
$$;

-- 3. Team list -----------------------------------------------------------------
-- Members see who is on their team; only owners/admins (and platform admins) see emails.
create or replace function public.organization_team(org uuid)
returns table (user_id uuid, full_name text, email text, role public.org_role, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id,
         p.full_name,
         case when public.has_org_role(org, '{owner,admin}') or public.is_platform_admin() then u.email end,
         m.role,
         m.created_at
  from public.organization_members m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
  where m.organization_id = org
    and (public.is_org_member(org) or public.is_platform_admin())
  order by m.created_at;
$$;

revoke execute on function public.invitation_preview(text) from public;
revoke execute on function public.accept_invitation(text) from public;
revoke execute on function public.organization_team(uuid) from public;
grant execute on function public.invitation_preview(text) to anon, authenticated, service_role;
grant execute on function public.accept_invitation(text) to authenticated, service_role;
grant execute on function public.organization_team(uuid) to authenticated, service_role;

-- ===================== supabase/migrations/20261121000006_fix_new_user_trigger.sql =====================
-- ============================================================================
-- Fix: "Database error creating new user"
-- ============================================================================
-- Re-running migration 1 after migration 3 brings back the original
-- handle_new_user(), which writes profiles.role, a column migration 3 removed.
-- Every sign-up then fails. This restores the current version and makes it
-- defensive: if creating the profile ever fails, the sign-up still succeeds
-- (a warning goes to the Postgres logs) and the profile is created later by
-- onboarding (complete_onboarding inserts it if missing).
-- Safe to run more than once.

alter table public.profiles drop column if exists role;
alter table public.profiles add column if not exists onboarded_at timestamptz;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into public.profiles (id, full_name, phone, avatar_url)
    values (
      new.id,
      coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
      new.raw_user_meta_data ->> 'phone',
      new.raw_user_meta_data ->> 'avatar_url'
    )
    on conflict (id) do nothing;
  exception when others then
    raise warning 'handle_new_user: profile not created for %: % (%)', new.id, sqlerrm, sqlstate;
  end;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profiles for anyone who signed up while sign-ups were broken (none should
-- exist, but this keeps every user with a profile).
insert into public.profiles (id, full_name)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

-- ===================== supabase/migrations/20261121000007_legal_requests.sql =====================
-- ============================================================================
-- Property legal services: requests from buyers, renters and sellers
-- ============================================================================
-- Anyone (guest or signed in) can ask for help: title verification, survey
-- checks, agreements, transfers. Requests are private: only the person who
-- sent one (if signed in) and platform admins can read them. Only platform
-- admins change status (Phase 6 admin tools). Safe to run more than once.

do $$ begin
  create type public.legal_service as enum (
    'title_verification',   -- C of O / R of O, AGIS search, encumbrances
    'survey_verification',  -- survey plan, beacons, land use
    'agreement_review',     -- contract of sale, tenancy agreement, offer letter
    'transfer_consent',     -- deed of assignment, Governor's consent, registration
    'due_diligence'         -- full check of a property, developer or agent
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.legal_request_status as enum ('new', 'in_progress', 'completed', 'closed');
exception when duplicate_object then null; end $$;

create table if not exists public.legal_requests (
  id              uuid primary key default gen_random_uuid(),
  service         public.legal_service not null,
  -- Optional link to a listing on OCHWORLD; otherwise described in `property_details`.
  property_id     uuid references public.properties (id) on delete set null,
  property_details text check (char_length(property_details) <= 500),
  name            text not null check (char_length(name) between 2 and 100),
  email           text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone           text not null check (char_length(phone) <= 20),
  message         text check (char_length(message) <= 2000),
  status          public.legal_request_status not null default 'new',
  -- Set by the trigger from the session, never by the client.
  requester_id    uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists legal_requests_status_idx on public.legal_requests (status, created_at desc);
create index if not exists legal_requests_requester_idx on public.legal_requests (requester_id, created_at desc);

drop trigger if exists legal_requests_set_updated_at on public.legal_requests;
create trigger legal_requests_set_updated_at
  before update on public.legal_requests
  for each row execute function public.set_updated_at();

-- Requester comes from the session; a guest's request has none.
create or replace function public.legal_requests_set_requester()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.requester_id := (select auth.uid());
  new.status := 'new';
  return new;
end;
$$;

drop trigger if exists legal_requests_set_requester on public.legal_requests;
create trigger legal_requests_set_requester
  before insert on public.legal_requests
  for each row execute function public.legal_requests_set_requester();

alter table public.legal_requests enable row level security;

drop policy if exists "Anyone can request legal help" on public.legal_requests;
create policy "Anyone can request legal help"
  on public.legal_requests for insert to anon, authenticated
  with check (
    -- A linked property must be a published listing.
    property_id is null
    or exists (select 1 from public.properties p where p.id = property_id and p.status = 'published')
  );

drop policy if exists "Requesters and platform admins read legal requests" on public.legal_requests;
create policy "Requesters and platform admins read legal requests"
  on public.legal_requests for select to authenticated
  using (requester_id = (select auth.uid()) or public.is_platform_admin());

drop policy if exists "Platform admins update legal requests" on public.legal_requests;
create policy "Platform admins update legal requests"
  on public.legal_requests for update to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

revoke all on public.legal_requests from anon, authenticated;
grant insert (service, property_id, property_details, name, email, phone, message)
  on public.legal_requests to anon, authenticated;
grant select on public.legal_requests to authenticated;
grant update (status) on public.legal_requests to authenticated;
grant all on public.legal_requests to service_role;

-- ===================== supabase/migrations/20261121000008_district_ratings.sql =====================
-- ============================================================================
-- Explore Abuja: district ratings by the OCHWORLD team
-- ============================================================================
-- One score (1-5) per district per category, with a short note explaining it.
-- Everyone can read them; only platform admins (the OCHWORLD team) write them.
-- Unscored categories simply have no row and show as "Not yet rated".
-- Safe to run more than once.

do $$ begin
  create type public.district_rating_category as enum (
    'security', 'road_access', 'electricity', 'infrastructure', 'lifestyle', 'flood_safety', 'traffic_flow'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.district_ratings (
  district_id  smallint not null references public.districts (id) on delete cascade,
  category     public.district_rating_category not null,
  score        smallint not null check (score between 1 and 5),
  note         text check (char_length(note) <= 300),
  updated_by   uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at   timestamptz not null default now(),
  primary key (district_id, category)
);

drop trigger if exists district_ratings_set_updated_at on public.district_ratings;
create trigger district_ratings_set_updated_at
  before update on public.district_ratings
  for each row execute function public.set_updated_at();

alter table public.district_ratings enable row level security;

drop policy if exists "District ratings are public" on public.district_ratings;
create policy "District ratings are public"
  on public.district_ratings for select to anon, authenticated using (true);

drop policy if exists "Platform admins add district ratings" on public.district_ratings;
create policy "Platform admins add district ratings"
  on public.district_ratings for insert to authenticated with check (public.is_platform_admin());

drop policy if exists "Platform admins change district ratings" on public.district_ratings;
create policy "Platform admins change district ratings"
  on public.district_ratings for update to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists "Platform admins remove district ratings" on public.district_ratings;
create policy "Platform admins remove district ratings"
  on public.district_ratings for delete to authenticated using (public.is_platform_admin());

revoke all on public.district_ratings from anon, authenticated;
grant select on public.district_ratings to anon, authenticated;
grant insert (district_id, category, score, note), update (score, note), delete on public.district_ratings to authenticated;
grant all on public.district_ratings to service_role;

-- ===================== supabase/migrations/20261122000009_legal_services_catalogue.sql =====================
-- ============================================================================
-- Legal services catalogue, managed by the OCHWORLD team (platform admins)
-- ============================================================================
-- Each legal service has its own page (/legal-services/<slug>), a card in the
-- homepage carousel, and can be added, edited, hidden or reordered by
-- platform admins without a code change. Requests now point at a service row.
-- Safe to run more than once.

create table if not exists public.legal_services (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  title        text not null check (char_length(title) between 3 and 80),
  -- One of the icon names the site knows (see src/lib/legal/icons.tsx).
  icon         text not null default 'scale'
               check (icon in ('file-search', 'file-text', 'gavel', 'messages', 'key', 'land', 'scale', 'shield', 'building', 'handshake')),
  summary      text not null check (char_length(summary) between 10 and 200),   -- card text
  description  text not null check (char_length(description) <= 2000),          -- page introduction
  covers       text[] not null default '{}',                                   -- "What it covers"
  reasons      text[] not null default '{}',                                   -- "Why you might need it"
  position     integer not null default 0,
  is_published boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists legal_services_order_idx on public.legal_services (is_published, position);

drop trigger if exists legal_services_set_updated_at on public.legal_services;
create trigger legal_services_set_updated_at
  before update on public.legal_services
  for each row execute function public.set_updated_at();

alter table public.legal_services enable row level security;

drop policy if exists "Published legal services are public" on public.legal_services;
create policy "Published legal services are public"
  on public.legal_services for select to anon, authenticated
  using (is_published or public.is_platform_admin());

drop policy if exists "Platform admins manage legal services" on public.legal_services;
create policy "Platform admins manage legal services"
  on public.legal_services for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

revoke all on public.legal_services from anon, authenticated;
grant select on public.legal_services to anon, authenticated;
grant insert, update, delete on public.legal_services to authenticated;
grant all on public.legal_services to service_role;

-- Requests point at a catalogue service. The old fixed `service` column stays
-- for requests made before this migration, and becomes optional.
alter table public.legal_requests add column if not exists service_id uuid references public.legal_services (id) on delete set null;
alter table public.legal_requests alter column service drop not null;
create index if not exists legal_requests_service_idx on public.legal_requests (service_id);
grant insert (service_id) on public.legal_requests to anon, authenticated;

drop policy if exists "Anyone can request legal help" on public.legal_requests;
create policy "Anyone can request legal help"
  on public.legal_requests for insert to anon, authenticated
  with check (
    (service_id is not null or service is not null)
    and (service_id is null or exists (select 1 from public.legal_services s where s.id = service_id and s.is_published))
    and (property_id is null or exists (select 1 from public.properties p where p.id = property_id and p.status = 'published'))
  );

-- The first six services. Only inserted if missing, so admins' edits are never overwritten.
insert into public.legal_services (slug, title, icon, summary, description, covers, reasons, position) values
(
  'property-due-diligence', 'Property Due Diligence', 'file-search',
  'Find out everything about a property, its seller and its papers before you commit any money.',
  'Due diligence is the full background check on a property before you buy, lease or invest. A property lawyer confirms who really owns it, that the title documents are genuine, that the land use allows what you plan to do, and that nothing on record (a dispute, a revocation, a mortgage) puts your money at risk.',
  array[
    'Title search at AGIS (Abuja Geographic Information Systems)',
    'Verification of the C of O or R of O and the survey plan',
    'Checks for encumbrances, revocations, disputes and outstanding charges',
    'Confirmation of the approved land use and building approvals',
    'Checks on the seller, agent or developer',
    'A written report of the findings and risks in plain English'
  ],
  array[
    'You are about to pay a deposit or the full price for land or a house',
    'You are buying off-plan from a developer',
    'The seller is in a hurry or the price looks too good to be true',
    'You are buying from abroad and cannot inspect the documents yourself'
  ],
  10
),
(
  'documentation', 'Documentation', 'file-text',
  'Have the right contracts and deeds drafted or reviewed, so every deal is properly written down.',
  'Property deals in Abuja involve several documents, and a badly drafted one can cost you the property. A lawyer drafts or reviews them so your interests are protected and the documents are accepted when you register the transaction.',
  array[
    'Contracts of sale and offer letters',
    'Deeds of assignment, sublease and gift',
    'Powers of attorney',
    'Off-plan and development agreements',
    'Applications for the Minister''s consent and registration at AGIS',
    'Review of documents prepared by the other side'
  ],
  array[
    'You have agreed a price and need the sale written up properly',
    'The seller has given you documents to sign and you want them checked',
    'You need the property transferred into your name after buying',
    'You are entering a joint venture with a developer'
  ],
  20
),
(
  'property-litigation', 'Property Litigation', 'gavel',
  'Get representation when a property dispute ends up in court or needs to be settled.',
  'When negotiation fails, a property lawyer can represent you in court or in mediation. Common cases include ownership disputes, double sales, trespass, breach of a sale or development agreement, and recovery of possession from tenants.',
  array[
    'Ownership and title disputes, including double allocations',
    'Trespass and encroachment on your land',
    'Breach of contract by a seller, buyer or developer',
    'Recovery of premises from tenants',
    'Mediation and settlement before going to court',
    'Representation in the FCT High Court and other courts'
  ],
  array[
    'Someone else claims the land or property you paid for',
    'A developer has not delivered what was agreed',
    'A tenant refuses to leave after proper notice',
    'You have received a court process about a property'
  ],
  30
),
(
  'legal-consultation', 'Legal Consultation', 'messages',
  'Speak with a property lawyer about your situation and understand your options.',
  'Not sure what you need yet? A consultation gives you a property lawyer''s view on your situation: the risks, your rights and the next steps, before you spend money or sign anything.',
  array[
    'A one-to-one consultation, in person, by phone or online',
    'A review of the documents you already have',
    'Explanation of your rights and obligations',
    'Recommended next steps and estimated costs'
  ],
  array[
    'You are new to buying property in Abuja',
    'You have inherited a property and are not sure what to do',
    'You want a second opinion before signing',
    'You are unsure which service you need'
  ],
  40
),
(
  'tenancy-matters', 'Tenancy Matters', 'key',
  'Tenancy agreements, rent disputes and recovering possession, handled properly for landlords and tenants.',
  'Renting in Abuja is governed by the tenancy agreement and the law on recovery of premises. A lawyer helps landlords and tenants put fair agreements in place and resolve disputes the right way.',
  array[
    'Drafting and reviewing tenancy and lease agreements',
    'Rent reviews, renewals and service charge questions',
    'Notices to quit and the correct notice periods',
    'Recovery of premises and rent arrears',
    'Advice for tenants facing eviction or unfair terms'
  ],
  array[
    'You are letting out a property and need a solid agreement',
    'Your landlord wants to raise the rent or end the tenancy',
    'A tenant owes rent or will not leave',
    'You are renting commercial space and want the lease checked'
  ],
  50
),
(
  'land-and-title-matters', 'Land and Title Matters', 'land',
  'Title searches, C of O processing, regularisation and Minister''s consent for land in the FCT.',
  'In the FCT, land is held from the Federal Government and titles are managed by AGIS. A lawyer can check a title, help you get or regularise your papers, and process consent so the land is fully and legally yours.',
  array[
    'Title searches and verification at AGIS',
    'Processing of the Certificate of Occupancy (C of O)',
    'Regularisation and recertification of title documents',
    'Minister''s consent for transfers and mortgages',
    'Change of land use and other title applications'
  ],
  array[
    'You hold an offer letter or R of O and want a C of O',
    'Your documents were issued by an area council and need regularising',
    'You bought land and need the transfer recognised',
    'You want to use land for a different purpose than approved'
  ],
  60
)
on conflict (slug) do nothing;

-- ===================== supabase/migrations/20261122000010_legal_service_images.sql =====================
-- ============================================================================
-- Legal services: a picture for each service
-- ============================================================================
-- Optional image URL (Supabase Storage, uploaded by platform admins later).
-- When empty, the site uses the default photo bundled with the site
-- (public/images/legal/<slug>.jpg). Safe to run more than once.

alter table public.legal_services add column if not exists image_url text;

do $$ begin
  alter table public.legal_services add constraint legal_services_image_url_check
    check (image_url is null or (image_url ~ '^https://' and char_length(image_url) <= 500));
exception when duplicate_object then null; end $$;

-- ===================== supabase/migrations/20261129000011_homepage_layers.sql =====================
-- ============================================================================
-- Homepage layers (29 Nov 2026): hot deals, short-lets, premium partners and
-- property-support services
-- ============================================================================
-- Safe to run more than once.

-- 1. Short-lets: rent can now be priced per night ("day").
alter type public.rent_period add value if not exists 'day';

-- 2. Hot deals: a short offer label on a listing ("No agency fee", "10% off",
--    "Payment plan"). Like `is_featured`, only the OCHWORLD team sets it, so a
--    deal on the homepage is something we have checked (and can sell later).
alter table public.properties
  add column if not exists deal_label text check (char_length(deal_label) between 3 and 40);

create index if not exists properties_deals_idx on public.properties (published_at desc)
  where deal_label is not null and status = 'published';

create or replace function public.properties_guard_featured()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Featured placement and deal labels are set by platform admins only. For
  -- anyone else they are silently kept as they were (or cleared on insert).
  if (select auth.uid()) is not null and not public.is_platform_admin() then
    if tg_op = 'INSERT' then
      new.is_featured := false;
      new.deal_label := null;
    else
      new.is_featured := old.is_featured;
      new.deal_label := old.deal_label;
    end if;
  end if;
  return new;
end;
$$;

-- 3. Premium partners: organizations the OCHWORLD team shows on the homepage.
--    Members cannot set it (it is not in their update grant).
alter table public.organizations
  add column if not exists is_premium_partner boolean not null default false;
grant select (is_premium_partner) on public.organizations to anon, authenticated;

-- 4. Property-support services live in the same catalogue as legal services,
--    with a kind, so each gets its own page and request form.
alter table public.legal_services
  add column if not exists kind text not null default 'legal' check (kind in ('legal', 'property'));

insert into public.legal_services (slug, title, icon, summary, description, covers, reasons, position, kind) values
(
  'mortgage-assistance', 'Mortgage Assistance', 'handshake',
  'Get help comparing mortgage options and preparing your application for a home in Abuja.',
  'Buying with a mortgage in Nigeria means choosing between banks, mortgage banks and the National Housing Fund, and gathering a lot of paperwork. We connect you with a mortgage adviser who explains your options and helps you prepare a strong application.',
  array[
    'An explanation of the mortgage options open to you',
    'What you can afford, based on your income and deposit',
    'The documents lenders ask for, and help gathering them',
    'Checks that the property can be used as security for a loan'
  ],
  array[
    'You want to buy but cannot pay the full price at once',
    'You are not sure which lender or scheme suits you',
    'Your application was turned down and you want to know why'
  ],
  70, 'property'
),
(
  'property-inspection', 'Property Inspection', 'shield',
  'Have a property inspected before you pay, so you know its true condition.',
  'Photos can hide cracks, leaks and poor finishing. An inspector visits the property, checks the structure, roof, plumbing, electrics and surroundings, and gives you a written report with photos before you commit.',
  array[
    'A visit to the property at a time that suits you',
    'Checks of structure, roof, plumbing, electrics and drainage',
    'Confirmation that the property matches the listing',
    'A written report with photos'
  ],
  array[
    'You cannot visit the property yourself, for example from abroad',
    'You are about to pay rent or a deposit',
    'You are buying an older or uncompleted building'
  ],
  80, 'property'
),
(
  'property-management', 'Property Management', 'building',
  'Let a professional find tenants, collect rent and look after your property.',
  'Managing a property takes time: finding reliable tenants, collecting rent, handling repairs and keeping records. A property manager does this for you and reports back regularly.',
  array[
    'Finding and checking tenants',
    'Rent collection and reminders',
    'Repairs and maintenance',
    'Regular reports to the owner'
  ],
  array[
    'You own a property but live outside Abuja or abroad',
    'You are tired of chasing rent',
    'You own several units and need them looked after'
  ],
  90, 'property'
)
on conflict (slug) do nothing;

-- 5. Sample data only: give three clearly labelled sample listings a deal label
--    so the Hot deals section can be seen before real deals exist. Real
--    listings are never touched.
update public.properties set deal_label = 'No agency fee'
  where slug = 'sample-3-bed-bungalow-lokogoma' and deal_label is null;
update public.properties set deal_label = 'Payment plan available'
  where slug = 'sample-4-bed-terrace-gwarinpa' and deal_label is null;
update public.properties set deal_label = 'Price reduced'
  where slug = 'sample-2-bed-apartment-jabi' and deal_label is null;

-- ===================== supabase/migrations/20261201000012_landlord_tools.sql =====================
-- Landlord and organization listing tools: deduplicated views, analytics,
-- atomic photo ordering and multi-listing status changes.

create table if not exists public.property_views (
  property_id uuid not null references public.properties (id) on delete cascade,
  visitor_id uuid not null,
  viewed_on date not null default (timezone('utc', now()))::date,
  created_at timestamptz not null default now(),
  primary key (property_id, visitor_id, viewed_on)
);

create index if not exists property_views_property_idx on public.property_views (property_id);
alter table public.property_views enable row level security;
revoke all on public.property_views from anon, authenticated;
grant all on public.property_views to service_role;

comment on table public.property_views is
  'One view per browser identifier, per published property, per UTC day. Accessed only through guarded RPCs.';

create or replace function public.record_property_view(property_uuid uuid, visitor_uuid uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.property_views (property_id, visitor_id)
  select p.id, visitor_uuid
  from public.properties p
  where p.id = property_uuid
    and p.status = 'published'
    and visitor_uuid is not null
  on conflict (property_id, visitor_id, viewed_on) do nothing;
$$;
revoke all on function public.record_property_view(uuid, uuid) from public;
grant execute on function public.record_property_view(uuid, uuid) to anon, authenticated;

create or replace function public.get_listing_analytics(org_uuid uuid)
returns table (property_id uuid, view_count bigint, enquiry_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_org_member(org_uuid) and not public.is_platform_admin() then
    raise insufficient_privilege using message = 'Organization access required';
  end if;

  return query
    select p.id,
      (select count(*) from public.property_views v where v.property_id = p.id),
      (select count(*) from public.enquiries e where e.property_id = p.id)
    from public.properties p
    where p.organization_id = org_uuid;
end;
$$;
revoke all on function public.get_listing_analytics(uuid) from public, anon;
grant execute on function public.get_listing_analytics(uuid) to authenticated;

create or replace function public.reorder_property_images(property_uuid uuid, image_ids uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  expected_count bigint;
  provided_count bigint;
  changed_count bigint;
begin
  if not public.can_manage_property(property_uuid) then
    raise insufficient_privilege using message = 'Listing access required';
  end if;

  select count(*) into expected_count
  from public.property_images i
  where i.property_id = property_uuid;

  select count(distinct submitted.id) into provided_count
  from unnest(coalesce(image_ids, array[]::uuid[])) as submitted(id);

  if coalesce(cardinality(image_ids), 0) <> expected_count or provided_count <> expected_count then
    raise invalid_parameter_value using message = 'Photo order must include every photo once';
  end if;

  update public.property_images i
  set position = ordered.position - 1
  from unnest(image_ids) with ordinality as ordered(id, position)
  where i.id = ordered.id and i.property_id = property_uuid;

  get diagnostics changed_count = row_count;
  if changed_count <> expected_count then
    raise invalid_parameter_value using message = 'Photo order contains an image from another listing';
  end if;
end;
$$;
revoke all on function public.reorder_property_images(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_property_images(uuid, uuid[]) to authenticated;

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

  select count(*) into matched_count
  from public.properties p
  where p.id = any(property_ids)
    and (public.is_org_member(p.organization_id) or public.is_platform_admin());
  if matched_count <> requested_count then
    raise insufficient_privilege using message = 'All selected listings must belong to your organizations';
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

-- ===================== supabase/migrations/20261210000013_inspection_booking.sql =====================
-- Migration 13: inspection booking.
-- Customers pick a free time, the database reserves the property, a property
-- assistant and (if asked) a vehicle for a short hold, and the booking is
-- confirmed once paid. See docs/inspection-scheduling.md.
--
-- Double bookings are prevented by the database itself:
--   * an exclusion constraint refuses two overlapping live reservations of the
--     same property / assistant / vehicle;
--   * every function that reserves takes one transaction-level advisory lock,
--     so availability checks (including travel gaps) and inserts never
--     interleave.
-- Customers never write these tables directly; only the functions below do.
-- Safe to run twice.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

do $$ begin
  create type public.inspection_status as enum ('held', 'confirmed', 'completed', 'no_show', 'cancelled', 'expired');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.inspection_payment_status as enum ('unpaid', 'pending', 'paid', 'refund_due', 'refunded', 'not_required');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.inspection_resource as enum ('property', 'assistant', 'vehicle');
exception when duplicate_object then null; end $$;

-- ───────────────────────────── Rules (admin-editable) ─────────────────────────────

create table if not exists public.inspection_settings (
  id boolean primary key default true check (id),
  time_zone text not null default 'Africa/Lagos',
  slot_step_minutes int not null default 30 check (slot_step_minutes between 5 and 240),
  hold_minutes int not null default 15 check (hold_minutes between 2 and 120),
  min_notice_hours int not null default 12 check (min_notice_hours between 0 and 336),
  max_advance_days int not null default 30 check (max_advance_days between 1 and 365),
  travel_buffer_minutes int not null default 30 check (travel_buffer_minutes between 0 and 480),
  same_district_travel_minutes int not null default 15 check (same_district_travel_minutes between 0 and 480),
  transport_price int not null default 5000 check (transport_price >= 0),
  transport_lead_minutes int not null default 45 check (transport_lead_minutes between 0 and 480),
  transport_return_minutes int not null default 45 check (transport_return_minutes between 0 and 480),
  cancellation_cutoff_hours int not null default 24 check (cancellation_cutoff_hours between 0 and 336),
  allow_group_inspections boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.inspection_settings (id) values (true) on conflict do nothing;

-- 0 = Sunday … 6 = Saturday. Null times = closed that day.
create table if not exists public.inspection_operating_hours (
  weekday smallint primary key check (weekday between 0 and 6),
  opens_at time,
  closes_at time,
  check ((opens_at is null) = (closes_at is null)),
  check (opens_at is null or opens_at < closes_at)
);
insert into public.inspection_operating_hours (weekday, opens_at, closes_at) values
  (0, null, null), (1, '09:00', '17:00'), (2, '09:00', '17:00'), (3, '09:00', '17:00'),
  (4, '09:00', '17:00'), (5, '09:00', '17:00'), (6, '10:00', '15:00')
on conflict do nothing;

create table if not exists public.inspection_closures (
  day date primary key,
  reason text check (char_length(reason) <= 120)
);

create table if not exists public.inspection_types (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (char_length(name) between 2 and 80),
  description text check (char_length(description) <= 300),
  duration_minutes int not null check (duration_minutes between 10 and 480),
  prep_minutes int not null default 0 check (prep_minutes between 0 and 240),
  price int not null check (price >= 0),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
-- Starting prices are placeholders for the operations team to change.
insert into public.inspection_types (slug, name, description, duration_minutes, prep_minutes, price, sort_order) values
  ('standard', 'Standard inspection', 'A guided visit to the property with an OCHWORLD property assistant.', 45, 15, 10000, 1),
  ('land', 'Land inspection', 'A visit to the plot to see its location, access and boundaries.', 90, 15, 20000, 2)
on conflict (slug) do nothing;

-- Minutes to drive between districts. Missing pairs use the default buffer.
create table if not exists public.inspection_travel_times (
  from_district_id smallint not null references public.districts (id) on delete cascade,
  to_district_id smallint not null references public.districts (id) on delete cascade,
  minutes int not null check (minutes between 0 and 480),
  primary key (from_district_id, to_district_id)
);

-- Per-property override of "allow group inspections" (admins only).
create table if not exists public.inspection_property_rules (
  property_id uuid primary key references public.properties (id) on delete cascade,
  allow_group_inspections boolean not null
);

-- ───────────────────────────── Resources ─────────────────────────────

create table if not exists public.inspection_assistants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  name text not null check (char_length(name) between 2 and 100),
  phone text check (char_length(phone) <= 20),
  base_district_id smallint references public.districts (id) on delete set null,
  work_days smallint[] not null default '{1,2,3,4,5,6}',
  starts_at time not null default '09:00',
  ends_at time not null default '17:00',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (starts_at < ends_at),
  check (work_days <@ '{0,1,2,3,4,5,6}'::smallint[])
);

create table if not exists public.inspection_vehicles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  seats int not null default 4 check (seats between 1 and 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Leave, sick days, servicing: periods an assistant or vehicle can't work.
create table if not exists public.inspection_time_off (
  id uuid primary key default gen_random_uuid(),
  resource public.inspection_resource not null check (resource <> 'property'),
  resource_id uuid not null,
  period tstzrange not null check (not isempty(period)),
  reason text check (char_length(reason) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists inspection_time_off_resource_idx on public.inspection_time_off (resource, resource_id);

-- ───────────────────────────── Bookings ─────────────────────────────

create table if not exists public.inspection_bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('INS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  property_id uuid not null references public.properties (id) on delete cascade,
  customer_id uuid not null references auth.users (id) on delete cascade,
  inspection_type_id uuid not null references public.inspection_types (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.inspection_status not null default 'held',
  hold_expires_at timestamptz,
  assistant_id uuid references public.inspection_assistants (id) on delete set null,
  needs_transport boolean not null default false,
  vehicle_id uuid references public.inspection_vehicles (id) on delete set null,
  pickup_details text check (char_length(pickup_details) <= 300),
  contact_name text not null check (char_length(contact_name) between 2 and 100),
  contact_phone text not null check (char_length(contact_phone) between 7 and 20),
  contact_email text,
  inspection_price int not null check (inspection_price >= 0),
  transport_price int not null default 0 check (transport_price >= 0),
  total_price int generated always as (inspection_price + transport_price) stored,
  payment_status public.inspection_payment_status not null default 'unpaid',
  payment_reference text,
  -- Something the operations team must look at, e.g. 'paid_needs_new_time'.
  needs_attention text,
  idempotency_key uuid not null,
  cancel_reason text check (char_length(cancel_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (not needs_transport or pickup_details is not null),
  unique (customer_id, idempotency_key)
);
create index if not exists inspection_bookings_starts_idx on public.inspection_bookings (starts_at);
create index if not exists inspection_bookings_customer_idx on public.inspection_bookings (customer_id, created_at desc);
create index if not exists inspection_bookings_property_idx on public.inspection_bookings (property_id);
create index if not exists inspection_bookings_status_idx on public.inspection_bookings (status);

-- What each booking occupies. Live = active and (no expiry or not yet expired).
create table if not exists public.inspection_reservations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.inspection_bookings (id) on delete cascade,
  resource public.inspection_resource not null,
  resource_id uuid not null,
  -- Where the job is, for travel gaps between an assistant's jobs.
  district_id smallint,
  period tstzrange not null check (not isempty(period)),
  is_active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
do $$ begin
  alter table public.inspection_reservations
    add constraint inspection_reservations_no_overlap
    exclude using gist (resource with =, resource_id with =, period with &&) where (is_active);
exception when duplicate_object or duplicate_table then null; end $$;
create index if not exists inspection_reservations_booking_idx on public.inspection_reservations (booking_id);

create table if not exists public.inspection_payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.inspection_bookings (id) on delete cascade,
  provider text not null default 'paystack',
  reference text not null unique,
  amount int not null,
  raw jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.inspection_booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.inspection_bookings (id) on delete cascade,
  actor_id uuid,
  event text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists inspection_booking_events_booking_idx on public.inspection_booking_events (booking_id, created_at);

-- Server-only token for recording payments (hash only; set with scripts/payment-token.mjs).
create schema if not exists private;
revoke all on schema private from public;
create table if not exists private.payment_server_token (
  id boolean primary key default true check (id),
  token_hash bytea not null,
  updated_at timestamptz not null default now()
);

-- ───────────────────────────── History trigger ─────────────────────────────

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
    values (new.id, auth.uid(), 'status', jsonb_build_object('from', old.status, 'to', new.status));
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
  return new;
end $$;

drop trigger if exists inspection_booking_insert_log on public.inspection_bookings;
create trigger inspection_booking_insert_log after insert on public.inspection_bookings
  for each row execute function public.log_inspection_booking_change();
drop trigger if exists inspection_booking_update_log on public.inspection_bookings;
create trigger inspection_booking_update_log before update on public.inspection_bookings
  for each row execute function public.log_inspection_booking_change();

-- ───────────────────────────── Availability helpers (internal) ─────────────────────────────

create or replace function public.inspection_travel_minutes(a smallint, b smallint)
returns int language sql stable security definer set search_path = public as $$
  select case
    when a is null or b is null then s.travel_buffer_minutes
    else coalesce(
      (select minutes from public.inspection_travel_times where from_district_id = a and to_district_id = b),
      (select minutes from public.inspection_travel_times where from_district_id = b and to_district_id = a),
      case when a = b then s.same_district_travel_minutes else s.travel_buffer_minutes end)
  end
  from public.inspection_settings s where s.id
$$;

-- Why a time can't be booked (null = fine): notice, advance limit, closures, opening hours.
create or replace function public.inspection_slot_problem(p_start timestamptz, p_end timestamptz)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  s public.inspection_settings;
  oh public.inspection_operating_hours;
  ls timestamp;
  le timestamp;
begin
  select * into s from public.inspection_settings where id;
  if p_start < now() + make_interval(hours => s.min_notice_hours) then return 'too_soon'; end if;
  if p_start > now() + make_interval(days => s.max_advance_days) then return 'too_far'; end if;
  ls := p_start at time zone s.time_zone;
  le := p_end at time zone s.time_zone;
  if exists (select 1 from public.inspection_closures where day = ls::date) then return 'closed'; end if;
  select * into oh from public.inspection_operating_hours where weekday = extract(dow from ls)::smallint;
  if oh.opens_at is null then return 'closed'; end if;
  if le::date <> ls::date or ls::time < oh.opens_at or le::time > oh.closes_at then return 'outside_hours'; end if;
  return null;
end $$;

create or replace function public.inspection_property_is_free(p_property uuid, p_start timestamptz, p_end timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
      (select allow_group_inspections from public.inspection_property_rules where property_id = p_property),
      (select allow_group_inspections from public.inspection_settings where id))
    or not exists (
      select 1 from public.inspection_reservations r
      where r.resource = 'property' and r.resource_id = p_property and r.is_active
        and (r.expires_at is null or r.expires_at > now())
        and r.period && tstzrange(p_start, p_end))
$$;

-- Free = active, working that day and time, not on leave, and the travel gap
-- to every other live job of theirs fits (before AND after).
create or replace function public.inspection_assistant_is_free(
  p_assistant uuid, p_start timestamptz, p_end timestamptz, p_prep int, p_district smallint)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  a public.inspection_assistants;
  tz text;
  ls timestamp;
  le timestamp;
begin
  select * into a from public.inspection_assistants where id = p_assistant and is_active;
  if not found then return false; end if;
  select time_zone into tz from public.inspection_settings where id;
  ls := (p_start - make_interval(mins => p_prep)) at time zone tz;
  le := p_end at time zone tz;
  if le::date <> ls::date then return false; end if;
  if not (extract(dow from ls)::smallint = any (a.work_days)) then return false; end if;
  if ls::time < a.starts_at or le::time > a.ends_at then return false; end if;
  if exists (
    select 1 from public.inspection_time_off t
    where t.resource = 'assistant' and t.resource_id = p_assistant
      and t.period && tstzrange(p_start - make_interval(mins => p_prep), p_end)
  ) then return false; end if;
  return not exists (
    select 1 from public.inspection_reservations r
    where r.resource = 'assistant' and r.resource_id = p_assistant and r.is_active
      and (r.expires_at is null or r.expires_at > now())
      and r.period && tstzrange(
        p_start - make_interval(mins => p_prep + public.inspection_travel_minutes(r.district_id, p_district)),
        p_end + make_interval(mins => public.inspection_travel_minutes(p_district, r.district_id)))
  );
end $$;

create or replace function public.inspection_vehicle_is_free(p_vehicle uuid, p_from timestamptz, p_to timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.inspection_vehicles where id = p_vehicle and is_active)
    and not exists (
      select 1 from public.inspection_time_off t
      where t.resource = 'vehicle' and t.resource_id = p_vehicle and t.period && tstzrange(p_from, p_to))
    and not exists (
      select 1 from public.inspection_reservations r
      where r.resource = 'vehicle' and r.resource_id = p_vehicle and r.is_active
        and (r.expires_at is null or r.expires_at > now())
        and r.period && tstzrange(p_from, p_to))
$$;

-- Best free assistant: the preferred one if free, then fewest jobs around that
-- time, then shortest drive from their base district.
create or replace function public.inspection_pick_assistant(
  p_start timestamptz, p_end timestamptz, p_prep int, p_district smallint, p_prefer uuid default null)
returns uuid language sql stable security definer set search_path = public as $$
  select a.id from public.inspection_assistants a
  where a.is_active and public.inspection_assistant_is_free(a.id, p_start, p_end, p_prep, p_district)
  order by (a.id = p_prefer) desc nulls last,
    (select count(*) from public.inspection_reservations r
      where r.resource = 'assistant' and r.resource_id = a.id and r.is_active
        and (r.expires_at is null or r.expires_at > now())
        and r.period && tstzrange(p_start - interval '12 hours', p_end + interval '12 hours')),
    public.inspection_travel_minutes(a.base_district_id, p_district),
    a.name
  limit 1
$$;

create or replace function public.inspection_pick_vehicle(p_from timestamptz, p_to timestamptz, p_prefer uuid default null)
returns uuid language sql stable security definer set search_path = public as $$
  select v.id from public.inspection_vehicles v
  where v.is_active and public.inspection_vehicle_is_free(v.id, p_from, p_to)
  order by (v.id = p_prefer) desc nulls last, v.name
  limit 1
$$;

-- Reserves everything a booking needs at p_start. The caller must hold the
-- scheduling lock and have released the booking's previous reservations.
-- Returns false (and changes nothing) when it can't.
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
    if v is null then return false; end if;
  end if;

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

  update public.inspection_bookings
  set starts_at = p_start, ends_at = e, assistant_id = a, vehicle_id = v
  where id = b.id;
  return true;
end $$;

create or replace function public.inspection_lock()
returns void language sql volatile security definer set search_path = public as $$
  select pg_advisory_xact_lock(hashtext('ochworld.inspection_scheduling'))
$$;

-- Marks run-out holds as expired and frees what they held. Run by every
-- booking call and, where pg_cron exists, every minute.
create or replace function public.release_expired_inspection_holds()
returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  with x as (
    update public.inspection_bookings set status = 'expired'
    where status = 'held' and hold_expires_at <= now()
    returning id
  )
  update public.inspection_reservations r set is_active = false
  from x where r.booking_id = x.id and r.is_active;
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────────────────────── Public functions ─────────────────────────────

-- Free start times on one day (read-only; writes nothing).
create or replace function public.inspection_available_slots(p_property uuid, p_type uuid, p_day date)
returns table (starts_at timestamptz, ends_at timestamptz, transport_available boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  s public.inspection_settings;
  t public.inspection_types;
  oh public.inspection_operating_hours;
  d smallint;
  cur timestamptz;
  fin timestamptz;
  e timestamptz;
begin
  select * into s from public.inspection_settings where id;
  select * into t from public.inspection_types where id = p_type and is_active;
  if not found then return; end if;
  select district_id into d from public.properties where id = p_property and status = 'published';
  if not found then return; end if;
  select * into oh from public.inspection_operating_hours where weekday = extract(dow from p_day)::smallint;
  if oh.opens_at is null then return; end if;
  cur := (p_day + oh.opens_at) at time zone s.time_zone;
  fin := (p_day + oh.closes_at) at time zone s.time_zone;
  while cur + make_interval(mins => t.duration_minutes) <= fin loop
    e := cur + make_interval(mins => t.duration_minutes);
    if public.inspection_slot_problem(cur, e) is null
       and public.inspection_property_is_free(p_property, cur, e)
       and public.inspection_pick_assistant(cur, e, t.prep_minutes, d) is not null then
      starts_at := cur;
      ends_at := e;
      transport_available := public.inspection_pick_vehicle(
        cur - make_interval(mins => s.transport_lead_minutes), e + make_interval(mins => s.transport_return_minutes)) is not null;
      return next;
    end if;
    cur := cur + make_interval(mins => s.slot_step_minutes);
  end loop;
end $$;

-- Days in a range that have at least one free time (for greying out the calendar).
create or replace function public.inspection_available_days(p_property uuid, p_type uuid, p_from date, p_days int)
returns table (day date, slots int)
language sql stable security definer set search_path = public as $$
  select g::date, (select count(*)::int from public.inspection_available_slots(p_property, p_type, g::date))
  from generate_series(p_from, p_from + least(greatest(p_days, 1), 62) - 1, interval '1 day') g
$$;

-- Step 1 for a customer: hold a time. Returns the booking id.
-- Errors (message): sign_in_required, unknown_inspection_type, property_unavailable,
-- invalid_details, slot_unavailable (detail = reason), transport_unavailable.
create or replace function public.hold_inspection(
  p_property uuid, p_type uuid, p_starts_at timestamptz, p_needs_transport boolean,
  p_pickup text, p_contact_name text, p_contact_phone text, p_idempotency_key uuid)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  s public.inspection_settings;
  t public.inspection_types;
  existing uuid;
  problem text;
  b uuid;
  expires timestamptz;
  email text;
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
  if not exists (select 1 from public.properties where id = p_property and status = 'published') then
    raise exception 'property_unavailable' using errcode = 'P0002';
  end if;
  if p_contact_name is null or char_length(trim(p_contact_name)) < 2
     or p_contact_phone is null or char_length(trim(p_contact_phone)) < 7
     or (p_needs_transport and coalesce(trim(p_pickup), '') = '') then
    raise exception 'invalid_details' using errcode = '22023';
  end if;

  problem := public.inspection_slot_problem(p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes));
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
    inspection_price, transport_price, payment_status, idempotency_key)
  values (
    p_property, uid, t.id, p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes), 'held', expires,
    coalesce(p_needs_transport, false), nullif(trim(p_pickup), ''), trim(p_contact_name), trim(p_contact_phone), email,
    t.price, case when p_needs_transport then s.transport_price else 0 end,
    (case when t.price + (case when p_needs_transport then s.transport_price else 0 end) = 0 then 'not_required' else 'unpaid' end)::public.inspection_payment_status,
    p_idempotency_key)
  returning id into b;

  if not public.inspection_reserve(b, p_starts_at, null, null, expires) then
    if p_needs_transport and public.inspection_property_is_free(p_property, p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes)) then
      raise exception 'transport_unavailable' using errcode = 'P0001';
    end if;
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';
  end if;
  return b;
end $$;

-- Free inspections (price 0) are confirmed without payment.
create or replace function public.confirm_free_inspection(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  perform public.inspection_lock();
  perform public.release_expired_inspection_holds();
  select * into b from public.inspection_bookings where id = p_booking and customer_id = auth.uid() for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status <> 'held' then raise exception 'hold_expired' using errcode = 'P0001'; end if;
  if b.total_price <> 0 then raise exception 'payment_required' using errcode = 'P0001'; end if;
  update public.inspection_reservations set expires_at = null where booking_id = b.id and is_active;
  update public.inspection_bookings set status = 'confirmed', hold_expires_at = null where id = b.id;
end $$;

-- Step 2: start paying. Gives the server what Paystack needs.
create or replace function public.begin_inspection_payment(p_booking uuid)
returns table (payment_reference text, amount int, email text)
language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings; ref text;
begin
  perform public.release_expired_inspection_holds();
  select * into b from public.inspection_bookings where id = p_booking and customer_id = auth.uid() for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status <> 'held' then raise exception 'hold_expired' using errcode = 'P0001'; end if;
  if b.total_price = 0 then raise exception 'payment_not_required' using errcode = 'P0001'; end if;
  ref := b.reference || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  update public.inspection_bookings set payment_status = 'pending', payment_reference = ref where id = b.id;
  payment_reference := ref;
  amount := b.total_price;
  email := b.contact_email;
  return next;
end $$;

-- Called by the website's server only (it proves itself with the server token)
-- after Paystack confirmed the payment. Safe to call more than once.
-- Returns: confirmed, duplicate, underpaid, paid_needs_new_time, refund_due, already_paid.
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

-- Move a booking to a new time. The new time is reserved before the old one
-- is let go; if it can't be, nothing changes.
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

create or replace function public.cancel_inspection(p_booking uuid, p_reason text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  b public.inspection_bookings;
  s public.inspection_settings;
  admin boolean := public.is_platform_admin();
begin
  perform public.inspection_lock();
  select * into b from public.inspection_bookings where id = p_booking for update;
  if not found or (b.customer_id <> auth.uid() and not admin) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status not in ('held', 'confirmed', 'expired') then raise exception 'cannot_cancel' using errcode = 'P0001'; end if;
  select * into s from public.inspection_settings where id;
  update public.inspection_reservations set is_active = false where booking_id = b.id and is_active;
  update public.inspection_bookings
  set status = 'cancelled',
      cancel_reason = left(nullif(trim(p_reason), ''), 300),
      payment_status = case when payment_status = 'paid' then 'refund_due'::public.inspection_payment_status else payment_status end,
      needs_attention = case
        when payment_status = 'paid' and not admin and b.starts_at < now() + make_interval(hours => s.cancellation_cutoff_hours)
          then 'late_cancellation_refund_check'
        when payment_status = 'paid' then 'refund_due'
        else null end
  where id = b.id;
end $$;

-- ── Operations team (platform admins) ──

create or replace function public.assign_inspection_resources(p_booking uuid, p_assistant uuid, p_vehicle uuid default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform public.inspection_lock();
  select * into b from public.inspection_bookings where id = p_booking for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status not in ('held', 'confirmed') then raise exception 'cannot_change' using errcode = 'P0001'; end if;
  update public.inspection_reservations set is_active = false where booking_id = b.id and is_active;
  if not public.inspection_reserve(b.id, b.starts_at, p_assistant, coalesce(p_vehicle, b.vehicle_id),
       case when b.status = 'held' then b.hold_expires_at end, true) then
    raise exception 'resource_unavailable' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.set_inspection_outcome(p_booking uuid, p_status public.inspection_status)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_status not in ('completed', 'no_show') then raise exception 'invalid_status' using errcode = '22023'; end if;
  update public.inspection_bookings set status = p_status
  where id = p_booking and status = 'confirmed' and starts_at <= now();
  if not found then raise exception 'cannot_change' using errcode = 'P0001'; end if;
end $$;

create or replace function public.mark_inspection_refunded(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.inspection_bookings set payment_status = 'refunded', needs_attention = null
  where id = p_booking and payment_status = 'refund_due';
  if not found then raise exception 'cannot_change' using errcode = 'P0001'; end if;
end $$;

-- Upcoming bookings the operations team must fix (admins only; others get no rows).
create or replace function public.inspection_conflicts()
returns table (booking_id uuid, reason text)
language sql stable security definer set search_path = public as $$
  select b.id, case when a.id is null then 'No assistant assigned'
                    when not a.is_active then 'Assistant is no longer active'
                    else 'Assistant has time off during this inspection' end
  from public.inspection_bookings b
  left join public.inspection_assistants a on a.id = b.assistant_id
  where public.is_platform_admin() and b.status in ('held', 'confirmed') and b.ends_at > now()
    and (a.id is null or not a.is_active or exists (
      select 1 from public.inspection_time_off t
      where t.resource = 'assistant' and t.resource_id = a.id and t.period && tstzrange(b.starts_at, b.ends_at)))
  union all
  select b.id, case when v.id is null then 'Transport requested but no vehicle assigned'
                    when not v.is_active then 'Vehicle is no longer active'
                    else 'Vehicle is unavailable during this inspection' end
  from public.inspection_bookings b
  left join public.inspection_vehicles v on v.id = b.vehicle_id
  where public.is_platform_admin() and b.status in ('held', 'confirmed') and b.ends_at > now() and b.needs_transport
    and (v.id is null or not v.is_active or exists (
      select 1 from public.inspection_time_off t
      where t.resource = 'vehicle' and t.resource_id = v.id and t.period && tstzrange(b.starts_at, b.ends_at)))
$$;

-- Admin scripts only (secret key): store the hash of the website's payment token.
create or replace function public.set_payment_server_token_hash(p_hash text)
returns void language sql volatile security definer set search_path = public, private as $$
  insert into private.payment_server_token (id, token_hash, updated_at)
  values (true, decode(p_hash, 'hex'), now())
  on conflict (id) do update set token_hash = excluded.token_hash, updated_at = now()
$$;

-- ───────────────────────────── Security ─────────────────────────────

alter table public.inspection_settings enable row level security;
alter table public.inspection_operating_hours enable row level security;
alter table public.inspection_closures enable row level security;
alter table public.inspection_types enable row level security;
alter table public.inspection_travel_times enable row level security;
alter table public.inspection_property_rules enable row level security;
alter table public.inspection_assistants enable row level security;
alter table public.inspection_vehicles enable row level security;
alter table public.inspection_time_off enable row level security;
alter table public.inspection_bookings enable row level security;
alter table public.inspection_reservations enable row level security;
alter table public.inspection_payments enable row level security;
alter table public.inspection_booking_events enable row level security;

-- Public rules (prices, hours) are readable by everyone; only admins change them.
do $$
declare tbl text;
begin
  foreach tbl in array array['inspection_settings', 'inspection_operating_hours', 'inspection_closures', 'inspection_types'] loop
    execute format('drop policy if exists "Anyone reads %1$s" on public.%1$I', tbl);
    execute format('create policy "Anyone reads %1$s" on public.%1$I for select using (true)', tbl);
  end loop;
  foreach tbl in array array['inspection_settings', 'inspection_operating_hours', 'inspection_closures', 'inspection_types',
                             'inspection_travel_times', 'inspection_property_rules', 'inspection_vehicles', 'inspection_time_off'] loop
    execute format('drop policy if exists "Admins manage %1$s" on public.%1$I', tbl);
    execute format('create policy "Admins manage %1$s" on public.%1$I for all using (public.is_platform_admin()) with check (public.is_platform_admin())', tbl);
  end loop;
end $$;

drop policy if exists "Admins manage inspection_assistants" on public.inspection_assistants;
create policy "Admins manage inspection_assistants" on public.inspection_assistants
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());
drop policy if exists "Assistants read their own record" on public.inspection_assistants;
create policy "Assistants read their own record" on public.inspection_assistants
  for select using (user_id = (select auth.uid()));

-- Bookings: the customer, the assigned assistant, the listing's organization and admins may read.
drop policy if exists "Read own or related inspection bookings" on public.inspection_bookings;
create policy "Read own or related inspection bookings" on public.inspection_bookings
  for select using (
    customer_id = (select auth.uid())
    or public.is_platform_admin()
    or exists (select 1 from public.inspection_assistants a where a.id = assistant_id and a.user_id = (select auth.uid()))
    or exists (select 1 from public.properties p where p.id = property_id and public.is_org_member(p.organization_id))
  );

drop policy if exists "Admins read reservations" on public.inspection_reservations;
create policy "Admins read reservations" on public.inspection_reservations
  for select using (public.is_platform_admin());

drop policy if exists "Read own or admin payments" on public.inspection_payments;
create policy "Read own or admin payments" on public.inspection_payments
  for select using (
    public.is_platform_admin()
    or exists (select 1 from public.inspection_bookings b where b.id = booking_id and b.customer_id = (select auth.uid())));

drop policy if exists "Read own or admin booking history" on public.inspection_booking_events;
create policy "Read own or admin booking history" on public.inspection_booking_events
  for select using (
    public.is_platform_admin()
    or exists (select 1 from public.inspection_bookings b where b.id = booking_id and b.customer_id = (select auth.uid())));

-- Table privileges (RLS still decides the rows). Guests get nothing beyond the
-- public rules, even where the project's default privileges would grant more.
revoke all on public.inspection_travel_times, public.inspection_property_rules, public.inspection_assistants,
  public.inspection_vehicles, public.inspection_time_off, public.inspection_bookings, public.inspection_reservations,
  public.inspection_payments, public.inspection_booking_events from anon;
revoke insert, update, delete, truncate on public.inspection_settings, public.inspection_operating_hours,
  public.inspection_closures, public.inspection_types from anon;
grant select on public.inspection_settings, public.inspection_operating_hours, public.inspection_closures,
  public.inspection_types to anon, authenticated;
grant insert, update, delete on public.inspection_settings, public.inspection_operating_hours, public.inspection_closures,
  public.inspection_types to authenticated;
grant select, insert, update, delete on public.inspection_travel_times, public.inspection_property_rules,
  public.inspection_assistants, public.inspection_vehicles, public.inspection_time_off to authenticated;
grant select on public.inspection_bookings, public.inspection_reservations, public.inspection_payments,
  public.inspection_booking_events to authenticated;
revoke insert, update, delete on public.inspection_bookings, public.inspection_reservations, public.inspection_payments,
  public.inspection_booking_events from anon, authenticated;
grant all on public.inspection_settings, public.inspection_operating_hours, public.inspection_closures,
  public.inspection_types, public.inspection_travel_times, public.inspection_property_rules,
  public.inspection_assistants, public.inspection_vehicles, public.inspection_time_off,
  public.inspection_bookings, public.inspection_reservations, public.inspection_payments,
  public.inspection_booking_events to service_role;

-- Internal helpers: nobody calls them directly (they skip the checks).
revoke all on function public.log_inspection_booking_change() from public, anon, authenticated;
revoke all on function public.inspection_travel_minutes(smallint, smallint) from public, anon, authenticated;
revoke all on function public.inspection_slot_problem(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.inspection_property_is_free(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.inspection_assistant_is_free(uuid, timestamptz, timestamptz, int, smallint) from public, anon, authenticated;
revoke all on function public.inspection_vehicle_is_free(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.inspection_pick_assistant(timestamptz, timestamptz, int, smallint, uuid) from public, anon, authenticated;
revoke all on function public.inspection_pick_vehicle(timestamptz, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.inspection_reserve(uuid, timestamptz, uuid, uuid, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.inspection_lock() from public, anon, authenticated;
revoke all on function public.release_expired_inspection_holds() from public, anon, authenticated;
revoke all on function public.set_payment_server_token_hash(text) from public, anon, authenticated;
grant execute on function public.set_payment_server_token_hash(text) to service_role;
grant execute on function public.release_expired_inspection_holds() to service_role;

-- Public entry points.
revoke all on function public.inspection_available_slots(uuid, uuid, date) from public;
revoke all on function public.inspection_available_days(uuid, uuid, date, int) from public;
grant execute on function public.inspection_available_slots(uuid, uuid, date) to anon, authenticated;
grant execute on function public.inspection_available_days(uuid, uuid, date, int) to anon, authenticated;
-- The server calls this as an anonymous request; the token check inside is what protects it.
revoke all on function public.record_inspection_payment(text, uuid, text, int, jsonb) from public;
grant execute on function public.record_inspection_payment(text, uuid, text, int, jsonb) to anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.hold_inspection(uuid, uuid, timestamptz, boolean, text, text, text, uuid)',
    'public.confirm_free_inspection(uuid)',
    'public.begin_inspection_payment(uuid)',
    'public.reschedule_inspection(uuid, timestamptz)',
    'public.cancel_inspection(uuid, text)',
    'public.assign_inspection_resources(uuid, uuid, uuid)',
    'public.set_inspection_outcome(uuid, public.inspection_status)',
    'public.mark_inspection_refunded(uuid)',
    'public.inspection_conflicts()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Release run-out holds every minute where pg_cron is available (Supabase).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('release-expired-inspection-holds')
      where exists (select 1 from cron.job where jobname = 'release-expired-inspection-holds');
    perform cron.schedule('release-expired-inspection-holds', '* * * * *',
      'select public.release_expired_inspection_holds()');
  end if;
end $$;

-- ===================== supabase/migrations/20261210000014_inspection_pay_later.sql =====================
-- Migration 14: book inspections without online payment (while Paystack is
-- being set up). When online_payment_required is off (the default), a
-- customer confirms their held time and pays the OCHWORLD team directly; the
-- team marks it paid in Operations. Turn it on once Paystack is live.
-- Safe to run twice.

alter table public.inspection_settings
  add column if not exists online_payment_required boolean not null default false;

-- Customer: confirm a held time without paying online (only when allowed).
create or replace function public.confirm_inspection_pay_later(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  perform public.inspection_lock();
  perform public.release_expired_inspection_holds();
  select * into b from public.inspection_bookings where id = p_booking and customer_id = auth.uid() for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status <> 'held' then raise exception 'hold_expired' using errcode = 'P0001'; end if;
  if (select online_payment_required from public.inspection_settings where id) and b.total_price > 0 then
    raise exception 'payment_required' using errcode = 'P0001';
  end if;
  update public.inspection_reservations set expires_at = null where booking_id = b.id and is_active;
  update public.inspection_bookings set status = 'confirmed', hold_expires_at = null where id = b.id;
end $$;

-- Operations: record a payment taken directly (cash, transfer).
create or replace function public.mark_inspection_paid_offline(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.inspection_bookings set payment_status = 'paid', needs_attention = null
  where id = p_booking and payment_status in ('unpaid', 'pending') and status in ('confirmed', 'completed', 'no_show');
  if not found then raise exception 'cannot_change' using errcode = 'P0001'; end if;
end $$;

revoke all on function public.confirm_inspection_pay_later(uuid) from public, anon;
grant execute on function public.confirm_inspection_pay_later(uuid) to authenticated;
revoke all on function public.mark_inspection_paid_offline(uuid) from public, anon;
grant execute on function public.mark_inspection_paid_offline(uuid) to authenticated;

-- ===================== supabase/migrations/20261211000015_onboarding_verification.sql =====================
-- Migration 15: landlord and agency onboarding, verification and audit log (Phase 6)
--
-- Onboarding now has stages (docs/plans/2026-12-product-direction.md, section 2):
--   1. Account   - sign-up + complete_onboarding() (unchanged)
--   2. Profile   - save_organization_profile(): contact details, saved per step
--   3. Verify    - documents in a PRIVATE bucket, submit_verification(),
--                  reviewed by OCHWORLD in review_verification()
--   4. Team      - invitations (migration 5, unchanged)
--
-- Decisions (10 Dec 2026):
--   * Landlords: ID (NIN slip, passport or driving licence) + proof of
--     ownership or authority. Agencies: CAC certificate. Developers are
--     companies too, so they send a CAC certificate.
--   * Unverified organizations may publish a few listings (a setting,
--     default 3) and get no "verified" mark.
--
-- Security
--   * Verification status, review fields and the audit log can only be
--     changed through SECURITY DEFINER functions below; members have no
--     column grant on them.
--   * Documents: path verification-documents/<organization_id>/<file>. Only
--     the organization's owners/admins and platform admins can read them,
--     through short-lived signed URLs (the bucket is not public).
--   * The publish limit is a trigger, so it holds for every way of
--     publishing (form, status buttons, bulk RPC).
--
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.verification_status as enum ('not_started', 'submitted', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.verification_document_kind as enum ('id_document', 'ownership_proof', 'cac_certificate');
exception when duplicate_object then null; end $$;

-- How a landlord holds the property they list.
do $$ begin
  create type public.landlord_relationship as enum ('owner', 'family', 'manager');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Settings (one row)
-- ---------------------------------------------------------------------------
create table if not exists public.onboarding_settings (
  id boolean primary key default true check (id),
  -- Published listings an organization may have before it is verified.
  unverified_listing_limit int not null default 3 check (unverified_listing_limit between 0 and 1000),
  -- How long an approval lasts before the documents must be sent again.
  verification_valid_months int not null default 24 check (verification_valid_months between 1 and 120),
  updated_at timestamptz not null default now()
);
insert into public.onboarding_settings (id) values (true) on conflict do nothing;

drop trigger if exists onboarding_settings_set_updated_at on public.onboarding_settings;
create trigger onboarding_settings_set_updated_at
  before update on public.onboarding_settings
  for each row execute function public.set_updated_at();

alter table public.onboarding_settings enable row level security;
grant select on public.onboarding_settings to anon, authenticated;
grant update (unverified_listing_limit, verification_valid_months) on public.onboarding_settings to authenticated;

drop policy if exists "Anyone can read onboarding settings" on public.onboarding_settings;
create policy "Anyone can read onboarding settings"
  on public.onboarding_settings for select to anon, authenticated using (true);

drop policy if exists "Platform admins change onboarding settings" on public.onboarding_settings;
create policy "Platform admins change onboarding settings"
  on public.onboarding_settings for update to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Profiles and organizations: new fields
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists address text check (char_length(address) <= 300);

-- Organizations that existed before this migration keep publishing as
-- before (publish_limit_exempt). Only set on the run that adds the column,
-- so re-running never exempts newer organizations.
do $$
declare
  first_run boolean := not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'organizations' and column_name = 'publish_limit_exempt'
  );
begin
  alter table public.organizations
    add column if not exists address text check (char_length(address) <= 300),
    add column if not exists cac_number text check (cac_number ~ '^(RC|BN|IT)?[0-9]{4,8}$'),
    add column if not exists landlord_relationship public.landlord_relationship,
    add column if not exists profile_completed_at timestamptz,
    add column if not exists verification_status public.verification_status not null default 'not_started',
    add column if not exists verified_at timestamptz,
    add column if not exists verified_until timestamptz,
    add column if not exists publish_limit_exempt boolean not null default false;
  if first_run then
    update public.organizations set publish_limit_exempt = true;
  end if;
end $$;

-- Public: whether an organization is verified (for the "verified" mark).
grant select (verification_status, verified_until) on public.organizations to anon, authenticated;

-- True while an approval is current.
create or replace function public.organization_is_verified(org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select o.verification_status = 'approved' and (o.verified_until is null or o.verified_until > now())
    from public.organizations o where o.id = org
  ), false);
$$;
grant execute on function public.organization_is_verified(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Audit log (append only)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid references auth.users (id) on delete set null,
  action      text not null check (char_length(action) between 3 and 80),
  entity      text not null check (char_length(entity) between 2 and 60),
  entity_id   uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists audit_log_entity_idx on public.audit_log (entity, entity_id, created_at desc);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

drop policy if exists "Platform admins read the audit log" on public.audit_log;
create policy "Platform admins read the audit log"
  on public.audit_log for select to authenticated using (public.is_platform_admin());

-- Nobody edits or deletes history, not even the table owner by accident.
create or replace function public.audit_log_is_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'The audit log cannot be changed' using errcode = '42501';
end;
$$;
drop trigger if exists audit_log_append_only on public.audit_log;
create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row execute function public.audit_log_is_append_only();

-- Internal: write one entry. Not callable by users.
create or replace function public.write_audit(p_action text, p_entity text, p_entity_id uuid, p_details jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values ((select auth.uid()), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;
revoke all on function public.write_audit(text, text, uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Verification requests and documents
-- ---------------------------------------------------------------------------
create table if not exists public.verification_requests (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  status            public.verification_status not null default 'submitted'
                      check (status in ('submitted', 'approved', 'rejected')),
  submitted_by      uuid references auth.users (id) on delete set null,
  submitted_at      timestamptz not null default now(),
  reviewed_by       uuid references auth.users (id) on delete set null,
  reviewed_at       timestamptz,
  rejection_reason  text check (char_length(rejection_reason) <= 500),
  check (status <> 'rejected' or rejection_reason is not null)
);
-- One request under review per organization at a time.
create unique index if not exists verification_requests_one_open
  on public.verification_requests (organization_id) where status = 'submitted';
create index if not exists verification_requests_status_idx on public.verification_requests (status, submitted_at);

create table if not exists public.verification_documents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  -- Null until the document is sent for review with a request.
  request_id       uuid references public.verification_requests (id) on delete set null,
  kind             public.verification_document_kind not null,
  storage_path     text not null unique,
  file_name        text not null check (char_length(file_name) between 1 and 200),
  mime_type        text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes       int not null check (size_bytes between 1 and 10485760),
  uploaded_by      uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index if not exists verification_documents_org_idx on public.verification_documents (organization_id, created_at);

alter table public.verification_requests enable row level security;
alter table public.verification_documents enable row level security;
revoke all on public.verification_requests, public.verification_documents from anon, authenticated;
grant select on public.verification_requests, public.verification_documents to authenticated;

drop policy if exists "Owners, admins and reviewers see verification requests" on public.verification_requests;
create policy "Owners, admins and reviewers see verification requests"
  on public.verification_requests for select to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());

drop policy if exists "Owners, admins and reviewers see verification documents" on public.verification_documents;
create policy "Owners, admins and reviewers see verification documents"
  on public.verification_documents for select to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Storage: private bucket for verification documents (10 MB, PDF or photo)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('verification-documents', 'verification-documents', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;

drop policy if exists "Owners and admins upload verification documents" on storage.objects;
create policy "Owners and admins upload verification documents"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'verification-documents'
    and public.has_org_role(public.organization_id_from_path(name), '{owner,admin}')
  );

drop policy if exists "Owners, admins and reviewers read verification documents" on storage.objects;
create policy "Owners, admins and reviewers read verification documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'verification-documents'
    and (public.has_org_role(public.organization_id_from_path(name), '{owner,admin}') or public.is_platform_admin())
  );

-- Files can be removed only while they are not part of a request.
drop policy if exists "Owners and admins remove unsent verification documents" on storage.objects;
create policy "Owners and admins remove unsent verification documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'verification-documents'
    and public.has_org_role(public.organization_id_from_path(name), '{owner,admin}')
    and not exists (
      select 1 from public.verification_documents d
      where d.storage_path = storage.objects.name and d.request_id is not null
    )
  );

-- ---------------------------------------------------------------------------
-- Stage 2: profile
-- ---------------------------------------------------------------------------
-- Saves the profile step in one write and marks it complete. Required:
--   landlord: phone, address, how they hold the property
--   agency / developer: business email, phone, office address
-- CAC number is optional at this stage (the certificate is checked at review).
create or replace function public.save_organization_profile(
  p_organization uuid,
  p_phone text,
  p_address text,
  p_email text default null,
  p_about text default null,
  p_cac_number text default null,
  p_landlord_relationship public.landlord_relationship default null
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  org public.organizations;
  clean_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '\s', '', 'g'), '');
  clean_cac text := nullif(upper(regexp_replace(coalesce(p_cac_number, ''), '[\s-]', '', 'g')), '');
begin
  if not public.has_org_role(p_organization, '{owner,admin}') then
    raise exception 'Only owners and admins can change this profile' using errcode = '42501';
  end if;
  select * into org from public.organizations where id = p_organization for update;

  if clean_phone is null or clean_phone !~ '^(\+?234|0)[789][01][0-9]{8}$' then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_address, ''))) not between 5 and 300 then
    raise exception 'invalid_address' using errcode = '22023';
  end if;
  if org.type = 'landlord' then
    if p_landlord_relationship is null then
      raise exception 'invalid_relationship' using errcode = '22023';
    end if;
  else
    if p_email is null or trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(p_email) > 200 then
      raise exception 'invalid_email' using errcode = '22023';
    end if;
  end if;
  if clean_cac is not null and clean_cac !~ '^(RC|BN|IT)?[0-9]{4,8}$' then
    raise exception 'invalid_cac' using errcode = '22023';
  end if;
  if char_length(coalesce(p_about, '')) > 2000 then
    raise exception 'invalid_about' using errcode = '22023';
  end if;

  update public.organizations set
    phone = clean_phone,
    address = trim(p_address),
    email = case when org.type = 'landlord' then coalesce(nullif(trim(p_email), ''), email) else trim(p_email) end,
    about = coalesce(nullif(trim(p_about), ''), about),
    cac_number = case when org.type = 'landlord' then cac_number else clean_cac end,
    landlord_relationship = case when org.type = 'landlord' then p_landlord_relationship else null end,
    profile_completed_at = coalesce(profile_completed_at, now())
  where id = p_organization
  returning profile_completed_at into org.profile_completed_at;

  return org.profile_completed_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Stage 3: documents and review
-- ---------------------------------------------------------------------------
-- The kinds each type of organization must send.
create or replace function public.required_verification_documents(org_type public.organization_type)
returns public.verification_document_kind[]
language sql
immutable
set search_path = ''
as $$
  select case org_type
    when 'landlord' then array['id_document', 'ownership_proof']::public.verification_document_kind[]
    else array['cac_certificate']::public.verification_document_kind[]
  end;
$$;

-- Records a file the browser has just uploaded to the private bucket.
create or replace function public.add_verification_document(
  p_organization uuid,
  p_kind public.verification_document_kind,
  p_storage_path text,
  p_file_name text,
  p_mime_type text,
  p_size_bytes int
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  org public.organizations;
  new_id uuid;
begin
  if not public.has_org_role(p_organization, '{owner,admin}') then
    raise exception 'Only owners and admins can add documents' using errcode = '42501';
  end if;
  select * into org from public.organizations where id = p_organization;
  if org.verification_status = 'submitted' then
    raise exception 'under_review' using errcode = '55000';
  end if;
  if not (p_kind = any (public.required_verification_documents(org.type))) then
    raise exception 'wrong_document_kind' using errcode = '22023';
  end if;
  if public.organization_id_from_path(p_storage_path) is distinct from p_organization
     or p_storage_path !~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$' then
    raise exception 'invalid_path' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'verification-documents' and name = p_storage_path) then
    raise exception 'file_not_uploaded' using errcode = '22023';
  end if;
  if (select count(*) from public.verification_documents where organization_id = p_organization and request_id is null) >= 10 then
    raise exception 'too_many_documents' using errcode = '54000';
  end if;

  insert into public.verification_documents (organization_id, kind, storage_path, file_name, mime_type, size_bytes, uploaded_by)
  values (p_organization, p_kind, p_storage_path, left(p_file_name, 200), p_mime_type, p_size_bytes, (select auth.uid()))
  returning id into new_id;
  return new_id;
end;
$$;

-- Removes a document that hasn't been sent yet. Returns its storage path so
-- the app can delete the file too.
create or replace function public.remove_verification_document(p_document uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  doc public.verification_documents;
begin
  select * into doc from public.verification_documents where id = p_document;
  if doc.id is null or not public.has_org_role(doc.organization_id, '{owner,admin}') then
    raise exception 'Document not found' using errcode = '42501';
  end if;
  if doc.request_id is not null then
    raise exception 'already_sent' using errcode = '55000';
  end if;
  delete from public.verification_documents where id = p_document;
  return doc.storage_path;
end;
$$;

-- Sends the profile and the unsent documents for review.
create or replace function public.submit_verification(p_organization uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  org public.organizations;
  missing public.verification_document_kind[];
  new_request uuid;
begin
  if not public.has_org_role(p_organization, '{owner,admin}') then
    raise exception 'Only owners and admins can ask for verification' using errcode = '42501';
  end if;
  select * into org from public.organizations where id = p_organization for update;
  if org.verification_status = 'submitted' then
    raise exception 'under_review' using errcode = '55000';
  end if;
  if org.profile_completed_at is null then
    raise exception 'profile_incomplete' using errcode = '55000';
  end if;

  select coalesce(array_agg(k), '{}') into missing
  from unnest(public.required_verification_documents(org.type)) as k
  where not exists (
    select 1 from public.verification_documents d
    where d.organization_id = p_organization and d.request_id is null and d.kind = k
  );
  if cardinality(missing) > 0 then
    raise exception 'missing_documents: %', array_to_string(missing, ',') using errcode = '55000';
  end if;

  insert into public.verification_requests (organization_id, submitted_by)
  values (p_organization, (select auth.uid()))
  returning id into new_request;

  update public.verification_documents set request_id = new_request
  where organization_id = p_organization and request_id is null;

  update public.organizations set verification_status = 'submitted' where id = p_organization;

  perform public.write_audit('verification.submitted', 'organization', p_organization,
    jsonb_build_object('request_id', new_request));
  return new_request;
end;
$$;

-- OCHWORLD's decision. Rejections need a reason the organization will see.
create or replace function public.review_verification(p_request uuid, p_approve boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  req public.verification_requests;
  months int;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the OCHWORLD team can review verification' using errcode = '42501';
  end if;
  select * into req from public.verification_requests where id = p_request for update;
  if req.id is null then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if req.status <> 'submitted' then
    raise exception 'already_reviewed' using errcode = '55000';
  end if;
  if not p_approve and char_length(trim(coalesce(p_reason, ''))) not between 5 and 500 then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  select verification_valid_months into months from public.onboarding_settings where id;

  update public.verification_requests set
    status = case when p_approve then 'approved' else 'rejected' end::public.verification_status,
    reviewed_by = (select auth.uid()),
    reviewed_at = now(),
    rejection_reason = case when p_approve then null else trim(p_reason) end
  where id = p_request;

  update public.organizations set
    verification_status = case when p_approve then 'approved' else 'rejected' end::public.verification_status,
    verified_at = case when p_approve then now() else verified_at end,
    verified_until = case when p_approve then now() + make_interval(months => coalesce(months, 24)) else verified_until end
  where id = req.organization_id;

  perform public.write_audit(
    case when p_approve then 'verification.approved' else 'verification.rejected' end,
    'organization', req.organization_id,
    jsonb_build_object('request_id', p_request, 'reason', case when p_approve then null else trim(p_reason) end));
end;
$$;

-- Platform admins can lift or restore an organization's publish limit.
create or replace function public.set_publish_limit_exempt(p_organization uuid, p_exempt boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the OCHWORLD team can change this' using errcode = '42501';
  end if;
  update public.organizations set publish_limit_exempt = p_exempt where id = p_organization;
  perform public.write_audit('organization.publish_limit_exempt', 'organization', p_organization,
    jsonb_build_object('exempt', p_exempt));
end;
$$;

-- ---------------------------------------------------------------------------
-- Publish limit for unverified organizations
-- ---------------------------------------------------------------------------
-- Raised with SQLSTATE OCH01 so the app can show a clear message. Applies to
-- signed-in members only; platform admins, seeds and server jobs are not limited.
create or replace function public.properties_enforce_publish_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim int;
  live int;
begin
  if new.status <> 'published' or (tg_op = 'UPDATE' and old.status = 'published') then
    return new;
  end if;
  if (select auth.uid()) is null or public.is_platform_admin() then
    return new;
  end if;
  if public.organization_is_verified(new.organization_id)
     or coalesce((select publish_limit_exempt from public.organizations where id = new.organization_id), false) then
    return new;
  end if;

  -- Serialise publishes per organization so two at once can't both slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended('publish:' || new.organization_id::text, 0));
  select unverified_listing_limit into lim from public.onboarding_settings where id;
  select count(*) into live from public.properties
  where organization_id = new.organization_id and status = 'published' and id <> new.id;

  if live >= coalesce(lim, 3) then
    raise exception 'unverified_publish_limit: %', coalesce(lim, 3) using errcode = 'OCH01';
  end if;
  return new;
end;
$$;

drop trigger if exists properties_enforce_publish_limit on public.properties;
create trigger properties_enforce_publish_limit
  before insert or update of status on public.properties
  for each row execute function public.properties_enforce_publish_limit();

-- ---------------------------------------------------------------------------
-- The signed-in user's organizations, now with onboarding state
-- ---------------------------------------------------------------------------
create or replace function public.my_onboarding()
returns table (
  organization_id uuid,
  name text,
  type public.organization_type,
  role public.org_role,
  phone text,
  email text,
  address text,
  about text,
  cac_number text,
  landlord_relationship public.landlord_relationship,
  profile_completed_at timestamptz,
  verification_status public.verification_status,
  verified_until timestamptz,
  rejection_reason text,
  publish_limit_exempt boolean,
  published_count int
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.name, o.type, m.role, o.phone, o.email, o.address, o.about, o.cac_number,
         o.landlord_relationship, o.profile_completed_at, o.verification_status, o.verified_until,
         (select r.rejection_reason from public.verification_requests r
          where r.organization_id = o.id order by r.submitted_at desc limit 1),
         o.publish_limit_exempt,
         (select count(*)::int from public.properties p where p.organization_id = o.id and p.status = 'published')
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = (select auth.uid())
  order by m.created_at;
$$;

-- Review queue for the OCHWORLD team: requests with the organization's
-- private contact details (column grants hide those from everyone else).
create or replace function public.verification_queue(p_status public.verification_status default 'submitted')
returns table (
  request_id uuid,
  organization_id uuid,
  name text,
  slug text,
  type public.organization_type,
  phone text,
  email text,
  address text,
  about text,
  cac_number text,
  landlord_relationship public.landlord_relationship,
  status public.verification_status,
  submitted_at timestamptz,
  submitted_by_name text,
  submitted_by_email text,
  reviewed_at timestamptz,
  rejection_reason text,
  publish_limit_exempt boolean,
  published_count int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the OCHWORLD team can see the review queue' using errcode = '42501';
  end if;
  return query
    select r.id, o.id, o.name, o.slug, o.type, o.phone, o.email, o.address, o.about, o.cac_number,
           o.landlord_relationship, r.status, r.submitted_at, p.full_name, u.email::text, r.reviewed_at,
           r.rejection_reason, o.publish_limit_exempt,
           (select count(*)::int from public.properties x where x.organization_id = o.id and x.status = 'published')
    from public.verification_requests r
    join public.organizations o on o.id = r.organization_id
    left join public.profiles p on p.id = r.submitted_by
    left join auth.users u on u.id = r.submitted_by
    where r.status = p_status
    order by case when p_status = 'submitted' then r.submitted_at end asc,
             r.reviewed_at desc nulls last
    limit 200;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
grant update (address) on public.profiles to authenticated;

revoke all on function public.save_organization_profile(uuid, text, text, text, text, text, public.landlord_relationship) from public, anon;
revoke all on function public.add_verification_document(uuid, public.verification_document_kind, text, text, text, int) from public, anon;
revoke all on function public.remove_verification_document(uuid) from public, anon;
revoke all on function public.submit_verification(uuid) from public, anon;
revoke all on function public.review_verification(uuid, boolean, text) from public, anon;
revoke all on function public.set_publish_limit_exempt(uuid, boolean) from public, anon;
revoke all on function public.my_onboarding() from public, anon;
revoke all on function public.verification_queue(public.verification_status) from public, anon;

grant execute on function public.save_organization_profile(uuid, text, text, text, text, text, public.landlord_relationship) to authenticated;
grant execute on function public.add_verification_document(uuid, public.verification_document_kind, text, text, text, int) to authenticated;
grant execute on function public.remove_verification_document(uuid) to authenticated;
grant execute on function public.submit_verification(uuid) to authenticated;
grant execute on function public.review_verification(uuid, boolean, text) to authenticated;
grant execute on function public.set_publish_limit_exempt(uuid, boolean) to authenticated;
grant execute on function public.my_onboarding() to authenticated;
grant execute on function public.verification_queue(public.verification_status) to authenticated;
grant execute on function public.required_verification_documents(public.organization_type) to anon, authenticated;

-- ===================== supabase/migrations/20261214000016_abuja_areas.sql =====================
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

-- ===================== supabase/migrations/20261214000017_search_foundation.sql =====================
-- Migration 17: search foundation (architecture Phase 2, proposal §10, ADR-0005).
-- Replaces "scan every listing with ILIKE" with indexes, and adds a small
-- function for suggestions while someone types. Safe to run twice.
--
-- Indexes, and why each exists:
--   properties_search_document_idx  full-text search over title (most weight),
--       address and description. Partial: only published listings are searched.
--   properties_title_trgm_idx       typo-tolerant and partial-word title matches
--       (pg_trgm), used by suggestions and by "title contains" in search.
--       Description is left out on purpose: long text, big index, little gain.
--   districts_name_trgm_idx         fuzzy area names on the server. The table is
--       tiny; the index keeps the plan uniform and costs nothing.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
-- Supabase already grants this; stated here so a plain Postgres matches.
grant usage on schema extensions to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Full-text document. 'simple' (no English stemming) so place names such as
-- "Gwarinpa" and "Jabi" are kept as written.
-- ---------------------------------------------------------------------------
alter table public.properties add column if not exists search_document tsvector
  generated always as (
    setweight(to_tsvector('simple'::regconfig, coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(address, '')), 'B') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(description, '')), 'C')
  ) stored;

create index if not exists properties_search_document_idx
  on public.properties using gin (search_document) where status = 'published';
create index if not exists properties_title_trgm_idx
  on public.properties using gin (title extensions.gin_trgm_ops) where status = 'published';
create index if not exists districts_name_trgm_idx
  on public.districts using gin (name extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Suggestions while typing: at most 10 published listings, public fields only.
-- Runs as the caller (security invoker), so row security still applies.
-- Order: title starts with the text > full-text rank (word prefixes) > typo
-- similarity > newest. A weak fuzzy match can never beat a real one, because
-- "starts with" and the full-text rank sort before similarity.
-- ---------------------------------------------------------------------------
create or replace function public.search_suggest(p_q text, p_limit int default 5)
returns table (slug text, title text, district text, price bigint, listing_type public.listing_type, rent_period public.rent_period)
language sql stable security invoker set search_path = '' as $$
  with input as (
    select trim(regexp_replace(lower(coalesce(left(p_q, 100), '')), '[^[:alnum:]]+', ' ', 'g')) as q
  ), terms as (
    select q,
           case when q = '' then null
                else to_tsquery('simple'::regconfig,
                       array_to_string(array(select w || ':*' from unnest(string_to_array(q, ' ')) as w), ' & '))
           end as prefix
    from input
  )
  select p.slug, p.title, d.name, p.price, p.listing_type, p.rent_period
  from terms t
  join public.properties p on p.status = 'published'
  join public.districts d on d.id = p.district_id
  where char_length(t.q) >= 2
    and (p.search_document @@ t.prefix or t.q operator(extensions.<%) p.title)
  order by lower(p.title) like t.q || '%' desc,
           ts_rank(p.search_document, t.prefix) desc,
           extensions.word_similarity(t.q, p.title) desc,
           p.published_at desc nulls last,
           p.id
  limit least(greatest(coalesce(p_limit, 5), 1), 10);
$$;

revoke all on function public.search_suggest(text, int) from public;
grant execute on function public.search_suggest(text, int) to anon, authenticated;

-- ===================== supabase/migrations/20261215000018_discovery.sql =====================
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

-- ===================== supabase/migrations/20261215000019_preferences.sql =====================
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

-- ===================== supabase/migrations/20261216000020_media.sql =====================
-- Phase 5: media module (docs/plans/2026-12-architecture-proposal.md §11, ADR-0006).
--
-- Uploads now go through an "upload intent":
--   1. begin_media_upload() checks permission, type, size and limits, and
--      records the paths the browser may write to (media_uploads).
--   2. The app issues signed upload URLs for exactly those paths. For listing
--      photos the storage policy refuses any other path, so a member can no
--      longer drop files anywhere in their organization's folder.
--   3. finish_media_upload() checks the files exist, writes the metadata to the
--      owning domain table (property_images, verification_documents) and
--      deletes the intent.
-- Abandoned intents expire after 2 hours (the life of a Supabase signed
-- upload URL). The uploader's own expired intents are cleared the next time
-- they upload; media_cleanup_candidates() lists the rest for the admin
-- cleanup script (scripts/media-cleanup.mjs).
--
-- Listing photos get two browser-made derivatives: <id>-1600 (gallery) and
-- <id>-480 (cards). Older photos keep their single file.

-- ---------------------------------------------------------------------------
-- Standard media columns on the existing domain tables
-- ---------------------------------------------------------------------------
alter table public.property_images
  add column if not exists organization_id uuid references public.organizations (id) on delete cascade,
  add column if not exists uploaded_by     uuid references auth.users (id) on delete set null,
  add column if not exists bucket          text not null default 'property-images',
  add column if not exists card_url        text check (card_url ~ '^https://'),
  add column if not exists card_path       text,
  add column if not exists original_name   text check (char_length(original_name) <= 200),
  add column if not exists mime_type       text check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  add column if not exists size_bytes      int check (size_bytes between 1 and 5242880),
  add column if not exists width           int check (width between 1 and 10000),
  add column if not exists height          int check (height between 1 and 10000),
  add column if not exists sha256          text check (sha256 ~ '^[0-9a-f]{64}$'),
  add column if not exists status          text not null default 'ready' check (status in ('uploading', 'ready', 'rejected', 'archived')),
  add column if not exists visibility      text not null default 'public' check (visibility in ('public', 'private'));

update public.property_images i
set organization_id = p.organization_id
from public.properties p
where p.id = i.property_id and i.organization_id is null;

-- The same original photo is stored once per listing.
create unique index if not exists property_images_property_sha_idx
  on public.property_images (property_id, sha256) where sha256 is not null;

-- organization_id always follows the listing, whoever inserts the row.
create or replace function public.property_images_set_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select p.organization_id into new.organization_id from public.properties p where p.id = new.property_id;
  return new;
end;
$$;
revoke all on function public.property_images_set_organization() from public, anon, authenticated;

drop trigger if exists property_images_set_organization on public.property_images;
create trigger property_images_set_organization
  before insert or update of property_id on public.property_images
  for each row execute function public.property_images_set_organization();

-- Photos are added only through finish_media_upload(). Members may still
-- reorder, caption and delete them.
revoke insert, update on public.property_images from anon, authenticated;
grant update (position, alt) on public.property_images to authenticated;

alter table public.verification_documents
  add column if not exists bucket     text not null default 'verification-documents',
  add column if not exists width      int check (width between 1 and 10000),
  add column if not exists height     int check (height between 1 and 10000),
  add column if not exists sha256     text check (sha256 ~ '^[0-9a-f]{64}$'),
  add column if not exists status     text not null default 'ready' check (status in ('uploading', 'ready', 'rejected', 'archived')),
  add column if not exists visibility text not null default 'private' check (visibility = 'private');

-- ---------------------------------------------------------------------------
-- Upload intents
-- ---------------------------------------------------------------------------
create table if not exists public.media_uploads (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('property_photo', 'verification_document')),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  property_id      uuid references public.properties (id) on delete cascade,
  document_kind    public.verification_document_kind,
  uploaded_by      uuid not null references auth.users (id) on delete cascade,
  bucket           text not null check (bucket in ('property-images', 'verification-documents')),
  storage_path     text not null unique,
  card_path        text unique,
  original_name    text not null check (char_length(original_name) between 1 and 200),
  mime_type        text not null,
  size_bytes       int not null check (size_bytes between 1 and 10485760),
  width            int check (width between 1 and 10000),
  height           int check (height between 1 and 10000),
  sha256           text check (sha256 ~ '^[0-9a-f]{64}$'),
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '2 hours',
  check ((kind = 'property_photo') = (property_id is not null)),
  check ((kind = 'verification_document') = (document_kind is not null))
);
create index if not exists media_uploads_uploader_idx on public.media_uploads (uploaded_by, expires_at);
create index if not exists media_uploads_expires_idx on public.media_uploads (expires_at);

alter table public.media_uploads enable row level security;
revoke all on public.media_uploads from anon, authenticated;
grant select on public.media_uploads to authenticated;

drop policy if exists "Uploaders see their own upload intents" on public.media_uploads;
create policy "Uploaders see their own upload intents"
  on public.media_uploads for select to authenticated
  using (uploaded_by = (select auth.uid()));

-- Used by the storage policies: may the caller write this object right now?
create or replace function public.has_media_upload_intent(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.media_uploads u
    where u.bucket = p_bucket
      and (u.storage_path = p_name or u.card_path = p_name)
      and u.uploaded_by = (select auth.uid())
      and u.expires_at > now()
  );
$$;
revoke all on function public.has_media_upload_intent(text, text) from public, anon;
grant execute on function public.has_media_upload_intent(text, text) to authenticated;

-- Starts an upload. Returns the paths to sign, or existing_id when the same
-- file (by SHA-256) is already attached, in which case nothing is uploaded.
create or replace function public.begin_media_upload(
  p_kind text,
  p_entity uuid,
  p_mime text,
  p_size int,
  p_original_name text,
  p_sha256 text default null,
  p_width int default null,
  p_height int default null,
  p_document_kind text default null
)
returns table (upload_id uuid, bucket text, storage_path text, card_path text, existing_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := (select auth.uid());
  org public.organizations;
  prop public.properties;
  doc_kind public.verification_document_kind;
  new_id uuid := gen_random_uuid();
  ext text;
  existing uuid;
begin
  if me is null then
    raise exception 'Sign in to upload' using errcode = '42501';
  end if;
  if p_sha256 is not null and p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_checksum' using errcode = '22023';
  end if;
  if (select count(*) from public.media_uploads u where u.uploaded_by = me and u.expires_at > now()) >= 40 then
    raise exception 'too_many_uploads' using errcode = '54000';
  end if;

  if p_kind = 'property_photo' then
    select * into prop from public.properties p where p.id = p_entity;
    if prop.id is null or not public.can_manage_property(p_entity) then
      raise exception 'Listing access required' using errcode = '42501';
    end if;
    if p_mime not in ('image/webp', 'image/jpeg') then
      raise exception 'unsupported_type' using errcode = '22023';
    end if;
    if p_size not between 1 and 5242880 then
      raise exception 'file_too_large' using errcode = '22023';
    end if;
    if p_sha256 is not null then
      select i.id into existing from public.property_images i where i.property_id = p_entity and i.sha256 = p_sha256;
      if existing is not null then
        return query select null::uuid, 'property-images'::text, null::text, null::text, existing;
        return;
      end if;
    end if;
    if (select count(*) from public.property_images i where i.property_id = p_entity)
       + (select count(*) from public.media_uploads u where u.property_id = p_entity and u.expires_at > now()) >= 20 then
      raise exception 'too_many_photos' using errcode = '54000';
    end if;
    ext := case p_mime when 'image/webp' then 'webp' else 'jpg' end;
    insert into public.media_uploads
      (id, kind, organization_id, property_id, uploaded_by, bucket, storage_path, card_path,
       original_name, mime_type, size_bytes, width, height, sha256)
    values
      (new_id, p_kind, prop.organization_id, p_entity, me, 'property-images',
       prop.organization_id || '/' || p_entity || '/' || new_id || '-1600.' || ext,
       prop.organization_id || '/' || p_entity || '/' || new_id || '-480.' || ext,
       left(coalesce(nullif(p_original_name, ''), 'photo'), 200), p_mime, p_size, p_width, p_height, p_sha256);

  elsif p_kind = 'verification_document' then
    if not public.has_org_role(p_entity, '{owner,admin}') then
      raise exception 'Only owners and admins can add documents' using errcode = '42501';
    end if;
    select * into org from public.organizations o where o.id = p_entity;
    if org.verification_status = 'submitted' then
      raise exception 'under_review' using errcode = '55000';
    end if;
    begin
      doc_kind := p_document_kind::public.verification_document_kind;
    exception when invalid_text_representation then
      raise exception 'wrong_document_kind' using errcode = '22023';
    end;
    if doc_kind is null or not (doc_kind = any (public.required_verification_documents(org.type))) then
      raise exception 'wrong_document_kind' using errcode = '22023';
    end if;
    if p_mime not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp') then
      raise exception 'unsupported_type' using errcode = '22023';
    end if;
    if p_size not between 1 and 10485760 then
      raise exception 'file_too_large' using errcode = '22023';
    end if;
    if p_sha256 is not null then
      select d.id into existing from public.verification_documents d
      where d.organization_id = p_entity and d.kind = doc_kind and d.request_id is null and d.sha256 = p_sha256;
      if existing is not null then
        return query select null::uuid, 'verification-documents'::text, null::text, null::text, existing;
        return;
      end if;
    end if;
    if (select count(*) from public.verification_documents d where d.organization_id = p_entity and d.request_id is null)
       + (select count(*) from public.media_uploads u where u.organization_id = p_entity
            and u.kind = 'verification_document' and u.expires_at > now()) >= 10 then
      raise exception 'too_many_documents' using errcode = '54000';
    end if;
    ext := case p_mime when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg' when 'image/png' then 'png' else 'webp' end;
    insert into public.media_uploads
      (id, kind, organization_id, document_kind, uploaded_by, bucket, storage_path,
       original_name, mime_type, size_bytes, width, height, sha256)
    values
      (new_id, p_kind, p_entity, doc_kind, me, 'verification-documents',
       p_entity || '/' || new_id || '.' || ext,
       left(coalesce(nullif(p_original_name, ''), 'document'), 200), p_mime, p_size, p_width, p_height, p_sha256);

  else
    raise exception 'unknown_kind' using errcode = '22023';
  end if;

  return query select u.id, u.bucket, u.storage_path, u.card_path, null::uuid
  from public.media_uploads u where u.id = new_id;
end;
$$;
revoke all on function public.begin_media_upload(text, uuid, text, int, text, text, int, int, text) from public, anon;
grant execute on function public.begin_media_upload(text, uuid, text, int, text, text, int, int, text) to authenticated;

-- Finishes an upload: the files must be in Storage. p_url and p_card_url are
-- the public URLs of a listing photo's files (ignored for documents).
create or replace function public.finish_media_upload(p_upload uuid, p_url text default null, p_card_url text default null)
returns table (record_id uuid, property_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := (select auth.uid());
  u public.media_uploads;
  new_id uuid;
  next_position int;
begin
  select * into u from public.media_uploads m where m.id = p_upload for update;
  if u.id is null or u.uploaded_by is distinct from me then
    raise exception 'Upload not found' using errcode = '42501';
  end if;
  if u.expires_at <= now() then
    raise exception 'upload_expired' using errcode = '55000';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = u.bucket and o.name = u.storage_path)
     or (u.card_path is not null
         and not exists (select 1 from storage.objects o where o.bucket_id = u.bucket and o.name = u.card_path)) then
    raise exception 'file_not_uploaded' using errcode = '22023';
  end if;

  if u.kind = 'property_photo' then
    if not public.can_manage_property(u.property_id) then
      raise exception 'Listing access required' using errcode = '42501';
    end if;
    if p_url is null or p_card_url is null
       or p_url !~ ('^https://[^/]+/storage/v1/object/public/property-images/' || u.storage_path || '$')
       or p_card_url !~ ('^https://[^/]+/storage/v1/object/public/property-images/' || u.card_path || '$') then
      raise exception 'invalid_url' using errcode = '22023';
    end if;
    if (select count(*) from public.property_images i where i.property_id = u.property_id) >= 20 then
      raise exception 'too_many_photos' using errcode = '54000';
    end if;
    select coalesce(max(i.position) + 1, 0) into next_position from public.property_images i where i.property_id = u.property_id;
    insert into public.property_images
      (property_id, url, storage_path, alt, position, uploaded_by, bucket, card_url, card_path,
       original_name, mime_type, size_bytes, width, height, sha256)
    select u.property_id, p_url, u.storage_path, left(p.title, 200), next_position, me, u.bucket, p_card_url, u.card_path,
           u.original_name, u.mime_type, u.size_bytes, u.width, u.height, u.sha256
    from public.properties p where p.id = u.property_id
    returning id into new_id;
  else
    new_id := public.add_verification_document(
      u.organization_id, u.document_kind, u.storage_path, u.original_name, u.mime_type, u.size_bytes);
    update public.verification_documents d
    set width = u.width, height = u.height, sha256 = u.sha256
    where d.id = new_id;
  end if;

  delete from public.media_uploads m where m.id = u.id;
  return query select new_id, u.property_id;
end;
$$;
revoke all on function public.finish_media_upload(uuid, text, text) from public, anon;
grant execute on function public.finish_media_upload(uuid, text, text) to authenticated;

-- Drops one of the caller's intents (a failed upload) and returns its paths so
-- the app can remove any part that reached Storage.
create or replace function public.cancel_media_upload(p_upload uuid)
returns table (bucket text, path text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  with gone as (
    delete from public.media_uploads m
    where m.id = p_upload and m.uploaded_by = (select auth.uid())
    returning m.bucket, m.storage_path, m.card_path
  )
  select g.bucket, g.storage_path from gone g
  union all
  select g.bucket, g.card_path from gone g where g.card_path is not null;
end;
$$;
revoke all on function public.cancel_media_upload(uuid) from public, anon;
grant execute on function public.cancel_media_upload(uuid) to authenticated;

-- Clears the caller's expired intents; returns their paths for removal.
create or replace function public.clear_my_expired_uploads()
returns table (bucket text, path text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  with gone as (
    delete from public.media_uploads m
    where m.uploaded_by = (select auth.uid()) and m.expires_at <= now()
    returning m.bucket, m.storage_path, m.card_path
  )
  select g.bucket, g.storage_path from gone g
  union all
  select g.bucket, g.card_path from gone g where g.card_path is not null;
end;
$$;
revoke all on function public.clear_my_expired_uploads() from public, anon;
grant execute on function public.clear_my_expired_uploads() to authenticated;

-- For the admin cleanup script only (service role): files to delete.
--   abandoned: intents expired more than 22 hours ago (24 hours after starting)
--   orphan:    listing-photo or document files older than a day that no row,
--              and no live intent, points at
create or replace function public.media_cleanup_candidates()
returns table (bucket text, path text, reason text, upload_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select u.bucket, u.storage_path, 'abandoned', u.id
  from public.media_uploads u where u.expires_at < now() - interval '22 hours'
  union all
  select u.bucket, u.card_path, 'abandoned', u.id
  from public.media_uploads u where u.expires_at < now() - interval '22 hours' and u.card_path is not null
  union all
  select o.bucket_id, o.name, 'orphan', null::uuid
  from storage.objects o
  where o.bucket_id = 'property-images'
    and o.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/'
    and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.property_images i where i.storage_path = o.name or i.card_path = o.name)
    and not exists (select 1 from public.media_uploads u where u.storage_path = o.name or u.card_path = o.name)
  union all
  select o.bucket_id, o.name, 'orphan', null::uuid
  from storage.objects o
  where o.bucket_id = 'verification-documents'
    and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.verification_documents d where d.storage_path = o.name)
    and not exists (select 1 from public.media_uploads u where u.storage_path = o.name);
$$;
revoke all on function public.media_cleanup_candidates() from public, anon, authenticated;
grant execute on function public.media_cleanup_candidates() to service_role;

-- ---------------------------------------------------------------------------
-- Storage: writes only to paths handed out by begin_media_upload()
-- ---------------------------------------------------------------------------
drop policy if exists "Members upload their organization's listing photos" on storage.objects;
drop policy if exists "Members upload listing photos they started" on storage.objects;
create policy "Members upload listing photos they started"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'property-images'
    and public.is_org_member(public.organization_id_from_path(name))
    and public.has_media_upload_intent(bucket_id, name)
  );

-- Files are never overwritten (each upload has a new name).
drop policy if exists "Members replace their organization's listing photos" on storage.objects;

-- Verification documents keep their rule from migration 15 (owners and admins,
-- own folder only, private bucket); the app now uploads them through intents too.

-- ===================== supabase/migrations/20261217000021_ads.sql =====================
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

-- ===================== supabase/migrations/20261218000022_transport.sql =====================
-- Migration 22: transport for inspections (architecture proposal §8.2, Phase 7).
--
-- Owner's choices (14 Dec 2026):
--   * vehicle types, each with one flat price set by the OCHWORLD team (Car to start);
--   * the customer pays with the booking, as before;
--   * transport never blocks a time: the OCHWORLD team or the booking's assistant
--     arranges a car and driver afterwards and records who is driving;
--   * drivers are not accounts; if no car can be found the transport part is
--     dropped (unpaid) or marked for refund (paid).
--
-- A booking with transport has one row in transport_requests. Only the
-- customer, the booking's assistant and the OCHWORLD team can read it: the
-- listing's organization never sees pickup or driver details.
-- Safe to run twice.

-- ───────────────────────────── Types and tables ─────────────────────────────

do $$ begin
  create type public.transport_status as enum ('requested', 'arranged', 'en_route', 'completed', 'cancelled', 'unavailable');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.transport_refund_status as enum ('none', 'due', 'refunded');
exception when duplicate_object then null; end $$;

create table if not exists public.transport_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 40),
  description text check (char_length(description) <= 200),
  seats int not null check (seats between 1 and 60),
  price_naira int not null check (price_naira between 0 and 10000000),
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Start with one type, priced at the old flat transport price.
insert into public.transport_categories (name, description, seats, price_naira, sort_order)
select 'Car', 'Saloon car, up to 4 passengers', 4, coalesce((select transport_price from public.inspection_settings where id), 5000), 1
where not exists (select 1 from public.transport_categories);

create table if not exists public.transport_requests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.inspection_bookings (id) on delete cascade,
  category_id uuid references public.transport_categories (id) on delete set null,
  -- Snapshots, so later price or name changes don't rewrite a booking.
  category_name text not null check (char_length(category_name) between 1 and 40),
  passengers int not null default 1 check (passengers between 1 and 60),
  pickup_details text not null check (char_length(pickup_details) between 1 and 300),
  price_naira int not null check (price_naira >= 0),
  status public.transport_status not null default 'requested',
  -- Filled in by whoever arranges the trip; shown to the customer.
  driver_name text check (char_length(driver_name) between 2 and 100),
  driver_phone text check (char_length(driver_phone) between 7 and 20),
  vehicle_details text check (char_length(vehicle_details) <= 120),
  note text check (char_length(note) <= 300),
  arranged_by uuid references auth.users (id) on delete set null,
  arranged_at timestamptz,
  refund_status public.transport_refund_status not null default 'none',
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status not in ('arranged', 'en_route', 'completed') or (driver_name is not null and driver_phone is not null))
);
create index if not exists transport_requests_status_idx on public.transport_requests (status);

-- Bookings made before this migration get a request with what they had.
insert into public.transport_requests (booking_id, category_id, category_name, passengers, pickup_details, price_naira, status)
select b.id, c.id, coalesce(c.name, 'Car'), 1, coalesce(b.pickup_details, 'Not given'), b.transport_price,
  (case when b.status = 'cancelled' then 'cancelled' else 'requested' end)::public.transport_status
from public.inspection_bookings b
left join lateral (select id, name from public.transport_categories order by sort_order, price_naira limit 1) c on true
where b.needs_transport
on conflict (booking_id) do nothing;

-- ───────────────────────────── Helpers ─────────────────────────────

-- The OCHWORLD team, or the assistant assigned to the booking.
create or replace function public.can_handle_transport(p_booking uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from public.inspection_bookings b
    join public.inspection_assistants a on a.id = b.assistant_id
    where b.id = p_booking and a.user_id = (select auth.uid()))
$$;

create or replace function public.transport_touch()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists transport_categories_touch on public.transport_categories;
create trigger transport_categories_touch before update on public.transport_categories
  for each row execute function public.transport_touch();
drop trigger if exists transport_requests_touch on public.transport_requests;
create trigger transport_requests_touch before update on public.transport_requests
  for each row execute function public.transport_touch();

-- Keeps the request in step with its booking: a cancelled booking cancels the
-- trip; a new time sends an arranged trip back to "requested" for re-checking.
create or replace function public.sync_transport_with_booking()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.transport_requests set status = 'cancelled'
    where booking_id = new.id and status in ('requested', 'arranged', 'en_route');
  elsif new.starts_at is distinct from old.starts_at then
    update public.transport_requests set status = 'requested'
    where booking_id = new.id and status in ('arranged', 'en_route');
    if found then
      insert into public.inspection_booking_events (booking_id, actor_id, event, details)
      values (new.id, auth.uid(), 'transport', jsonb_build_object('to', 'requested', 'why', 'rescheduled'));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists inspection_booking_transport_sync on public.inspection_bookings;
create trigger inspection_booking_transport_sync after update of status, starts_at on public.inspection_bookings
  for each row execute function public.sync_transport_with_booking();

-- ───────────────────────────── Booking engine changes ─────────────────────────────

-- Same as migration 13, except a free company vehicle is no longer required:
-- one is reserved if free, otherwise the trip is arranged by hand.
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

  update public.inspection_bookings
  set starts_at = p_start, ends_at = e, assistant_id = a, vehicle_id = v
  where id = b.id;
  return true;
end $$;

-- Free start times. Transport is offered whenever a vehicle type is on offer.
create or replace function public.inspection_available_slots(p_property uuid, p_type uuid, p_day date)
returns table (starts_at timestamptz, ends_at timestamptz, transport_available boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  s public.inspection_settings;
  t public.inspection_types;
  oh public.inspection_operating_hours;
  d smallint;
  cur timestamptz;
  fin timestamptz;
  e timestamptz;
  offered boolean := exists (select 1 from public.transport_categories where is_active);
begin
  select * into s from public.inspection_settings where id;
  select * into t from public.inspection_types where id = p_type and is_active;
  if not found then return; end if;
  select district_id into d from public.properties where id = p_property and status = 'published';
  if not found then return; end if;
  select * into oh from public.inspection_operating_hours where weekday = extract(dow from p_day)::smallint;
  if oh.opens_at is null then return; end if;
  cur := (p_day + oh.opens_at) at time zone s.time_zone;
  fin := (p_day + oh.closes_at) at time zone s.time_zone;
  while cur + make_interval(mins => t.duration_minutes) <= fin loop
    e := cur + make_interval(mins => t.duration_minutes);
    if public.inspection_slot_problem(cur, e) is null
       and public.inspection_property_is_free(p_property, cur, e)
       and public.inspection_pick_assistant(cur, e, t.prep_minutes, d) is not null then
      starts_at := cur;
      ends_at := e;
      transport_available := offered;
      return next;
    end if;
    cur := cur + make_interval(mins => s.slot_step_minutes);
  end loop;
end $$;

-- Hold a time. New in migration 22: the vehicle type and number of passengers.
-- Without a type, the cheapest active type with enough seats is used.
-- Errors (message): sign_in_required, unknown_inspection_type, property_unavailable,
-- invalid_details, slot_unavailable (detail = reason), transport_unavailable (no type fits).
drop function if exists public.hold_inspection(uuid, uuid, timestamptz, boolean, text, text, text, uuid);
create or replace function public.hold_inspection(
  p_property uuid, p_type uuid, p_starts_at timestamptz, p_needs_transport boolean,
  p_pickup text, p_contact_name text, p_contact_phone text, p_idempotency_key uuid,
  p_transport_category uuid default null, p_passengers int default null)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  s public.inspection_settings;
  t public.inspection_types;
  cat public.transport_categories;
  riders int := coalesce(p_passengers, 1);
  transport boolean := coalesce(p_needs_transport, false);
  fare int := 0;
  existing uuid;
  problem text;
  b uuid;
  expires timestamptz;
  email text;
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
  if not exists (select 1 from public.properties where id = p_property and status = 'published') then
    raise exception 'property_unavailable' using errcode = 'P0002';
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
      where is_active and seats >= riders order by price_naira, seats, sort_order limit 1;
      if not found then raise exception 'transport_unavailable' using errcode = 'P0001'; end if;
    end if;
    fare := cat.price_naira;
  end if;

  problem := public.inspection_slot_problem(p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes));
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
    inspection_price, transport_price, payment_status, idempotency_key)
  values (
    p_property, uid, t.id, p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes), 'held', expires,
    transport, case when transport then left(trim(p_pickup), 300) end, trim(p_contact_name), trim(p_contact_phone), email,
    t.price, fare,
    (case when t.price + fare = 0 then 'not_required' else 'unpaid' end)::public.inspection_payment_status,
    p_idempotency_key)
  returning id into b;

  if transport then
    insert into public.transport_requests (booking_id, category_id, category_name, passengers, pickup_details, price_naira)
    values (b, cat.id, cat.name, riders, left(trim(p_pickup), 300), fare);
  end if;

  if not public.inspection_reserve(b, p_starts_at, null, null, expires) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';
  end if;
  return b;
end $$;

-- Upcoming bookings the operations team must fix. The vehicle check of
-- migration 13 is replaced by trips that still need arranging or refunding.
create or replace function public.inspection_conflicts()
returns table (booking_id uuid, reason text)
language sql stable security definer set search_path = public as $$
  select b.id, case when a.id is null then 'No assistant assigned'
                    when not a.is_active then 'Assistant is no longer active'
                    else 'Assistant has time off during this inspection' end
  from public.inspection_bookings b
  left join public.inspection_assistants a on a.id = b.assistant_id
  where public.is_platform_admin() and b.status in ('held', 'confirmed') and b.ends_at > now()
    and (a.id is null or not a.is_active or exists (
      select 1 from public.inspection_time_off t
      where t.resource = 'assistant' and t.resource_id = a.id and t.period && tstzrange(b.starts_at, b.ends_at)))
  union all
  select b.id, 'Transport not arranged yet'
  from public.inspection_bookings b
  join public.transport_requests r on r.booking_id = b.id
  where public.is_platform_admin() and b.status = 'confirmed' and b.ends_at > now() and r.status = 'requested'
  union all
  select b.id, 'Transport could not be arranged: refund due'
  from public.inspection_bookings b
  join public.transport_requests r on r.booking_id = b.id
  where public.is_platform_admin() and r.refund_status = 'due'
$$;

-- ───────────────────────────── Arranging trips ─────────────────────────────

-- Record who is driving (or change it). The team or the booking's assistant.
create or replace function public.arrange_transport(
  p_request uuid, p_driver_name text, p_driver_phone text, p_vehicle text default null, p_note text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r public.transport_requests; b public.inspection_bookings;
begin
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
  update public.transport_requests
  set status = 'arranged', driver_name = left(trim(p_driver_name), 100), driver_phone = left(trim(p_driver_phone), 20),
      vehicle_details = left(nullif(trim(p_vehicle), ''), 120), note = left(nullif(trim(p_note), ''), 300),
      arranged_by = (select auth.uid()), arranged_at = now()
  where id = r.id;
  insert into public.inspection_booking_events (booking_id, actor_id, event, details)
  values (r.booking_id, (select auth.uid()), 'transport', jsonb_build_object('from', r.status, 'to', 'arranged'));
end $$;

-- Move a trip along: arranged → en_route → completed, or mark it unavailable.
-- Unavailable on an unpaid booking drops the transport price; on a paid one
-- it is marked for refund (the team refunds by hand in Paystack).
create or replace function public.set_transport_status(p_request uuid, p_status public.transport_status)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r public.transport_requests; b public.inspection_bookings;
begin
  select * into r from public.transport_requests where id = p_request for update;
  if not found or not public.can_handle_transport(r.booking_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into b from public.inspection_bookings where id = r.booking_id for update;
  if not ((r.status = 'arranged' and p_status in ('en_route', 'requested'))
       or (r.status = 'en_route' and p_status = 'completed')
       or (r.status in ('requested', 'arranged') and p_status = 'unavailable' and b.status in ('held', 'confirmed', 'expired'))) then
    raise exception 'cannot_change' using errcode = 'P0001';
  end if;
  if p_status in ('en_route', 'completed') and b.status not in ('confirmed', 'completed') then
    raise exception 'cannot_change' using errcode = 'P0001';
  end if;

  if p_status = 'unavailable' then
    if b.payment_status in ('paid', 'refund_due') then
      update public.transport_requests set status = 'unavailable', refund_status = 'due' where id = r.id;
      update public.inspection_bookings set needs_attention = coalesce(needs_attention, 'transport_refund_due') where id = b.id;
    else
      update public.transport_requests set status = 'unavailable' where id = r.id;
      update public.inspection_bookings
      set transport_price = 0,
          payment_status = case when inspection_price = 0 then 'not_required'::public.inspection_payment_status else payment_status end
      where id = b.id;
    end if;
  else
    update public.transport_requests set status = p_status where id = r.id;
  end if;
  insert into public.inspection_booking_events (booking_id, actor_id, event, details)
  values (r.booking_id, (select auth.uid()), 'transport', jsonb_build_object('from', r.status, 'to', p_status));
end $$;

-- The team records that the transport part was refunded.
create or replace function public.mark_transport_refunded(p_request uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r public.transport_requests;
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.transport_requests set refund_status = 'refunded', refunded_at = now()
  where id = p_request and refund_status = 'due'
  returning * into r;
  if r.id is null then raise exception 'cannot_change' using errcode = 'P0001'; end if;
  update public.inspection_bookings set needs_attention = null
  where id = r.booking_id and needs_attention = 'transport_refund_due';
  insert into public.inspection_booking_events (booking_id, actor_id, event, details)
  values (r.booking_id, (select auth.uid()), 'transport_refunded', jsonb_build_object('amount', r.price_naira));
  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values ((select auth.uid()), 'transport_refunded', 'transport_request', r.id, jsonb_build_object('amount', r.price_naira));
end $$;

-- ───────────────────────────── Security ─────────────────────────────

alter table public.transport_categories enable row level security;
alter table public.transport_requests enable row level security;

drop policy if exists "Anyone reads active transport types" on public.transport_categories;
create policy "Anyone reads active transport types" on public.transport_categories
  for select using (is_active or public.is_platform_admin());
drop policy if exists "Admins manage transport types" on public.transport_categories;
create policy "Admins manage transport types" on public.transport_categories
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());

-- Customer, the booking's assistant and the team. Not the listing's organization.
drop policy if exists "Read own or handled transport" on public.transport_requests;
create policy "Read own or handled transport" on public.transport_requests
  for select using (
    exists (select 1 from public.inspection_bookings b where b.id = booking_id and b.customer_id = (select auth.uid()))
    or public.can_handle_transport(booking_id)
  );

revoke all on public.transport_categories, public.transport_requests from anon, authenticated;
grant select on public.transport_categories to anon, authenticated;
grant insert, update, delete on public.transport_categories to authenticated;
grant select on public.transport_requests to authenticated;
grant all on public.transport_categories, public.transport_requests to service_role;

revoke all on function public.can_handle_transport(uuid) from public, anon;
grant execute on function public.can_handle_transport(uuid) to authenticated;
revoke all on function public.sync_transport_with_booking() from public, anon, authenticated;
revoke all on function public.transport_touch() from public, anon, authenticated;
revoke all on function public.inspection_reserve(uuid, timestamptz, uuid, uuid, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.inspection_available_slots(uuid, uuid, date) from public;
grant execute on function public.inspection_available_slots(uuid, uuid, date) to anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.hold_inspection(uuid, uuid, timestamptz, boolean, text, text, text, uuid, uuid, int)',
    'public.inspection_conflicts()',
    'public.arrange_transport(uuid, text, text, text, text)',
    'public.set_transport_status(uuid, public.transport_status)',
    'public.mark_transport_refunded(uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ===================== supabase/migrations/20261219000023_notifications.sql =====================
-- Migration 23: notifications (architecture proposal §8.3, Phase 8).
--
-- * notifications: in-app notices, one row per person. Each person reads and
--   marks only their own.
-- * notification_outbox: emails waiting to be sent, written in the same
--   transaction as the change that caused them. The website's server sends
--   them with Resend, proving itself with the server token (as for payments);
--   if email is down the business change still stands and the email waits.
-- * Triggers write the notices, so every path (website, webhook, team) is
--   covered. Each notice's words are chosen here per recipient, so a listing's
--   organization never receives a customer's contact details, and emails
--   carry only a short summary and a link (details stay behind sign-in).
--
-- Owner's choices (14 Dec 2026): Resend; emails to customers, assistants
-- (OCHWORLD staff), the OCHWORLD team, and agencies and landlords.
-- Safe to run twice.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (char_length(kind) between 2 and 60),
  title text not null check (char_length(title) between 2 and 140),
  body text check (char_length(body) <= 500),
  -- Path on the site, e.g. /dashboard/inspections/<id>.
  link text check (link ~ '^/[A-Za-z0-9/_?=&%.-]*$'),
  entity text,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid references public.notifications (id) on delete cascade,
  channel text not null default 'email' check (channel in ('email')),
  to_address text not null check (to_address ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  subject text not null check (char_length(subject) between 2 and 160),
  body_text text not null check (char_length(body_text) <= 2000),
  link text,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  failed_at timestamptz,
  last_error text check (char_length(last_error) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists notification_outbox_pending_idx on public.notification_outbox (next_attempt_at)
  where sent_at is null and failed_at is null;

-- ───────────────────────────── Writing notices (internal) ─────────────────────────────

create or replace function public.notify(
  p_user uuid, p_kind text, p_title text, p_body text, p_link text,
  p_entity text default null, p_entity_id uuid default null, p_email boolean default true)
returns void language plpgsql volatile security definer set search_path = public as $$
declare n uuid; addr text;
begin
  if p_user is null then return; end if;
  insert into public.notifications (user_id, kind, title, body, link, entity, entity_id)
  values (p_user, p_kind, left(p_title, 140), left(p_body, 500), p_link, p_entity, p_entity_id)
  returning id into n;
  if p_email then
    select u.email into addr from auth.users u where u.id = p_user;
    if addr ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      insert into public.notification_outbox (notification_id, to_address, subject, body_text, link)
      values (n, addr, left('OCHWORLD: ' || p_title, 160), left(coalesce(p_body, p_title), 2000), p_link);
    end if;
  end if;
end $$;

create or replace function public.notify_platform_team(
  p_kind text, p_title text, p_body text, p_link text, p_entity text default null, p_entity_id uuid default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r record;
begin
  for r in select user_id from public.platform_admins loop
    perform public.notify(r.user_id, p_kind, p_title, p_body, p_link, p_entity, p_entity_id, true);
  end loop;
end $$;

-- Owners and admins of an organization (or every member, for enquiries).
create or replace function public.notify_organization(
  p_org uuid, p_kind text, p_title text, p_body text, p_link text,
  p_entity text default null, p_entity_id uuid default null, p_everyone boolean default false)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r record;
begin
  for r in select user_id from public.organization_members
           where organization_id = p_org and (p_everyone or role in ('owner', 'admin')) loop
    perform public.notify(r.user_id, p_kind, p_title, p_body, p_link, p_entity, p_entity_id, true);
  end loop;
end $$;

create or replace function public.notification_when(p_at timestamptz)
returns text language sql stable set search_path = public as $$
  select to_char(p_at at time zone coalesce((select time_zone from public.inspection_settings where id), 'Africa/Lagos'),
                 'FMDay FMDD Mon, HH24:MI')
$$;

-- ───────────────────────────── Inspections ─────────────────────────────

create or replace function public.notify_inspection_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  title text;
  org uuid;
  assistant_user uuid;
  old_assistant_user uuid;
  link text := '/dashboard/inspections/' || new.id;
  at_text text := public.notification_when(new.starts_at);
begin
  select p.title, p.organization_id into title, org from public.properties p where p.id = new.property_id;
  select user_id into assistant_user from public.inspection_assistants where id = new.assistant_id;

  -- Confirmed (paid, free, pay-later, or a paid booking given a new time).
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    perform public.notify(new.customer_id, 'inspection_confirmed', 'Inspection confirmed',
      'Your inspection of ' || coalesce(title, 'the property') || ' is confirmed for ' || at_text || '.', link, 'inspection', new.id);
    perform public.notify(assistant_user, 'inspection_assigned', 'New inspection: ' || at_text,
      coalesce(title, 'A property') || '. Open OCHWORLD for the customer and pickup details.', '/dashboard/assignments', 'inspection', new.id);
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
        'Your inspection of ' || coalesce(title, 'the property') || ' on ' || at_text || ' was cancelled.'
        || case when new.payment_status = 'refund_due' then ' You''ll be refunded.' else '' end, link, 'inspection', new.id);
    end if;
    if old.status = 'confirmed' then
      perform public.notify(assistant_user, 'inspection_cancelled', 'Inspection cancelled: ' || at_text,
        coalesce(title, 'A property') || ' is no longer booked.', '/dashboard/assignments', 'inspection', new.id);
      perform public.notify_organization(org, 'inspection_cancelled', 'Inspection cancelled',
        'The inspection of ' || coalesce(title, 'your listing') || ' on ' || at_text || ' was cancelled.', '/dashboard', 'inspection', new.id);
    end if;
    return new;
  end if;

  if new.status = 'confirmed' and old.status = 'confirmed' and new.starts_at is distinct from old.starts_at then
    perform public.notify(new.customer_id, 'inspection_moved', 'Inspection moved',
      'Your inspection of ' || coalesce(title, 'the property') || ' is now on ' || at_text || '.', link, 'inspection', new.id);
    if new.assistant_id is not distinct from old.assistant_id then
      perform public.notify(assistant_user, 'inspection_moved', 'Inspection moved to ' || at_text,
        coalesce(title, 'A property') || ' (was ' || public.notification_when(old.starts_at) || ').', '/dashboard/assignments', 'inspection', new.id);
    end if;
    perform public.notify_organization(org, 'inspection_moved', 'Inspection moved',
      'The inspection of ' || coalesce(title, 'your listing') || ' is now on ' || at_text || '.', '/dashboard', 'inspection', new.id);
  end if;

  if new.status = 'confirmed' and old.status = 'confirmed' and new.assistant_id is distinct from old.assistant_id then
    select user_id into old_assistant_user from public.inspection_assistants where id = old.assistant_id;
    perform public.notify(assistant_user, 'inspection_assigned', 'New inspection: ' || at_text,
      coalesce(title, 'A property') || '. Open OCHWORLD for the customer and pickup details.', '/dashboard/assignments', 'inspection', new.id);
    perform public.notify(old_assistant_user, 'inspection_unassigned', 'Inspection reassigned',
      coalesce(title, 'A property') || ' on ' || at_text || ' was given to another assistant.', '/dashboard/assignments', 'inspection', new.id);
  end if;

  if new.needs_attention is not null and new.needs_attention is distinct from old.needs_attention then
    perform public.notify_platform_team('inspection_attention', 'Booking needs attention',
      'Booking ' || new.reference || ': ' || replace(new.needs_attention, '_', ' ') || '.', link, 'inspection', new.id);
  end if;
  return new;
end $$;
drop trigger if exists inspection_booking_notify on public.inspection_bookings;
create trigger inspection_booking_notify after update on public.inspection_bookings
  for each row execute function public.notify_inspection_change();

-- ───────────────────────────── Transport ─────────────────────────────

create or replace function public.notify_transport_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  select * into b from public.inspection_bookings where id = new.booking_id;
  if new.status = 'arranged' and (old.status is distinct from 'arranged'
       or new.driver_name is distinct from old.driver_name or new.driver_phone is distinct from old.driver_phone) then
    perform public.notify(b.customer_id, 'transport_arranged', 'Your driver is arranged',
      'For your inspection on ' || public.notification_when(b.starts_at) || '. Open your booking for the driver''s name and phone.',
      '/dashboard/inspections/' || b.id, 'inspection', b.id);
  elsif new.status = 'unavailable' and old.status is distinct from 'unavailable' then
    perform public.notify(b.customer_id, 'transport_unavailable', 'Transport not available',
      'We couldn''t arrange transport for your inspection on ' || public.notification_when(b.starts_at) || '.'
      || case when new.refund_status = 'due' then ' The transport part will be refunded.' else ' You won''t be charged for it.' end,
      '/dashboard/inspections/' || b.id, 'inspection', b.id);
  end if;
  if new.refund_status = 'due' and old.refund_status is distinct from 'due' then
    perform public.notify_platform_team('transport_refund_due', 'Transport refund due',
      'Booking ' || b.reference || ': refund the transport part in Paystack.', '/dashboard/transport', 'inspection', b.id);
  elsif new.refund_status = 'refunded' and old.refund_status = 'due' then
    perform public.notify(b.customer_id, 'transport_refunded', 'Transport refunded',
      'The transport part of booking ' || b.reference || ' was refunded.', '/dashboard/inspections/' || b.id, 'inspection', b.id);
  end if;
  return new;
end $$;
drop trigger if exists transport_request_notify on public.transport_requests;
create trigger transport_request_notify after update on public.transport_requests
  for each row execute function public.notify_transport_change();

-- ───────────────────────────── Ads ─────────────────────────────

create or replace function public.notify_ad_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare title text;
begin
  select p.title into title from public.properties p where p.id = new.property_id;
  if tg_op = 'INSERT' then
    perform public.notify_platform_team('ad_review', 'Ad waiting for review',
      coalesce(title, 'A listing') || ' (' || new.reference || ').', '/dashboard/operations/ads', 'ad_campaign', new.id);
    return new;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'approved' then
      perform public.notify_organization(new.organization_id, 'ad_approved', 'Ad approved: ready to pay',
        coalesce(title, 'Your listing') || ' can go live once paid.', '/dashboard/ads', 'ad_campaign', new.id);
    elsif new.status = 'rejected' then
      perform public.notify_organization(new.organization_id, 'ad_rejected', 'Ad not approved',
        coalesce(title, 'Your listing') || ': ' || coalesce(new.rejection_reason, 'see the Ads page') || '.', '/dashboard/ads', 'ad_campaign', new.id);
    elsif new.status = 'active' and old.status = 'approved' then
      perform public.notify_organization(new.organization_id, 'ad_live', 'Ad is live',
        coalesce(title, 'Your listing') || ' now shows in Sponsored spots.', '/dashboard/ads', 'ad_campaign', new.id);
    elsif new.status = 'paused' then
      perform public.notify_organization(new.organization_id, 'ad_paused', 'Ad paused by OCHWORLD',
        coalesce(title, 'Your listing') || '. Contact OCHWORLD if you have questions.', '/dashboard/ads', 'ad_campaign', new.id);
    end if;
  end if;
  if new.needs_attention is not null and new.needs_attention is distinct from old.needs_attention then
    perform public.notify_platform_team('ad_attention', 'Ad payment needs checking',
      new.reference || ': ' || replace(new.needs_attention, '_', ' ') || '.', '/dashboard/operations/ads', 'ad_campaign', new.id);
  end if;
  return new;
end $$;
drop trigger if exists ad_campaign_notify on public.ad_campaigns;
create trigger ad_campaign_notify after insert or update on public.ad_campaigns
  for each row execute function public.notify_ad_change();

-- ───────────────────────────── Verification ─────────────────────────────

create or replace function public.notify_verification_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.verification_status = 'submitted' then
    perform public.notify_platform_team('verification_submitted', 'Verification to review',
      new.name || ' sent documents for review.', '/dashboard/operations/verifications', 'organization', new.id);
  elsif new.verification_status = 'approved' then
    perform public.notify_organization(new.id, 'verification_approved', 'Account verified',
      new.name || ' is verified. Your listings can now be published.', '/dashboard/setup', 'organization', new.id);
  elsif new.verification_status = 'rejected' then
    perform public.notify_organization(new.id, 'verification_rejected', 'Verification not approved',
      'Open Setup to see why and send the documents again.', '/dashboard/setup', 'organization', new.id);
  end if;
  return new;
end $$;
drop trigger if exists organization_verification_notify on public.organizations;
create trigger organization_verification_notify after update of verification_status on public.organizations
  for each row when (new.verification_status is distinct from old.verification_status)
  execute function public.notify_verification_change();

-- ───────────────────────────── Enquiries ─────────────────────────────

-- Every member of the listing's organization (they all answer enquiries).
-- The email says only that there is one: the message stays behind sign-in.
create or replace function public.notify_new_enquiry()
returns trigger language plpgsql security definer set search_path = public as $$
declare title text;
begin
  select p.title into title from public.properties p where p.id = new.property_id;
  perform public.notify_organization(new.organization_id, 'enquiry', 'New enquiry',
    'About ' || coalesce(title, 'one of your listings') || '. Open OCHWORLD to read and reply.', '/dashboard/enquiries',
    'enquiry', new.id, true);
  return new;
end $$;
drop trigger if exists enquiry_notify on public.enquiries;
create trigger enquiry_notify after insert on public.enquiries
  for each row execute function public.notify_new_enquiry();

-- ───────────────────────────── Reading and delivery ─────────────────────────────

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'sign_in_required' using errcode = '28000'; end if;
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end $$;

-- The website's server takes up to p_limit due emails. Each is leased for 10
-- minutes so two senders never send the same one.
create or replace function public.claim_notification_emails(p_token text, p_limit int default 20)
returns table (id uuid, to_address text, subject text, body_text text, link text)
language plpgsql volatile security definer set search_path = public, private as $$
begin
  if p_token is null or not exists (
    select 1 from private.payment_server_token t where t.token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
  with due as (
    select o.id from public.notification_outbox o
    where o.sent_at is null and o.failed_at is null and o.next_attempt_at <= now()
    order by o.next_attempt_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  )
  update public.notification_outbox o
  set attempts = o.attempts + 1, next_attempt_at = now() + interval '10 minutes'
  from due where o.id = due.id
  returning o.id, o.to_address, o.subject, o.body_text, o.link;
end $$;

-- Result of one send. Failures retry after 1, 5, 30 minutes, 2 and 12 hours; then give up.
create or replace function public.finish_notification_email(p_token text, p_id uuid, p_ok boolean, p_error text default null)
returns void language plpgsql volatile security definer set search_path = public, private as $$
declare o public.notification_outbox;
begin
  if p_token is null or not exists (
    select 1 from private.payment_server_token t where t.token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into o from public.notification_outbox where id = p_id for update;
  if not found or o.sent_at is not null then return; end if;
  if p_ok then
    update public.notification_outbox set sent_at = now(), last_error = null where id = p_id;
  elsif o.attempts >= 6 then
    update public.notification_outbox set failed_at = now(), last_error = left(p_error, 500) where id = p_id;
  else
    update public.notification_outbox
    set last_error = left(p_error, 500),
        next_attempt_at = now() + (array[interval '1 minute', interval '5 minutes', interval '30 minutes',
                                         interval '2 hours', interval '12 hours'])[least(o.attempts, 5)]
    where id = p_id;
  end if;
end $$;

-- Counts for the team: waiting, sent today, given up.
create or replace function public.notification_outbox_summary()
returns table (waiting int, sent_today int, failed int)
language sql stable security definer set search_path = public as $$
  select count(*) filter (where sent_at is null and failed_at is null)::int,
         count(*) filter (where sent_at >= date_trunc('day', now()))::int,
         count(*) filter (where failed_at is not null)::int
  from public.notification_outbox
  where public.is_platform_admin()
$$;

-- ───────────────────────────── Security ─────────────────────────────

alter table public.notifications enable row level security;
alter table public.notification_outbox enable row level security;

drop policy if exists "Read own notifications" on public.notifications;
create policy "Read own notifications" on public.notifications
  for select using (user_id = (select auth.uid()));
drop policy if exists "Admins read the outbox" on public.notification_outbox;
create policy "Admins read the outbox" on public.notification_outbox
  for select using (public.is_platform_admin());

revoke all on public.notifications, public.notification_outbox from anon, authenticated;
grant select on public.notifications to authenticated;
grant select on public.notification_outbox to authenticated;
grant all on public.notifications, public.notification_outbox to service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'public.notify(uuid, text, text, text, text, text, uuid, boolean)',
    'public.notify_platform_team(text, text, text, text, text, uuid)',
    'public.notify_organization(uuid, text, text, text, text, text, uuid, boolean)',
    'public.notification_when(timestamptz)',
    'public.notify_inspection_change()',
    'public.notify_transport_change()',
    'public.notify_ad_change()',
    'public.notify_verification_change()',
    'public.notify_new_enquiry()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
revoke all on function public.notification_outbox_summary() from public, anon;
grant execute on function public.notification_outbox_summary() to authenticated;
-- The server calls these as an anonymous request; the token check inside protects them.
revoke all on function public.claim_notification_emails(text, int) from public;
grant execute on function public.claim_notification_emails(text, int) to anon, authenticated;
revoke all on function public.finish_notification_email(text, uuid, boolean, text) from public;
grant execute on function public.finish_notification_email(text, uuid, boolean, text) to anon, authenticated;

-- ===================== supabase/migrations/20261220000024_assistant_areas.sql =====================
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

-- ===================== supabase/migrations/20261221000025_booking_privacy.sql =====================
-- Migration 25: customer details stay with OCHWORLD (Phase 10, clean-up and safety).
--
-- Until now the listing's organization could read whole inspection_bookings
-- rows: the customer's name, phone, email and pickup address included. The
-- plan (§8.3) says agencies get a summary without contact details; customer
-- details go only to OCHWORLD's team and assistants. So:
-- * the booking read policy no longer includes organization members;
-- * organization_inspections(org) gives members a summary of inspections on
--   their listings: when, which listing, which inspection type, status.
-- Safe to run twice.

drop policy if exists "Read own or related inspection bookings" on public.inspection_bookings;
create policy "Read own or related inspection bookings" on public.inspection_bookings
  for select using (
    customer_id = (select auth.uid())
    or public.is_platform_admin()
    or exists (select 1 from public.inspection_assistants a where a.id = assistant_id and a.user_id = (select auth.uid()))
  );

create or replace function public.organization_inspections(p_org uuid)
returns table (
  reference text, property_title text, property_slug text, inspection_type text,
  starts_at timestamptz, ends_at timestamptz, status public.inspection_status)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_org_member(p_org) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query
  select b.reference, p.title, p.slug, t.name, b.starts_at, b.ends_at, b.status
  from public.inspection_bookings b
  join public.properties p on p.id = b.property_id
  left join public.inspection_types t on t.id = b.inspection_type_id
  where p.organization_id = p_org
    and b.status in ('confirmed', 'completed', 'no_show')
    and b.starts_at >= now() - interval '30 days'
  order by b.starts_at
  limit 200;
end $$;

revoke all on function public.organization_inspections(uuid) from public, anon;
grant execute on function public.organization_inspections(uuid) to authenticated;

-- ===================== supabase/migrations/20261222000026_property_agents.sql =====================
-- Migration 26: agents per listing (proposal §9, Phase 12).
--
-- Owner's choices (14 Dec 2026):
-- * Each organization chooses: organizations.restrict_agents_to_assigned,
--   off by default, so nothing changes until an owner turns it on.
-- * When it is on, an agent works only on listings assigned to them
--   (property_agents) or that they created: they see and edit those, their
--   photos and their enquiries, and are notified only of those enquiries.
--   Owners and admins still see everything.
-- * Agents may request ads for listings they work on; owners and admins pay
--   (begin_ad_payment is unchanged) and OCHWORLD still reviews.
-- Published listings stay public to everyone, as before: the restriction is
-- about working on a listing, not about seeing the public page.
-- Safe to run twice.

alter table public.organizations
  add column if not exists restrict_agents_to_assigned boolean not null default false;
grant select (restrict_agents_to_assigned) on public.organizations to authenticated;
grant update (restrict_agents_to_assigned) on public.organizations to authenticated;

-- Who created a listing, set by the database (never by the form).
alter table public.properties
  add column if not exists created_by uuid references auth.users (id) on delete set null;

create or replace function public.properties_set_created_by()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
  else
    new.created_by := old.created_by;
  end if;
  return new;
end $$;
drop trigger if exists properties_set_created_by on public.properties;
create trigger properties_set_created_by before insert or update on public.properties
  for each row execute function public.properties_set_created_by();

create table if not exists public.property_agents (
  property_id uuid not null references public.properties (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  assigned_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (property_id, user_id)
);
create index if not exists property_agents_user_idx on public.property_agents (user_id, organization_id);

-- The organization comes from the listing, and the person must belong to it.
create or replace function public.property_agents_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select p.organization_id into new.organization_id from public.properties p where p.id = new.property_id;
  if new.organization_id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.organization_members m
                 where m.organization_id = new.organization_id and m.user_id = new.user_id) then
    raise exception 'not_a_member' using errcode = '23514';
  end if;
  new.assigned_by := (select auth.uid());
  return new;
end $$;
drop trigger if exists property_agents_check on public.property_agents;
create trigger property_agents_check before insert or update on public.property_agents
  for each row execute function public.property_agents_check();

-- Someone leaving an organization loses its assignments.
create or replace function public.property_agents_on_leave()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.property_agents where organization_id = old.organization_id and user_id = old.user_id;
  return old;
end $$;
drop trigger if exists organization_members_clear_assignments on public.organization_members;
create trigger organization_members_clear_assignments after delete on public.organization_members
  for each row execute function public.property_agents_on_leave();

-- ───────────────────────────── The rule ─────────────────────────────

-- May the signed-in person work on this listing (or, with no listing, on the
-- organization's shared items)? Team, owners and admins: always. Agents: when
-- the organization doesn't restrict them, or the listing is assigned to them
-- or was created by them.
create or replace function public.can_work_on_listing(p_org uuid, p_property uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin()
    or public.has_org_role(p_org, '{owner,admin}')
    or (
      public.is_org_member(p_org)
      and (
        not coalesce((select o.restrict_agents_to_assigned from public.organizations o where o.id = p_org), false)
        or (p_property is not null and (
          exists (select 1 from public.property_agents pa where pa.property_id = p_property and pa.user_id = (select auth.uid()))
          or exists (select 1 from public.properties p where p.id = p_property and p.created_by = (select auth.uid()))
        ))
      )
    )
$$;

-- For dashboard lists: null when the person works on every listing of the
-- organization, else the ids they work on.
create or replace function public.my_listing_ids(p_org uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select case
    when public.can_work_on_listing(p_org, null) then null
    else coalesce(array(
      select p.id from public.properties p
      where p.organization_id = p_org
        and (p.created_by = (select auth.uid())
             or exists (select 1 from public.property_agents pa where pa.property_id = p.id and pa.user_id = (select auth.uid())))
    ), '{}')
  end
$$;

-- Same name and signature as migration 3, used by photo policies and the media functions.
create or replace function public.can_manage_property(property uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.properties p
    where p.id = property and public.can_work_on_listing(p.organization_id, p.id)
  );
$$;

-- ───────────────────────────── Policies ─────────────────────────────

drop policy if exists "Members see all their organization's listings" on public.properties;
create policy "Members see all their organization's listings"
  on public.properties for select to authenticated
  using (public.can_work_on_listing(organization_id, id) or created_by = (select auth.uid()));

drop policy if exists "Members edit their organization's listings" on public.properties;
create policy "Members edit their organization's listings"
  on public.properties for update to authenticated
  using (public.can_work_on_listing(organization_id, id))
  with check (public.is_org_member(organization_id) or public.is_platform_admin());

drop policy if exists "Organizations read their enquiries; senders read their own" on public.enquiries;
create policy "Organizations read their enquiries; senders read their own"
  on public.enquiries for select to authenticated
  using (
    public.can_work_on_listing(organization_id, property_id)
    or sender_user_id = (select auth.uid())
  );

drop policy if exists "Members update enquiry status" on public.enquiries;
create policy "Members update enquiry status"
  on public.enquiries for update to authenticated
  using (public.can_work_on_listing(organization_id, property_id))
  with check (public.can_work_on_listing(organization_id, property_id));

alter table public.property_agents enable row level security;
drop policy if exists "Members see assignments" on public.property_agents;
create policy "Members see assignments" on public.property_agents for select to authenticated
  using (public.is_org_member(organization_id) or public.is_platform_admin());
drop policy if exists "Owners and admins assign" on public.property_agents;
create policy "Owners and admins assign" on public.property_agents for insert to authenticated
  with check (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());
drop policy if exists "Owners and admins unassign" on public.property_agents;
create policy "Owners and admins unassign" on public.property_agents for delete to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());
revoke all on public.property_agents from anon, authenticated;
grant select, insert, delete on public.property_agents to authenticated;
grant all on public.property_agents to service_role;

-- ───────────────────────────── Enquiry notices ─────────────────────────────

-- Owners and admins, plus the agents who work on the listing.
create or replace function public.notify_new_enquiry()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  title text;
  restricted boolean;
  r record;
begin
  select p.title into title from public.properties p where p.id = new.property_id;
  select o.restrict_agents_to_assigned into restricted from public.organizations o where o.id = new.organization_id;
  for r in
    select m.user_id from public.organization_members m
    where m.organization_id = new.organization_id
      and (m.role in ('owner', 'admin') or not coalesce(restricted, false)
           or exists (select 1 from public.property_agents pa where pa.property_id = new.property_id and pa.user_id = m.user_id)
           or exists (select 1 from public.properties p where p.id = new.property_id and p.created_by = m.user_id))
  loop
    perform public.notify(r.user_id, 'enquiry', 'New enquiry',
      'About ' || coalesce(title, 'one of your listings') || '. Open OCHWORLD to read and reply.', '/dashboard/enquiries',
      'enquiry', new.id, true);
  end loop;
  return new;
end $$;

-- ───────────────────────────── Ads ─────────────────────────────

-- As migration 21, except agents may request ads for listings they work on.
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
  if prop.id is null or not public.is_org_member(prop.organization_id) or not public.can_work_on_listing(prop.organization_id, prop.id) then
    raise exception 'Only your organization''s team can promote this listing' using errcode = '42501';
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

-- Owners and admins cancel any request; an agent can withdraw their own before it is approved.
create or replace function public.cancel_ad_campaign(p_campaign uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare c public.ad_campaigns;
begin
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null or not (
       public.has_org_role(c.organization_id, '{owner,admin}')
       or (c.created_by = (select auth.uid()) and c.status = 'pending_review' and public.is_org_member(c.organization_id))) then
    raise exception 'Campaign not found' using errcode = '42501';
  end if;
  if c.status not in ('pending_review', 'approved') then
    raise exception 'cannot_cancel' using errcode = '55000';
  end if;
  update public.ad_campaigns set status = 'cancelled', updated_at = now() where id = c.id;
end;
$$;

-- Agents see the campaigns they requested (results included); owners and admins see all.
drop policy if exists "Agents read campaigns they requested" on public.ad_campaigns;
create policy "Agents read campaigns they requested" on public.ad_campaigns for select to authenticated
  using (created_by = (select auth.uid()) and public.is_org_member(organization_id));

-- The agent who asked also hears the outcome (owners and admins already do, migration 23).
create or replace function public.notify_ad_requester()
returns trigger language plpgsql security definer set search_path = public as $$
declare title text;
begin
  if new.created_by is null or public.has_org_role_of(new.organization_id, new.created_by, '{owner,admin}') then return new; end if;
  if new.status is distinct from old.status and new.status in ('approved', 'rejected', 'active') then
    select p.title into title from public.properties p where p.id = new.property_id;
    perform public.notify(new.created_by, 'ad_' || new.status::text,
      case new.status when 'approved' then 'Ad approved: waiting for payment'
                      when 'rejected' then 'Ad not approved'
                      else 'Ad is live' end,
      coalesce(title, 'Your listing') || case new.status
        when 'approved' then '. Your organization''s owner or admin can pay for it on the Ads page.'
        when 'rejected' then ': ' || coalesce(new.rejection_reason, 'see the Ads page') || '.'
        else ' now shows in Sponsored spots.' end,
      '/dashboard/ads', 'ad_campaign', new.id, true);
  end if;
  return new;
end $$;

create or replace function public.has_org_role_of(p_org uuid, p_user uuid, p_roles public.org_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organization_members m
                 where m.organization_id = p_org and m.user_id = p_user and m.role = any (p_roles))
$$;

drop trigger if exists ad_campaign_notify_requester on public.ad_campaigns;
create trigger ad_campaign_notify_requester after update on public.ad_campaigns
  for each row execute function public.notify_ad_requester();

-- ───────────────────────────── Grants ─────────────────────────────

revoke all on function public.can_work_on_listing(uuid, uuid) from public, anon;
grant execute on function public.can_work_on_listing(uuid, uuid) to authenticated;
revoke all on function public.my_listing_ids(uuid) from public, anon;
grant execute on function public.my_listing_ids(uuid) to authenticated;
revoke all on function public.has_org_role_of(uuid, uuid, public.org_role[]) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.properties_set_created_by()', 'public.property_agents_check()', 'public.property_agents_on_leave()',
    'public.notify_new_enquiry()', 'public.notify_ad_requester()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- ===================== supabase/migrations/20261223000027_booking_notes.sql =====================
-- Migration 27: a customer's note on an inspection booking (Phase 13, the
-- 3-step booking from the owner's 15 Dec 2026 designs: "Special request").
--
-- * The customer adds or changes it while the booking is held or confirmed and
--   still in the future. Nobody else writes it.
-- * It is part of the booking row, so it is read by exactly those who read the
--   booking today: the customer, the OCHWORLD team and the property assistants
--   (migrations 13, 24, 25). The listing's organization does not see it:
--   organization_inspections() has no such column.
-- Safe to run twice.

alter table public.inspection_bookings
  add column if not exists customer_note text check (char_length(customer_note) <= 500);

create or replace function public.set_inspection_note(p_booking uuid, p_note text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare b public.inspection_bookings;
begin
  select * into b from public.inspection_bookings where id = p_booking for update;
  if b.id is null or b.customer_id is distinct from (select auth.uid()) then
    raise exception 'Booking not found' using errcode = '42501';
  end if;
  if b.status not in ('held', 'confirmed') or b.starts_at <= now() then
    raise exception 'cannot_change' using errcode = '55000';
  end if;
  update public.inspection_bookings
  set customer_note = nullif(btrim(left(p_note, 500)), ''), updated_at = now()
  where id = b.id;
end;
$$;

revoke all on function public.set_inspection_note(uuid, text) from public, anon;
grant execute on function public.set_inspection_note(uuid, text) to authenticated;

-- ===================== supabase/migrations/20261224000028_listing_details.sql =====================
-- Migration 28: listing details from the owner's 15 Dec 2026 property page
-- design. All optional, filled in by the listing's agency and shown as what
-- the agency states; nothing here means OCHWORLD has checked it.
--
-- * title_document: the title the agency says the property has (C of O, ...).
-- * land_size_sqm: the plot, separate from the floor area in area_sqm.
-- * completion_percent and development_note: for homes still being built
--   ("Development status: 89% complete, finishing works left").
-- Same row and column rules as the rest of properties (migrations 2-4, 26):
-- public reads of published listings, writes by the listing's organization.
-- Safe to run twice.

alter table public.properties
  add column if not exists title_document text
    check (title_document in ('c_of_o', 'r_of_o', 'deed_of_assignment', 'governors_consent', 'allocation_letter', 'other')),
  add column if not exists land_size_sqm integer check (land_size_sqm > 0 and land_size_sqm <= 10000000),
  add column if not exists completion_percent smallint check (completion_percent between 0 and 100),
  add column if not exists development_note text check (char_length(development_note) <= 200);

-- ===================== supabase/migrations/20261225000029_listing_locations.sql =====================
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

-- ===================== supabase/migrations/20261226000030_land_title_summary.sql =====================
-- Migration 30: the owner asked (16 Dec 2026) to drop "Title searches" from
-- the Land and Title Matters summary on /legal-services. Changes the text only
-- while it still reads as migration 9 wrote it, so a later edit by the team is
-- never overwritten. Safe to run twice.

update public.legal_services
set summary = 'C of O processing, regularisation and Minister''s consent for land in the FCT.'
where summary = 'Title searches, C of O processing, regularisation and Minister''s consent for land in the FCT.';

-- ===================== supabase/migrations/20261227000031_inspection_modes.sql =====================
-- Migration 31: physical and virtual inspections, rides included in the fee.
--
-- Owner's choices (18 Dec 2026):
--   * only two inspection types: Physical (the customer visits) and Virtual
--     (a live video call with an OCHWORLD property assistant at the booked time);
--     Land inspection is no longer offered (kept, inactive, for old bookings);
--   * the inspection fee is set by the OCHWORLD team (platform admins) and covers
--     the ride: the customer never pays a separate transport fare;
--   * two ride options for physical inspections: Regular (motorcycle) and Comfort
--     (car). The choice is still recorded in transport_requests so the team can
--     arrange the vehicle and driver;
--   * virtual inspections never have a ride.
--
-- Old bookings keep their snapshot prices (inspection_price, transport_price).
-- Safe to run twice.

-- ───────────────────────────── Inspection types ─────────────────────────────

alter table public.inspection_types
  add column if not exists mode text not null default 'physical';
do $$ begin
  alter table public.inspection_types add constraint inspection_types_mode_check check (mode in ('physical', 'virtual'));
exception when duplicate_object then null; end $$;

-- The old "Standard inspection" becomes Physical (same row, so past bookings stay linked).
update public.inspection_types
set name = 'Physical inspection',
    description = 'Visit the property with an OCHWORLD property assistant.',
    mode = 'physical'
where slug = 'standard' and name = 'Standard inspection';

-- Land inspections are no longer offered.
update public.inspection_types set is_active = false where slug = 'land';

insert into public.inspection_types (slug, name, description, duration_minutes, prep_minutes, price, sort_order, mode)
select 'virtual', 'Virtual inspection',
       'A live video call: an OCHWORLD property assistant walks you through the property at the booked time.',
       30, 10, coalesce((select price from public.inspection_types where slug = 'standard'), 10000), 2, 'virtual'
where not exists (select 1 from public.inspection_types where slug = 'virtual');

-- ───────────────────────────── Ride options ─────────────────────────────

alter table public.transport_categories
  add column if not exists vehicle text not null default 'car';
do $$ begin
  alter table public.transport_categories add constraint transport_categories_vehicle_check check (vehicle in ('motorcycle', 'car'));
exception when duplicate_object then null; end $$;

-- The first type ("Car") becomes Comfort; any other old type is retired.
update public.transport_categories
set name = 'Comfort', vehicle = 'car', description = 'Air-conditioned car, up to 4 people', seats = 4, sort_order = 2
where name = 'Car';
insert into public.transport_categories (name, description, seats, price_naira, sort_order, vehicle)
select 'Regular', 'Motorcycle, for one person', 1, 0, 1, 'motorcycle'
where not exists (select 1 from public.transport_categories where name = 'Regular');
insert into public.transport_categories (name, description, seats, price_naira, sort_order, vehicle)
select 'Comfort', 'Air-conditioned car, up to 4 people', 4, 0, 2, 'car'
where not exists (select 1 from public.transport_categories where name = 'Comfort');
update public.transport_categories set is_active = false where name not in ('Regular', 'Comfort');

-- Rides are part of the inspection fee: no ride type can carry a price.
update public.transport_categories set price_naira = 0 where price_naira <> 0;
do $$ begin
  alter table public.transport_categories add constraint transport_categories_included check (price_naira = 0);
exception when duplicate_object then null; end $$;

-- ───────────────────────────── Holding a time ─────────────────────────────

-- Same as migration 22, except: a virtual type never has a ride, and the ride
-- is never charged (fare 0). The price comes only from inspection_types.
-- Errors (message): sign_in_required, unknown_inspection_type, property_unavailable,
-- invalid_details, slot_unavailable (detail = reason), transport_unavailable (no type fits).
create or replace function public.hold_inspection(
  p_property uuid, p_type uuid, p_starts_at timestamptz, p_needs_transport boolean,
  p_pickup text, p_contact_name text, p_contact_phone text, p_idempotency_key uuid,
  p_transport_category uuid default null, p_passengers int default null)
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

  problem := public.inspection_slot_problem(p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes));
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
    inspection_price, transport_price, payment_status, idempotency_key)
  values (
    p_property, uid, t.id, p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes), 'held', expires,
    transport, case when transport then left(trim(p_pickup), 300) end, trim(p_contact_name), trim(p_contact_phone), email,
    t.price, 0,
    (case when t.price = 0 then 'not_required' else 'unpaid' end)::public.inspection_payment_status,
    p_idempotency_key)
  returning id into b;

  if transport then
    insert into public.transport_requests (booking_id, category_id, category_name, passengers, pickup_details, price_naira)
    values (b, cat.id, cat.name, riders, left(trim(p_pickup), 300), 0);
  end if;

  if not public.inspection_reserve(b, p_starts_at, null, null, expires) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';
  end if;
  return b;
end $$;

-- ===================== supabase/migrations/20261228000032_default_team_assistant.sql =====================
-- Migration 32: a default "OCHWORLD team" assistant (owner, 18 Dec 2026: "just make it available for now").
--
-- Inspection times only show when an active property assistant is free. The live site
-- had none, so every day showed as unavailable. This adds one shared team assistant,
-- covering every area, Monday to Saturday 09:00-17:00, on the site's phone number.
-- Only added when no active assistant exists, so it never duplicates real staff.
-- The team can rename, change hours, or switch it off under Operations -> Settings.
-- It takes one inspection at a time; add real assistants for more.

insert into public.inspection_assistants (name, phone, work_days, starts_at, ends_at, is_active)
select 'OCHWORLD team', '07050308648', '{1,2,3,4,5,6}', '09:00', '17:00', true
where not exists (select 1 from public.inspection_assistants where is_active);

-- ===================== supabase/migrations/20261229000033_booking_reliability.sql =====================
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

-- ===================== supabase/migrations/20261230000034_query_indexes.sql =====================
-- Query indexes (owner's brief, 18 Dec 2026, Phase 5). Small tables today;
-- these keep the busiest reads quick as listings and bookings grow.
-- Safe to run twice.

-- SnapMap loads pins for the part of the map on screen (Phase 2): published
-- listings with a public point inside a latitude/longitude box, newest first.
create index if not exists properties_map_bounds_idx
  on public.properties (map_lat, map_lng)
  where status = 'published' and map_lat is not null and map_lng is not null;

-- "Newest" rows and the default search order across every listing type
-- (properties_search_idx only helps once a listing type is chosen).
create index if not exists properties_published_newest_idx
  on public.properties (published_at desc)
  where status = 'published';

-- release_expired_inspection_holds() runs before every hold, payment and
-- change; it only looks at live holds, so index just those.
create index if not exists inspection_bookings_live_holds_idx
  on public.inspection_bookings (hold_expires_at)
  where status = 'held';

-- Replaced by properties_map_bounds_idx (it only narrowed by status).
drop index if exists public.properties_map_point_idx;

-- ===================== supabase/migrations/20261231000035_virtual_call_link.sql =====================
-- Migration 35: video call link for virtual inspections (owner, 18 Dec 2026).
--
-- A virtual inspection is a live video call. The OCHWORLD team or the
-- booking's property assistant pastes a call link (Google Meet, Zoom,
-- WhatsApp and so on); the customer sees "Join video call" on the booking and
-- the link is emailed to them (notification outbox). Without a link, the
-- assistant WhatsApp video calls the customer's number at the booked time.
--
-- Only set_inspection_video_link() writes the column: bookings stay closed to
-- direct writes (migration 13). It can be read by whoever can already read the
-- booking (the customer, its assistant, area assistants and the team); the
-- listing's organization never reads booking rows (migration 25).
-- Safe to run twice.

alter table public.inspection_bookings
  add column if not exists video_link text
    check (char_length(video_link) between 12 and 500 and video_link ~ '^https://[^[:space:]<>"]+$');

create or replace function public.set_inspection_video_link(p_booking uuid, p_link text)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  b public.inspection_bookings;
  t public.inspection_types;
  link text := nullif(btrim(coalesce(p_link, '')), '');
  title text;
  starts text;
begin
  select * into b from public.inspection_bookings where id = p_booking for update;
  if not found or not public.can_handle_transport(b.id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into t from public.inspection_types where id = b.inspection_type_id;
  if t.mode is distinct from 'virtual' then
    raise exception 'not_virtual' using errcode = 'P0001';
  end if;
  if b.status not in ('held', 'confirmed') or b.ends_at <= now() then
    raise exception 'cannot_change' using errcode = 'P0001';
  end if;
  if link is not null and (char_length(link) not between 12 and 500 or link !~ '^https://[^[:space:]<>"]+$') then
    raise exception 'bad_link' using errcode = '22023';
  end if;
  if link is not distinct from b.video_link then
    return;
  end if;

  update public.inspection_bookings set video_link = link, updated_at = now() where id = b.id;
  insert into public.inspection_booking_events (booking_id, actor_id, event, details)
  values (b.id, (select auth.uid()), 'video_link', jsonb_build_object('set', link is not null));

  if link is not null then
    select p.title into title from public.properties p where p.id = b.property_id;
    starts := public.notification_when(b.starts_at);
    perform public.notify(
      b.customer_id, 'inspection_video', 'Your video call link',
      left(format('Join your virtual inspection of %s, %s, with this link: %s',
        coalesce(title, 'the property'), starts, link), 500),
      '/dashboard/inspections/' || b.id, 'inspection', b.id);
  end if;
end;
$$;

revoke all on function public.set_inspection_video_link(uuid, text) from public, anon;
grant execute on function public.set_inspection_video_link(uuid, text) to authenticated;

-- ===================== supabase/migrations/20261231000036_ride_prices.sql =====================
-- Migration 36: rides have their own price again (owner, 21 Dec 2026).
--
-- Each ride option (Regular = motorcycle, Comfort = car) carries a price set by
-- the OCHWORLD team (platform admins, /dashboard/transport). The customer pays
-- the inspection fee plus the chosen ride's price; own transport adds nothing.
-- The rides are OCHWORLD's own, not a ride-hailing company's.
--
-- Migration 31 forced every ride price to 0; this lifts that rule and gives the
-- two rides starting prices the owner chose (Regular 4,200, Comfort 5,800),
-- only where they are still 0, so a price the team has set is never overwritten.
-- Bookings keep the price they were made with (inspection_bookings.transport_price,
-- transport_requests.price_naira); total_price already adds the two, and the
-- payment, refund and "ride unavailable" paths from migration 22 already handle
-- a ride with a price. Safe to run twice.

alter table public.transport_categories drop constraint if exists transport_categories_included;

update public.transport_categories set price_naira = 4200 where name = 'Regular' and price_naira = 0;
update public.transport_categories set price_naira = 5800 where name = 'Comfort' and price_naira = 0;

-- Same as migration 31, except the chosen ride's price is charged and recorded.
create or replace function public.hold_inspection(
  p_property uuid, p_type uuid, p_starts_at timestamptz, p_needs_transport boolean,
  p_pickup text, p_contact_name text, p_contact_phone text, p_idempotency_key uuid,
  p_transport_category uuid default null, p_passengers int default null)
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

  problem := public.inspection_slot_problem(p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes));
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
    inspection_price, transport_price, payment_status, idempotency_key)
  values (
    p_property, uid, t.id, p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes), 'held', expires,
    transport, case when transport then left(trim(p_pickup), 300) end, trim(p_contact_name), trim(p_contact_phone), email,
    t.price, case when transport then cat.price_naira else 0 end,
    (case when t.price + (case when transport then cat.price_naira else 0 end) = 0 then 'not_required' else 'unpaid' end)::public.inspection_payment_status,
    p_idempotency_key)
  returning id into b;

  if transport then
    insert into public.transport_requests (booking_id, category_id, category_name, passengers, pickup_details, price_naira)
    values (b, cat.id, cat.name, riders, left(trim(p_pickup), 300), cat.price_naira);
  end if;

  if not public.inspection_reserve(b, p_starts_at, null, null, expires) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';
  end if;
  return b;
end $$;

-- ===================== supabase/migrations/20270101000037_landlord_safeguards.sql =====================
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

-- ===================== supabase/migrations/20270102000038_listing_photos_likes.sql =====================
-- At least 5 photos to publish, and likes for landlords (owner, 25 Dec 2026).
--
-- 1. A signed-in person can publish a listing only when it has 5 photos or
--    more, and can't take a live listing below 5. Listings already live stay
--    live. Seeds and server jobs (no signed-in user) are not limited.
-- 2. listing_likes(org): how many people saved each listing. A number only,
--    never who, and only for listings the person works on.
-- Safe to run twice.

create or replace function public.listing_min_photos()
returns int language sql immutable set search_path = '' as $$ select 5 $$;
revoke all on function public.listing_min_photos() from public, anon, authenticated;

create or replace function public.properties_require_photos()
returns trigger language plpgsql volatile security definer set search_path = '' as $$
begin
  if new.status <> 'published' or (tg_op = 'UPDATE' and old.status = 'published') or (select auth.uid()) is null then
    return new;
  end if;
  if (select count(*) from public.property_images i where i.property_id = new.id) < public.listing_min_photos() then
    raise exception 'min_photos: %', public.listing_min_photos() using errcode = 'OCH04';
  end if;
  return new;
end $$;
revoke all on function public.properties_require_photos() from public, anon, authenticated;

drop trigger if exists properties_require_photos on public.properties;
create trigger properties_require_photos before insert or update of status on public.properties
  for each row execute function public.properties_require_photos();

create or replace function public.property_images_keep_minimum()
returns trigger language plpgsql volatile security definer set search_path = '' as $$
declare st public.listing_status;
begin
  if (select auth.uid()) is null then return null; end if;
  -- The lock makes two removals (or a removal and a publish) at once take turns.
  -- When the whole listing is being deleted its row is already gone: nothing to check.
  select p.status into st from public.properties p where p.id = old.property_id for update;
  if st = 'published'
     and (select count(*) from public.property_images i where i.property_id = old.property_id) < public.listing_min_photos() then
    raise exception 'live_min_photos: %', public.listing_min_photos() using errcode = 'OCH04';
  end if;
  return null;
end $$;
revoke all on function public.property_images_keep_minimum() from public, anon, authenticated;

drop trigger if exists property_images_keep_minimum on public.property_images;
create trigger property_images_keep_minimum after delete on public.property_images
  for each row execute function public.property_images_keep_minimum();

create or replace function public.listing_likes(p_org uuid)
returns table (property_id uuid, likes bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_member(p_org) and not public.is_platform_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select p.id, count(s.property_id)
    from public.properties p
    left join public.saved_properties s on s.property_id = p.id
    where p.organization_id = p_org and public.can_work_on_listing(p.organization_id, p.id)
    group by p.id;
end $$;
revoke all on function public.listing_likes(uuid) from public, anon;
grant execute on function public.listing_likes(uuid) to authenticated;

-- ===================== supabase/migrations/20270103000039_district_travel_times.sql =====================
-- Migration 39: travel times between Abuja areas (GENERATED by
-- scripts/travel-times.mjs; don't edit by hand, run the script again).
-- Car minutes on OpenStreetMap roads with a safety margin for traffic
-- (× 1.5 + 5 min, rounded up to 5, at least 15). No rush-hour data: peak_minutes is null.
-- Bookings use these as the gap between an assistant's inspections in
-- different areas, instead of the standard gap in inspection_settings.
-- Rows the team typed in by hand (source = 'manual') are left as they are.
-- Contains information from OpenStreetMap, © OpenStreetMap contributors, ODbL.
-- Safe to run twice.

-- Centres for areas that had none.
update public.districts d
set lat = v.lat, lng = v.lng
from (values
  ('airport-road', 9.011, 7.42),
  ('apo', 8.995, 7.495),
  ('asokoro', 9.043, 7.524),
  ('central-business-district', 9.056, 7.49),
  ('dawaki', 9.135, 7.43),
  ('durumi', 9.025, 7.45),
  ('dutse', 9.14, 7.37),
  ('galadimawa', 8.99, 7.43),
  ('garki', 9.033, 7.488),
  ('gudu', 9.01, 7.475),
  ('guzape', 9.017, 7.505),
  ('gwagwalada', 8.936, 7.086),
  ('gwarinpa', 9.11, 7.4),
  ('idu', 9.046, 7.342),
  ('jabi', 9.067, 7.427),
  ('jahi', 9.095, 7.44),
  ('kado', 9.085, 7.435),
  ('karsana', 9.165, 7.38),
  ('karu', 9.011, 7.575),
  ('katampe', 9.12, 7.46),
  ('kubwa', 9.155, 7.322),
  ('kuje', 8.88, 7.227),
  ('life-camp', 9.08, 7.4),
  ('lokogoma', 8.978, 7.46),
  ('lugbe', 8.975, 7.38),
  ('mabushi', 9.08, 7.45),
  ('maitama', 9.089, 7.493),
  ('mpape', 9.144, 7.504),
  ('nyanya', 9.021, 7.57),
  ('utako', 9.07, 7.44),
  ('wuse', 9.065, 7.475),
  ('wuse-ii', 9.079, 7.47),
  ('wuye', 9.055, 7.44)
) as v (slug, lat, lng)
where d.slug = v.slug and d.lat is null;

insert into public.inspection_travel_times (from_district_id, to_district_id, minutes, peak_minutes, source, updated_at)
select f.id, t.id, v.minutes, null, 'maps', now()
from (values
  ('airport-road', 'apo', 30),
  ('airport-road', 'asokoro', 30),
  ('airport-road', 'central-business-district', 20),
  ('airport-road', 'dawaki', 35),
  ('airport-road', 'durumi', 15),
  ('airport-road', 'dutse', 40),
  ('airport-road', 'galadimawa', 25),
  ('airport-road', 'garki', 25),
  ('airport-road', 'gudu', 25),
  ('airport-road', 'guzape', 30),
  ('airport-road', 'gwagwalada', 70),
  ('airport-road', 'gwarinpa', 35),
  ('airport-road', 'idu', 45),
  ('airport-road', 'jabi', 25),
  ('airport-road', 'jahi', 30),
  ('airport-road', 'kado', 25),
  ('airport-road', 'karsana', 45),
  ('airport-road', 'karu', 35),
  ('airport-road', 'katampe', 30),
  ('airport-road', 'kubwa', 45),
  ('airport-road', 'kuje', 60),
  ('airport-road', 'life-camp', 30),
  ('airport-road', 'lokogoma', 25),
  ('airport-road', 'lugbe', 30),
  ('airport-road', 'mabushi', 25),
  ('airport-road', 'maitama', 30),
  ('airport-road', 'mpape', 45),
  ('airport-road', 'nyanya', 35),
  ('airport-road', 'utako', 25),
  ('airport-road', 'wuse', 25),
  ('airport-road', 'wuse-ii', 25),
  ('airport-road', 'wuye', 20),
  ('apo', 'airport-road', 30),
  ('apo', 'asokoro', 20),
  ('apo', 'central-business-district', 20),
  ('apo', 'dawaki', 40),
  ('apo', 'durumi', 25),
  ('apo', 'dutse', 45),
  ('apo', 'galadimawa', 30),
  ('apo', 'garki', 20),
  ('apo', 'gudu', 20),
  ('apo', 'guzape', 20),
  ('apo', 'gwagwalada', 75),
  ('apo', 'gwarinpa', 40),
  ('apo', 'idu', 50),
  ('apo', 'jabi', 30),
  ('apo', 'jahi', 35),
  ('apo', 'kado', 30),
  ('apo', 'karsana', 50),
  ('apo', 'karu', 30),
  ('apo', 'katampe', 35),
  ('apo', 'kubwa', 50),
  ('apo', 'kuje', 65),
  ('apo', 'life-camp', 35),
  ('apo', 'lokogoma', 20),
  ('apo', 'lugbe', 35),
  ('apo', 'mabushi', 25),
  ('apo', 'maitama', 30),
  ('apo', 'mpape', 40),
  ('apo', 'nyanya', 25),
  ('apo', 'utako', 25),
  ('apo', 'wuse', 25),
  ('apo', 'wuse-ii', 25),
  ('apo', 'wuye', 25),
  ('asokoro', 'airport-road', 30),
  ('asokoro', 'apo', 20),
  ('asokoro', 'central-business-district', 15),
  ('asokoro', 'dawaki', 30),
  ('asokoro', 'durumi', 25),
  ('asokoro', 'dutse', 35),
  ('asokoro', 'galadimawa', 35),
  ('asokoro', 'garki', 20),
  ('asokoro', 'gudu', 20),
  ('asokoro', 'guzape', 20),
  ('asokoro', 'gwagwalada', 75),
  ('asokoro', 'gwarinpa', 35),
  ('asokoro', 'idu', 55),
  ('asokoro', 'jabi', 30),
  ('asokoro', 'jahi', 30),
  ('asokoro', 'kado', 25),
  ('asokoro', 'karsana', 40),
  ('asokoro', 'karu', 20),
  ('asokoro', 'katampe', 25),
  ('asokoro', 'kubwa', 40),
  ('asokoro', 'kuje', 65),
  ('asokoro', 'life-camp', 30),
  ('asokoro', 'lokogoma', 25),
  ('asokoro', 'lugbe', 35),
  ('asokoro', 'mabushi', 25),
  ('asokoro', 'maitama', 20),
  ('asokoro', 'mpape', 35),
  ('asokoro', 'nyanya', 20),
  ('asokoro', 'utako', 25),
  ('asokoro', 'wuse', 20),
  ('asokoro', 'wuse-ii', 20),
  ('asokoro', 'wuye', 25),
  ('central-business-district', 'airport-road', 25),
  ('central-business-district', 'apo', 20),
  ('central-business-district', 'asokoro', 15),
  ('central-business-district', 'dawaki', 30),
  ('central-business-district', 'durumi', 20),
  ('central-business-district', 'dutse', 40),
  ('central-business-district', 'galadimawa', 30),
  ('central-business-district', 'garki', 15),
  ('central-business-district', 'gudu', 20),
  ('central-business-district', 'guzape', 20),
  ('central-business-district', 'gwagwalada', 70),
  ('central-business-district', 'gwarinpa', 30),
  ('central-business-district', 'idu', 45),
  ('central-business-district', 'jabi', 25),
  ('central-business-district', 'jahi', 25),
  ('central-business-district', 'kado', 20),
  ('central-business-district', 'karsana', 40),
  ('central-business-district', 'karu', 25),
  ('central-business-district', 'katampe', 25),
  ('central-business-district', 'kubwa', 45),
  ('central-business-district', 'kuje', 60),
  ('central-business-district', 'life-camp', 25),
  ('central-business-district', 'lokogoma', 25),
  ('central-business-district', 'lugbe', 30),
  ('central-business-district', 'mabushi', 20),
  ('central-business-district', 'maitama', 20),
  ('central-business-district', 'mpape', 35),
  ('central-business-district', 'nyanya', 20),
  ('central-business-district', 'utako', 20),
  ('central-business-district', 'wuse', 15),
  ('central-business-district', 'wuse-ii', 15),
  ('central-business-district', 'wuye', 20),
  ('dawaki', 'airport-road', 35),
  ('dawaki', 'apo', 45),
  ('dawaki', 'asokoro', 35),
  ('dawaki', 'central-business-district', 35),
  ('dawaki', 'durumi', 40),
  ('dawaki', 'dutse', 25),
  ('dawaki', 'galadimawa', 40),
  ('dawaki', 'garki', 40),
  ('dawaki', 'gudu', 40),
  ('dawaki', 'guzape', 40),
  ('dawaki', 'gwagwalada', 70),
  ('dawaki', 'gwarinpa', 30),
  ('dawaki', 'idu', 50),
  ('dawaki', 'jabi', 30),
  ('dawaki', 'jahi', 25),
  ('dawaki', 'kado', 25),
  ('dawaki', 'karsana', 30),
  ('dawaki', 'karu', 40),
  ('dawaki', 'katampe', 30),
  ('dawaki', 'kubwa', 30),
  ('dawaki', 'kuje', 75),
  ('dawaki', 'life-camp', 25),
  ('dawaki', 'lokogoma', 45),
  ('dawaki', 'lugbe', 45),
  ('dawaki', 'mabushi', 30),
  ('dawaki', 'maitama', 30),
  ('dawaki', 'mpape', 40),
  ('dawaki', 'nyanya', 40),
  ('dawaki', 'utako', 30),
  ('dawaki', 'wuse', 35),
  ('dawaki', 'wuse-ii', 30),
  ('dawaki', 'wuye', 35),
  ('durumi', 'airport-road', 20),
  ('durumi', 'apo', 20),
  ('durumi', 'asokoro', 25),
  ('durumi', 'central-business-district', 20),
  ('durumi', 'dawaki', 35),
  ('durumi', 'dutse', 40),
  ('durumi', 'galadimawa', 20),
  ('durumi', 'garki', 20),
  ('durumi', 'gudu', 20),
  ('durumi', 'guzape', 25),
  ('durumi', 'gwagwalada', 70),
  ('durumi', 'gwarinpa', 35),
  ('durumi', 'idu', 45),
  ('durumi', 'jabi', 25),
  ('durumi', 'jahi', 30),
  ('durumi', 'kado', 25),
  ('durumi', 'karsana', 45),
  ('durumi', 'karu', 35),
  ('durumi', 'katampe', 30),
  ('durumi', 'kubwa', 45),
  ('durumi', 'kuje', 55),
  ('durumi', 'life-camp', 30),
  ('durumi', 'lokogoma', 20),
  ('durumi', 'lugbe', 25),
  ('durumi', 'mabushi', 20),
  ('durumi', 'maitama', 30),
  ('durumi', 'mpape', 40),
  ('durumi', 'nyanya', 30),
  ('durumi', 'utako', 20),
  ('durumi', 'wuse', 25),
  ('durumi', 'wuse-ii', 20),
  ('durumi', 'wuye', 20),
  ('dutse', 'airport-road', 45),
  ('dutse', 'apo', 50),
  ('dutse', 'asokoro', 40),
  ('dutse', 'central-business-district', 40),
  ('dutse', 'dawaki', 30),
  ('dutse', 'durumi', 45),
  ('dutse', 'galadimawa', 50),
  ('dutse', 'garki', 45),
  ('dutse', 'gudu', 50),
  ('dutse', 'guzape', 50),
  ('dutse', 'gwagwalada', 60),
  ('dutse', 'gwarinpa', 25),
  ('dutse', 'idu', 55),
  ('dutse', 'jabi', 40),
  ('dutse', 'jahi', 35),
  ('dutse', 'kado', 35),
  ('dutse', 'karsana', 15),
  ('dutse', 'karu', 50),
  ('dutse', 'katampe', 35),
  ('dutse', 'kubwa', 25),
  ('dutse', 'kuje', 80),
  ('dutse', 'life-camp', 35),
  ('dutse', 'lokogoma', 50),
  ('dutse', 'lugbe', 50),
  ('dutse', 'mabushi', 35),
  ('dutse', 'maitama', 40),
  ('dutse', 'mpape', 45),
  ('dutse', 'nyanya', 45),
  ('dutse', 'utako', 40),
  ('dutse', 'wuse', 40),
  ('dutse', 'wuse-ii', 35),
  ('dutse', 'wuye', 40),
  ('galadimawa', 'airport-road', 20),
  ('galadimawa', 'apo', 30),
  ('galadimawa', 'asokoro', 35),
  ('galadimawa', 'central-business-district', 30),
  ('galadimawa', 'dawaki', 45),
  ('galadimawa', 'durumi', 20),
  ('galadimawa', 'dutse', 45),
  ('galadimawa', 'garki', 30),
  ('galadimawa', 'gudu', 25),
  ('galadimawa', 'guzape', 35),
  ('galadimawa', 'gwagwalada', 65),
  ('galadimawa', 'gwarinpa', 35),
  ('galadimawa', 'idu', 45),
  ('galadimawa', 'jabi', 30),
  ('galadimawa', 'jahi', 40),
  ('galadimawa', 'kado', 35),
  ('galadimawa', 'karsana', 50),
  ('galadimawa', 'karu', 40),
  ('galadimawa', 'katampe', 40),
  ('galadimawa', 'kubwa', 50),
  ('galadimawa', 'kuje', 55),
  ('galadimawa', 'life-camp', 30),
  ('galadimawa', 'lokogoma', 20),
  ('galadimawa', 'lugbe', 25),
  ('galadimawa', 'mabushi', 30),
  ('galadimawa', 'maitama', 35),
  ('galadimawa', 'mpape', 50),
  ('galadimawa', 'nyanya', 40),
  ('galadimawa', 'utako', 30),
  ('galadimawa', 'wuse', 30),
  ('galadimawa', 'wuse-ii', 30),
  ('galadimawa', 'wuye', 30),
  ('garki', 'airport-road', 25),
  ('garki', 'apo', 20),
  ('garki', 'asokoro', 20),
  ('garki', 'central-business-district', 15),
  ('garki', 'dawaki', 35),
  ('garki', 'durumi', 20),
  ('garki', 'dutse', 40),
  ('garki', 'galadimawa', 30),
  ('garki', 'gudu', 15),
  ('garki', 'guzape', 20),
  ('garki', 'gwagwalada', 70),
  ('garki', 'gwarinpa', 35),
  ('garki', 'idu', 50),
  ('garki', 'jabi', 25),
  ('garki', 'jahi', 30),
  ('garki', 'kado', 25),
  ('garki', 'karsana', 45),
  ('garki', 'karu', 25),
  ('garki', 'katampe', 30),
  ('garki', 'kubwa', 45),
  ('garki', 'kuje', 60),
  ('garki', 'life-camp', 30),
  ('garki', 'lokogoma', 20),
  ('garki', 'lugbe', 30),
  ('garki', 'mabushi', 20),
  ('garki', 'maitama', 25),
  ('garki', 'mpape', 40),
  ('garki', 'nyanya', 25),
  ('garki', 'utako', 25),
  ('garki', 'wuse', 15),
  ('garki', 'wuse-ii', 20),
  ('garki', 'wuye', 20),
  ('gudu', 'airport-road', 25),
  ('gudu', 'apo', 20),
  ('gudu', 'asokoro', 20),
  ('gudu', 'central-business-district', 20),
  ('gudu', 'dawaki', 40),
  ('gudu', 'durumi', 20),
  ('gudu', 'dutse', 45),
  ('gudu', 'galadimawa', 25),
  ('gudu', 'garki', 15),
  ('gudu', 'guzape', 20),
  ('gudu', 'gwagwalada', 75),
  ('gudu', 'gwarinpa', 35),
  ('gudu', 'idu', 50),
  ('gudu', 'jabi', 30),
  ('gudu', 'jahi', 35),
  ('gudu', 'kado', 30),
  ('gudu', 'karsana', 50),
  ('gudu', 'karu', 30),
  ('gudu', 'katampe', 35),
  ('gudu', 'kubwa', 50),
  ('gudu', 'kuje', 60),
  ('gudu', 'life-camp', 30),
  ('gudu', 'lokogoma', 15),
  ('gudu', 'lugbe', 30),
  ('gudu', 'mabushi', 25),
  ('gudu', 'maitama', 25),
  ('gudu', 'mpape', 40),
  ('gudu', 'nyanya', 30),
  ('gudu', 'utako', 25),
  ('gudu', 'wuse', 25),
  ('gudu', 'wuse-ii', 25),
  ('gudu', 'wuye', 25),
  ('guzape', 'airport-road', 30),
  ('guzape', 'apo', 20),
  ('guzape', 'asokoro', 20),
  ('guzape', 'central-business-district', 20),
  ('guzape', 'dawaki', 40),
  ('guzape', 'durumi', 25),
  ('guzape', 'dutse', 45),
  ('guzape', 'galadimawa', 35),
  ('guzape', 'garki', 20),
  ('guzape', 'gudu', 20),
  ('guzape', 'gwagwalada', 80),
  ('guzape', 'gwarinpa', 40),
  ('guzape', 'idu', 55),
  ('guzape', 'jabi', 35),
  ('guzape', 'jahi', 35),
  ('guzape', 'kado', 30),
  ('guzape', 'karsana', 50),
  ('guzape', 'karu', 30),
  ('guzape', 'katampe', 35),
  ('guzape', 'kubwa', 50),
  ('guzape', 'kuje', 65),
  ('guzape', 'life-camp', 35),
  ('guzape', 'lokogoma', 30),
  ('guzape', 'lugbe', 40),
  ('guzape', 'mabushi', 30),
  ('guzape', 'maitama', 30),
  ('guzape', 'mpape', 40),
  ('guzape', 'nyanya', 25),
  ('guzape', 'utako', 30),
  ('guzape', 'wuse', 25),
  ('guzape', 'wuse-ii', 25),
  ('guzape', 'wuye', 30),
  ('gwagwalada', 'airport-road', 60),
  ('gwagwalada', 'apo', 80),
  ('gwagwalada', 'asokoro', 80),
  ('gwagwalada', 'central-business-district', 70),
  ('gwagwalada', 'dawaki', 70),
  ('gwagwalada', 'durumi', 70),
  ('gwagwalada', 'dutse', 60),
  ('gwagwalada', 'galadimawa', 70),
  ('gwagwalada', 'garki', 75),
  ('gwagwalada', 'gudu', 75),
  ('gwagwalada', 'guzape', 80),
  ('gwagwalada', 'gwarinpa', 70),
  ('gwagwalada', 'idu', 80),
  ('gwagwalada', 'jabi', 75),
  ('gwagwalada', 'jahi', 75),
  ('gwagwalada', 'kado', 75),
  ('gwagwalada', 'karsana', 70),
  ('gwagwalada', 'karu', 85),
  ('gwagwalada', 'katampe', 80),
  ('gwagwalada', 'kubwa', 55),
  ('gwagwalada', 'kuje', 55),
  ('gwagwalada', 'life-camp', 75),
  ('gwagwalada', 'lokogoma', 70),
  ('gwagwalada', 'lugbe', 55),
  ('gwagwalada', 'mabushi', 75),
  ('gwagwalada', 'maitama', 80),
  ('gwagwalada', 'mpape', 85),
  ('gwagwalada', 'nyanya', 85),
  ('gwagwalada', 'utako', 75),
  ('gwagwalada', 'wuse', 75),
  ('gwagwalada', 'wuse-ii', 75),
  ('gwagwalada', 'wuye', 70),
  ('gwarinpa', 'airport-road', 30),
  ('gwarinpa', 'apo', 40),
  ('gwarinpa', 'asokoro', 35),
  ('gwarinpa', 'central-business-district', 30),
  ('gwarinpa', 'dawaki', 25),
  ('gwarinpa', 'durumi', 35),
  ('gwarinpa', 'dutse', 30),
  ('gwarinpa', 'galadimawa', 35),
  ('gwarinpa', 'garki', 35),
  ('gwarinpa', 'gudu', 35),
  ('gwarinpa', 'guzape', 40),
  ('gwarinpa', 'gwagwalada', 70),
  ('gwarinpa', 'idu', 45),
  ('gwarinpa', 'jabi', 25),
  ('gwarinpa', 'jahi', 25),
  ('gwarinpa', 'kado', 20),
  ('gwarinpa', 'karsana', 35),
  ('gwarinpa', 'karu', 40),
  ('gwarinpa', 'katampe', 25),
  ('gwarinpa', 'kubwa', 35),
  ('gwarinpa', 'kuje', 65),
  ('gwarinpa', 'life-camp', 20),
  ('gwarinpa', 'lokogoma', 40),
  ('gwarinpa', 'lugbe', 35),
  ('gwarinpa', 'mabushi', 25),
  ('gwarinpa', 'maitama', 30),
  ('gwarinpa', 'mpape', 40),
  ('gwarinpa', 'nyanya', 40),
  ('gwarinpa', 'utako', 25),
  ('gwarinpa', 'wuse', 25),
  ('gwarinpa', 'wuse-ii', 25),
  ('gwarinpa', 'wuye', 30),
  ('idu', 'airport-road', 35),
  ('idu', 'apo', 55),
  ('idu', 'asokoro', 55),
  ('idu', 'central-business-district', 45),
  ('idu', 'dawaki', 50),
  ('idu', 'durumi', 45),
  ('idu', 'dutse', 55),
  ('idu', 'galadimawa', 40),
  ('idu', 'garki', 50),
  ('idu', 'gudu', 50),
  ('idu', 'guzape', 55),
  ('idu', 'gwagwalada', 75),
  ('idu', 'gwarinpa', 45),
  ('idu', 'jabi', 40),
  ('idu', 'jahi', 45),
  ('idu', 'kado', 40),
  ('idu', 'karsana', 55),
  ('idu', 'karu', 60),
  ('idu', 'katampe', 50),
  ('idu', 'kubwa', 55),
  ('idu', 'kuje', 65),
  ('idu', 'life-camp', 35),
  ('idu', 'lokogoma', 45),
  ('idu', 'lugbe', 45),
  ('idu', 'mabushi', 45),
  ('idu', 'maitama', 50),
  ('idu', 'mpape', 65),
  ('idu', 'nyanya', 60),
  ('idu', 'utako', 40),
  ('idu', 'wuse', 45),
  ('idu', 'wuse-ii', 45),
  ('idu', 'wuye', 40),
  ('jabi', 'airport-road', 25),
  ('jabi', 'apo', 30),
  ('jabi', 'asokoro', 25),
  ('jabi', 'central-business-district', 20),
  ('jabi', 'dawaki', 30),
  ('jabi', 'durumi', 25),
  ('jabi', 'dutse', 35),
  ('jabi', 'galadimawa', 30),
  ('jabi', 'garki', 25),
  ('jabi', 'gudu', 30),
  ('jabi', 'guzape', 30),
  ('jabi', 'gwagwalada', 75),
  ('jabi', 'gwarinpa', 25),
  ('jabi', 'idu', 40),
  ('jabi', 'jahi', 20),
  ('jabi', 'kado', 15),
  ('jabi', 'karsana', 40),
  ('jabi', 'karu', 35),
  ('jabi', 'katampe', 25),
  ('jabi', 'kubwa', 40),
  ('jabi', 'kuje', 60),
  ('jabi', 'life-camp', 20),
  ('jabi', 'lokogoma', 30),
  ('jabi', 'lugbe', 30),
  ('jabi', 'mabushi', 20),
  ('jabi', 'maitama', 25),
  ('jabi', 'mpape', 40),
  ('jabi', 'nyanya', 35),
  ('jabi', 'utako', 15),
  ('jabi', 'wuse', 20),
  ('jabi', 'wuse-ii', 20),
  ('jabi', 'wuye', 15),
  ('jahi', 'airport-road', 30),
  ('jahi', 'apo', 35),
  ('jahi', 'asokoro', 30),
  ('jahi', 'central-business-district', 25),
  ('jahi', 'dawaki', 30),
  ('jahi', 'durumi', 25),
  ('jahi', 'dutse', 35),
  ('jahi', 'galadimawa', 35),
  ('jahi', 'garki', 25),
  ('jahi', 'gudu', 30),
  ('jahi', 'guzape', 35),
  ('jahi', 'gwagwalada', 75),
  ('jahi', 'gwarinpa', 20),
  ('jahi', 'idu', 45),
  ('jahi', 'jabi', 20),
  ('jahi', 'kado', 15),
  ('jahi', 'karsana', 35),
  ('jahi', 'karu', 35),
  ('jahi', 'katampe', 20),
  ('jahi', 'kubwa', 40),
  ('jahi', 'kuje', 65),
  ('jahi', 'life-camp', 20),
  ('jahi', 'lokogoma', 35),
  ('jahi', 'lugbe', 35),
  ('jahi', 'mabushi', 15),
  ('jahi', 'maitama', 25),
  ('jahi', 'mpape', 40),
  ('jahi', 'nyanya', 35),
  ('jahi', 'utako', 20),
  ('jahi', 'wuse', 20),
  ('jahi', 'wuse-ii', 15),
  ('jahi', 'wuye', 25),
  ('kado', 'airport-road', 25),
  ('kado', 'apo', 35),
  ('kado', 'asokoro', 30),
  ('kado', 'central-business-district', 20),
  ('kado', 'dawaki', 25),
  ('kado', 'durumi', 25),
  ('kado', 'dutse', 30),
  ('kado', 'galadimawa', 30),
  ('kado', 'garki', 25),
  ('kado', 'gudu', 30),
  ('kado', 'guzape', 35),
  ('kado', 'gwagwalada', 75),
  ('kado', 'gwarinpa', 20),
  ('kado', 'idu', 45),
  ('kado', 'jabi', 20),
  ('kado', 'jahi', 15),
  ('kado', 'karsana', 35),
  ('kado', 'karu', 35),
  ('kado', 'katampe', 20),
  ('kado', 'kubwa', 35),
  ('kado', 'kuje', 65),
  ('kado', 'life-camp', 20),
  ('kado', 'lokogoma', 35),
  ('kado', 'lugbe', 35),
  ('kado', 'mabushi', 15),
  ('kado', 'maitama', 25),
  ('kado', 'mpape', 40),
  ('kado', 'nyanya', 35),
  ('kado', 'utako', 20),
  ('kado', 'wuse', 20),
  ('kado', 'wuse-ii', 15),
  ('kado', 'wuye', 20),
  ('karsana', 'airport-road', 50),
  ('karsana', 'apo', 55),
  ('karsana', 'asokoro', 45),
  ('karsana', 'central-business-district', 45),
  ('karsana', 'dawaki', 35),
  ('karsana', 'durumi', 50),
  ('karsana', 'dutse', 20),
  ('karsana', 'galadimawa', 55),
  ('karsana', 'garki', 50),
  ('karsana', 'gudu', 50),
  ('karsana', 'guzape', 55),
  ('karsana', 'gwagwalada', 65),
  ('karsana', 'gwarinpa', 30),
  ('karsana', 'idu', 60),
  ('karsana', 'jabi', 45),
  ('karsana', 'jahi', 35),
  ('karsana', 'kado', 40),
  ('karsana', 'karu', 55),
  ('karsana', 'katampe', 40),
  ('karsana', 'kubwa', 30),
  ('karsana', 'kuje', 85),
  ('karsana', 'life-camp', 40),
  ('karsana', 'lokogoma', 55),
  ('karsana', 'lugbe', 55),
  ('karsana', 'mabushi', 40),
  ('karsana', 'maitama', 40),
  ('karsana', 'mpape', 50),
  ('karsana', 'nyanya', 50),
  ('karsana', 'utako', 45),
  ('karsana', 'wuse', 45),
  ('karsana', 'wuse-ii', 40),
  ('karsana', 'wuye', 45),
  ('karu', 'airport-road', 35),
  ('karu', 'apo', 30),
  ('karu', 'asokoro', 20),
  ('karu', 'central-business-district', 25),
  ('karu', 'dawaki', 40),
  ('karu', 'durumi', 35),
  ('karu', 'dutse', 45),
  ('karu', 'galadimawa', 45),
  ('karu', 'garki', 25),
  ('karu', 'gudu', 30),
  ('karu', 'guzape', 30),
  ('karu', 'gwagwalada', 85),
  ('karu', 'gwarinpa', 40),
  ('karu', 'idu', 60),
  ('karu', 'jabi', 35),
  ('karu', 'jahi', 40),
  ('karu', 'kado', 35),
  ('karu', 'karsana', 50),
  ('karu', 'katampe', 35),
  ('karu', 'kubwa', 50),
  ('karu', 'kuje', 70),
  ('karu', 'life-camp', 40),
  ('karu', 'lokogoma', 35),
  ('karu', 'lugbe', 45),
  ('karu', 'mabushi', 30),
  ('karu', 'maitama', 30),
  ('karu', 'mpape', 40),
  ('karu', 'nyanya', 15),
  ('karu', 'utako', 35),
  ('karu', 'wuse', 30),
  ('karu', 'wuse-ii', 30),
  ('karu', 'wuye', 35),
  ('katampe', 'airport-road', 30),
  ('katampe', 'apo', 35),
  ('katampe', 'asokoro', 25),
  ('katampe', 'central-business-district', 25),
  ('katampe', 'dawaki', 20),
  ('katampe', 'durumi', 30),
  ('katampe', 'dutse', 25),
  ('katampe', 'galadimawa', 40),
  ('katampe', 'garki', 30),
  ('katampe', 'gudu', 35),
  ('katampe', 'guzape', 35),
  ('katampe', 'gwagwalada', 65),
  ('katampe', 'gwarinpa', 25),
  ('katampe', 'idu', 50),
  ('katampe', 'jabi', 25),
  ('katampe', 'jahi', 20),
  ('katampe', 'kado', 20),
  ('katampe', 'karsana', 30),
  ('katampe', 'karu', 35),
  ('katampe', 'kubwa', 30),
  ('katampe', 'kuje', 70),
  ('katampe', 'life-camp', 25),
  ('katampe', 'lokogoma', 40),
  ('katampe', 'lugbe', 40),
  ('katampe', 'mabushi', 20),
  ('katampe', 'maitama', 25),
  ('katampe', 'mpape', 30),
  ('katampe', 'nyanya', 30),
  ('katampe', 'utako', 25),
  ('katampe', 'wuse', 25),
  ('katampe', 'wuse-ii', 20),
  ('katampe', 'wuye', 25),
  ('kubwa', 'airport-road', 50),
  ('kubwa', 'apo', 55),
  ('kubwa', 'asokoro', 45),
  ('kubwa', 'central-business-district', 45),
  ('kubwa', 'dawaki', 35),
  ('kubwa', 'durumi', 50),
  ('kubwa', 'dutse', 25),
  ('kubwa', 'galadimawa', 55),
  ('kubwa', 'garki', 50),
  ('kubwa', 'gudu', 50),
  ('kubwa', 'guzape', 50),
  ('kubwa', 'gwagwalada', 55),
  ('kubwa', 'gwarinpa', 30),
  ('kubwa', 'idu', 55),
  ('kubwa', 'jabi', 40),
  ('kubwa', 'jahi', 35),
  ('kubwa', 'kado', 40),
  ('kubwa', 'karsana', 30),
  ('kubwa', 'karu', 50),
  ('kubwa', 'katampe', 35),
  ('kubwa', 'kuje', 75),
  ('kubwa', 'life-camp', 40),
  ('kubwa', 'lokogoma', 55),
  ('kubwa', 'lugbe', 55),
  ('kubwa', 'mabushi', 40),
  ('kubwa', 'maitama', 40),
  ('kubwa', 'mpape', 50),
  ('kubwa', 'nyanya', 50),
  ('kubwa', 'utako', 40),
  ('kubwa', 'wuse', 45),
  ('kubwa', 'wuse-ii', 40),
  ('kubwa', 'wuye', 45),
  ('kuje', 'airport-road', 50),
  ('kuje', 'apo', 65),
  ('kuje', 'asokoro', 65),
  ('kuje', 'central-business-district', 55),
  ('kuje', 'dawaki', 75),
  ('kuje', 'durumi', 50),
  ('kuje', 'dutse', 80),
  ('kuje', 'galadimawa', 55),
  ('kuje', 'garki', 60),
  ('kuje', 'gudu', 60),
  ('kuje', 'guzape', 65),
  ('kuje', 'gwagwalada', 45),
  ('kuje', 'gwarinpa', 65),
  ('kuje', 'idu', 70),
  ('kuje', 'jabi', 60),
  ('kuje', 'jahi', 70),
  ('kuje', 'kado', 65),
  ('kuje', 'karsana', 80),
  ('kuje', 'karu', 70),
  ('kuje', 'katampe', 70),
  ('kuje', 'kubwa', 75),
  ('kuje', 'life-camp', 60),
  ('kuje', 'lokogoma', 55),
  ('kuje', 'lugbe', 40),
  ('kuje', 'mabushi', 60),
  ('kuje', 'maitama', 65),
  ('kuje', 'mpape', 80),
  ('kuje', 'nyanya', 70),
  ('kuje', 'utako', 60),
  ('kuje', 'wuse', 60),
  ('kuje', 'wuse-ii', 60),
  ('kuje', 'wuye', 60),
  ('life-camp', 'airport-road', 25),
  ('life-camp', 'apo', 35),
  ('life-camp', 'asokoro', 30),
  ('life-camp', 'central-business-district', 25),
  ('life-camp', 'dawaki', 30),
  ('life-camp', 'durumi', 25),
  ('life-camp', 'dutse', 30),
  ('life-camp', 'galadimawa', 30),
  ('life-camp', 'garki', 25),
  ('life-camp', 'gudu', 30),
  ('life-camp', 'guzape', 35),
  ('life-camp', 'gwagwalada', 75),
  ('life-camp', 'gwarinpa', 20),
  ('life-camp', 'idu', 35),
  ('life-camp', 'jabi', 20),
  ('life-camp', 'jahi', 25),
  ('life-camp', 'kado', 20),
  ('life-camp', 'karsana', 35),
  ('life-camp', 'karu', 40),
  ('life-camp', 'katampe', 25),
  ('life-camp', 'kubwa', 40),
  ('life-camp', 'kuje', 60),
  ('life-camp', 'lokogoma', 30),
  ('life-camp', 'lugbe', 30),
  ('life-camp', 'mabushi', 20),
  ('life-camp', 'maitama', 25),
  ('life-camp', 'mpape', 40),
  ('life-camp', 'nyanya', 35),
  ('life-camp', 'utako', 20),
  ('life-camp', 'wuse', 20),
  ('life-camp', 'wuse-ii', 20),
  ('life-camp', 'wuye', 20),
  ('lokogoma', 'airport-road', 20),
  ('lokogoma', 'apo', 20),
  ('lokogoma', 'asokoro', 25),
  ('lokogoma', 'central-business-district', 25),
  ('lokogoma', 'dawaki', 45),
  ('lokogoma', 'durumi', 20),
  ('lokogoma', 'dutse', 50),
  ('lokogoma', 'galadimawa', 20),
  ('lokogoma', 'garki', 20),
  ('lokogoma', 'gudu', 15),
  ('lokogoma', 'guzape', 25),
  ('lokogoma', 'gwagwalada', 70),
  ('lokogoma', 'gwarinpa', 40),
  ('lokogoma', 'idu', 45),
  ('lokogoma', 'jabi', 30),
  ('lokogoma', 'jahi', 40),
  ('lokogoma', 'kado', 35),
  ('lokogoma', 'karsana', 55),
  ('lokogoma', 'karu', 35),
  ('lokogoma', 'katampe', 40),
  ('lokogoma', 'kubwa', 55),
  ('lokogoma', 'kuje', 55),
  ('lokogoma', 'life-camp', 35),
  ('lokogoma', 'lugbe', 30),
  ('lokogoma', 'mabushi', 30),
  ('lokogoma', 'maitama', 35),
  ('lokogoma', 'mpape', 50),
  ('lokogoma', 'nyanya', 35),
  ('lokogoma', 'utako', 30),
  ('lokogoma', 'wuse', 30),
  ('lokogoma', 'wuse-ii', 30),
  ('lokogoma', 'wuye', 30),
  ('lugbe', 'airport-road', 20),
  ('lugbe', 'apo', 35),
  ('lugbe', 'asokoro', 35),
  ('lugbe', 'central-business-district', 30),
  ('lugbe', 'dawaki', 45),
  ('lugbe', 'durumi', 25),
  ('lugbe', 'dutse', 50),
  ('lugbe', 'galadimawa', 25),
  ('lugbe', 'garki', 30),
  ('lugbe', 'gudu', 30),
  ('lugbe', 'guzape', 35),
  ('lugbe', 'gwagwalada', 55),
  ('lugbe', 'gwarinpa', 40),
  ('lugbe', 'idu', 45),
  ('lugbe', 'jabi', 30),
  ('lugbe', 'jahi', 40),
  ('lugbe', 'kado', 35),
  ('lugbe', 'karsana', 55),
  ('lugbe', 'karu', 45),
  ('lugbe', 'katampe', 35),
  ('lugbe', 'kubwa', 55),
  ('lugbe', 'kuje', 45),
  ('lugbe', 'life-camp', 30),
  ('lugbe', 'lokogoma', 25),
  ('lugbe', 'mabushi', 30),
  ('lugbe', 'maitama', 35),
  ('lugbe', 'mpape', 50),
  ('lugbe', 'nyanya', 40),
  ('lugbe', 'utako', 30),
  ('lugbe', 'wuse', 30),
  ('lugbe', 'wuse-ii', 30),
  ('lugbe', 'wuye', 30),
  ('mabushi', 'airport-road', 25),
  ('mabushi', 'apo', 30),
  ('mabushi', 'asokoro', 25),
  ('mabushi', 'central-business-district', 20),
  ('mabushi', 'dawaki', 30),
  ('mabushi', 'durumi', 20),
  ('mabushi', 'dutse', 35),
  ('mabushi', 'galadimawa', 30),
  ('mabushi', 'garki', 25),
  ('mabushi', 'gudu', 25),
  ('mabushi', 'guzape', 30),
  ('mabushi', 'gwagwalada', 75),
  ('mabushi', 'gwarinpa', 25),
  ('mabushi', 'idu', 40),
  ('mabushi', 'jabi', 15),
  ('mabushi', 'jahi', 20),
  ('mabushi', 'kado', 15),
  ('mabushi', 'karsana', 35),
  ('mabushi', 'karu', 30),
  ('mabushi', 'katampe', 20),
  ('mabushi', 'kubwa', 40),
  ('mabushi', 'kuje', 60),
  ('mabushi', 'life-camp', 20),
  ('mabushi', 'lokogoma', 30),
  ('mabushi', 'lugbe', 30),
  ('mabushi', 'maitama', 20),
  ('mabushi', 'mpape', 35),
  ('mabushi', 'nyanya', 30),
  ('mabushi', 'utako', 15),
  ('mabushi', 'wuse', 15),
  ('mabushi', 'wuse-ii', 15),
  ('mabushi', 'wuye', 20),
  ('maitama', 'airport-road', 30),
  ('maitama', 'apo', 30),
  ('maitama', 'asokoro', 20),
  ('maitama', 'central-business-district', 20),
  ('maitama', 'dawaki', 30),
  ('maitama', 'durumi', 30),
  ('maitama', 'dutse', 35),
  ('maitama', 'galadimawa', 35),
  ('maitama', 'garki', 25),
  ('maitama', 'gudu', 25),
  ('maitama', 'guzape', 30),
  ('maitama', 'gwagwalada', 75),
  ('maitama', 'gwarinpa', 30),
  ('maitama', 'idu', 50),
  ('maitama', 'jabi', 25),
  ('maitama', 'jahi', 25),
  ('maitama', 'kado', 25),
  ('maitama', 'karsana', 40),
  ('maitama', 'karu', 30),
  ('maitama', 'katampe', 25),
  ('maitama', 'kubwa', 40),
  ('maitama', 'kuje', 65),
  ('maitama', 'life-camp', 25),
  ('maitama', 'lokogoma', 35),
  ('maitama', 'lugbe', 40),
  ('maitama', 'mabushi', 20),
  ('maitama', 'mpape', 30),
  ('maitama', 'nyanya', 30),
  ('maitama', 'utako', 25),
  ('maitama', 'wuse', 20),
  ('maitama', 'wuse-ii', 15),
  ('maitama', 'wuye', 25),
  ('mpape', 'airport-road', 40),
  ('mpape', 'apo', 45),
  ('mpape', 'asokoro', 35),
  ('mpape', 'central-business-district', 35),
  ('mpape', 'dawaki', 35),
  ('mpape', 'durumi', 40),
  ('mpape', 'dutse', 40),
  ('mpape', 'galadimawa', 50),
  ('mpape', 'garki', 40),
  ('mpape', 'gudu', 45),
  ('mpape', 'guzape', 45),
  ('mpape', 'gwagwalada', 85),
  ('mpape', 'gwarinpa', 45),
  ('mpape', 'idu', 65),
  ('mpape', 'jabi', 40),
  ('mpape', 'jahi', 35),
  ('mpape', 'kado', 35),
  ('mpape', 'karsana', 45),
  ('mpape', 'karu', 45),
  ('mpape', 'katampe', 30),
  ('mpape', 'kubwa', 45),
  ('mpape', 'kuje', 80),
  ('mpape', 'life-camp', 40),
  ('mpape', 'lokogoma', 50),
  ('mpape', 'lugbe', 50),
  ('mpape', 'mabushi', 30),
  ('mpape', 'maitama', 35),
  ('mpape', 'nyanya', 45),
  ('mpape', 'utako', 35),
  ('mpape', 'wuse', 35),
  ('mpape', 'wuse-ii', 35),
  ('mpape', 'wuye', 35),
  ('nyanya', 'airport-road', 35),
  ('nyanya', 'apo', 30),
  ('nyanya', 'asokoro', 20),
  ('nyanya', 'central-business-district', 25),
  ('nyanya', 'dawaki', 40),
  ('nyanya', 'durumi', 35),
  ('nyanya', 'dutse', 45),
  ('nyanya', 'galadimawa', 40),
  ('nyanya', 'garki', 25),
  ('nyanya', 'gudu', 30),
  ('nyanya', 'guzape', 30),
  ('nyanya', 'gwagwalada', 85),
  ('nyanya', 'gwarinpa', 40),
  ('nyanya', 'idu', 60),
  ('nyanya', 'jabi', 35),
  ('nyanya', 'jahi', 35),
  ('nyanya', 'kado', 35),
  ('nyanya', 'karsana', 50),
  ('nyanya', 'karu', 15),
  ('nyanya', 'katampe', 35),
  ('nyanya', 'kubwa', 50),
  ('nyanya', 'kuje', 70),
  ('nyanya', 'life-camp', 35),
  ('nyanya', 'lokogoma', 35),
  ('nyanya', 'lugbe', 40),
  ('nyanya', 'mabushi', 30),
  ('nyanya', 'maitama', 30),
  ('nyanya', 'mpape', 40),
  ('nyanya', 'utako', 35),
  ('nyanya', 'wuse', 25),
  ('nyanya', 'wuse-ii', 30),
  ('nyanya', 'wuye', 35),
  ('utako', 'airport-road', 25),
  ('utako', 'apo', 30),
  ('utako', 'asokoro', 25),
  ('utako', 'central-business-district', 20),
  ('utako', 'dawaki', 30),
  ('utako', 'durumi', 20),
  ('utako', 'dutse', 35),
  ('utako', 'galadimawa', 30),
  ('utako', 'garki', 25),
  ('utako', 'gudu', 25),
  ('utako', 'guzape', 30),
  ('utako', 'gwagwalada', 70),
  ('utako', 'gwarinpa', 25),
  ('utako', 'idu', 40),
  ('utako', 'jabi', 15),
  ('utako', 'jahi', 20),
  ('utako', 'kado', 15),
  ('utako', 'karsana', 40),
  ('utako', 'karu', 35),
  ('utako', 'katampe', 25),
  ('utako', 'kubwa', 40),
  ('utako', 'kuje', 60),
  ('utako', 'life-camp', 20),
  ('utako', 'lokogoma', 30),
  ('utako', 'lugbe', 30),
  ('utako', 'mabushi', 15),
  ('utako', 'maitama', 25),
  ('utako', 'mpape', 35),
  ('utako', 'nyanya', 30),
  ('utako', 'wuse', 15),
  ('utako', 'wuse-ii', 15),
  ('utako', 'wuye', 15),
  ('wuse', 'airport-road', 25),
  ('wuse', 'apo', 25),
  ('wuse', 'asokoro', 20),
  ('wuse', 'central-business-district', 15),
  ('wuse', 'dawaki', 30),
  ('wuse', 'durumi', 20),
  ('wuse', 'dutse', 35),
  ('wuse', 'galadimawa', 30),
  ('wuse', 'garki', 15),
  ('wuse', 'gudu', 20),
  ('wuse', 'guzape', 25),
  ('wuse', 'gwagwalada', 70),
  ('wuse', 'gwarinpa', 25),
  ('wuse', 'idu', 45),
  ('wuse', 'jabi', 20),
  ('wuse', 'jahi', 25),
  ('wuse', 'kado', 20),
  ('wuse', 'karsana', 40),
  ('wuse', 'karu', 25),
  ('wuse', 'katampe', 25),
  ('wuse', 'kubwa', 40),
  ('wuse', 'kuje', 60),
  ('wuse', 'life-camp', 20),
  ('wuse', 'lokogoma', 25),
  ('wuse', 'lugbe', 30),
  ('wuse', 'mabushi', 15),
  ('wuse', 'maitama', 15),
  ('wuse', 'mpape', 35),
  ('wuse', 'nyanya', 25),
  ('wuse', 'utako', 20),
  ('wuse', 'wuse-ii', 15),
  ('wuse', 'wuye', 20),
  ('wuse-ii', 'airport-road', 25),
  ('wuse-ii', 'apo', 30),
  ('wuse-ii', 'asokoro', 20),
  ('wuse-ii', 'central-business-district', 15),
  ('wuse-ii', 'dawaki', 25),
  ('wuse-ii', 'durumi', 20),
  ('wuse-ii', 'dutse', 30),
  ('wuse-ii', 'galadimawa', 30),
  ('wuse-ii', 'garki', 20),
  ('wuse-ii', 'gudu', 25),
  ('wuse-ii', 'guzape', 25),
  ('wuse-ii', 'gwagwalada', 75),
  ('wuse-ii', 'gwarinpa', 25),
  ('wuse-ii', 'idu', 45),
  ('wuse-ii', 'jabi', 20),
  ('wuse-ii', 'jahi', 20),
  ('wuse-ii', 'kado', 15),
  ('wuse-ii', 'karsana', 35),
  ('wuse-ii', 'karu', 30),
  ('wuse-ii', 'katampe', 20),
  ('wuse-ii', 'kubwa', 35),
  ('wuse-ii', 'kuje', 60),
  ('wuse-ii', 'life-camp', 20),
  ('wuse-ii', 'lokogoma', 30),
  ('wuse-ii', 'lugbe', 30),
  ('wuse-ii', 'mabushi', 15),
  ('wuse-ii', 'maitama', 15),
  ('wuse-ii', 'mpape', 30),
  ('wuse-ii', 'nyanya', 25),
  ('wuse-ii', 'utako', 20),
  ('wuse-ii', 'wuse', 15),
  ('wuse-ii', 'wuye', 20),
  ('wuye', 'airport-road', 20),
  ('wuye', 'apo', 25),
  ('wuye', 'asokoro', 25),
  ('wuye', 'central-business-district', 20),
  ('wuye', 'dawaki', 35),
  ('wuye', 'durumi', 20),
  ('wuye', 'dutse', 40),
  ('wuye', 'galadimawa', 30),
  ('wuye', 'garki', 20),
  ('wuye', 'gudu', 25),
  ('wuye', 'guzape', 25),
  ('wuye', 'gwagwalada', 70),
  ('wuye', 'gwarinpa', 30),
  ('wuye', 'idu', 45),
  ('wuye', 'jabi', 15),
  ('wuye', 'jahi', 25),
  ('wuye', 'kado', 20),
  ('wuye', 'karsana', 40),
  ('wuye', 'karu', 35),
  ('wuye', 'katampe', 25),
  ('wuye', 'kubwa', 45),
  ('wuye', 'kuje', 55),
  ('wuye', 'life-camp', 25),
  ('wuye', 'lokogoma', 30),
  ('wuye', 'lugbe', 30),
  ('wuye', 'mabushi', 20),
  ('wuye', 'maitama', 25),
  ('wuye', 'mpape', 40),
  ('wuye', 'nyanya', 30),
  ('wuye', 'utako', 15),
  ('wuye', 'wuse', 20),
  ('wuye', 'wuse-ii', 20)
) as v (from_slug, to_slug, minutes)
join public.districts f on f.slug = v.from_slug
join public.districts t on t.slug = v.to_slug
on conflict (from_district_id, to_district_id) do update
  set minutes = excluded.minutes,
      peak_minutes = excluded.peak_minutes,
      updated_at = excluded.updated_at
  where public.inspection_travel_times.source = 'maps';

-- ===================== supabase/migrations/20270104000040_inspection_trips.sql =====================
-- Migration 40: several homes in one trip, Start and End, agent ratings, Keke.
--
-- Owner, 27 Dec 2026:
--   * a customer can see up to 5 homes in the same district in one physical
--     inspection. The super admin (platform admin) decides whether it is on
--     and how extra homes are charged; it starts OFF. One trip, one assistant,
--     one ride. Each home is blocked only while the customer is there;
--   * the booking's assistant (or the team) presses Start and End; ending
--     completes the inspection;
--   * the customer then rates the assistant, 1 to 5 stars and a comment. Only
--     the platform team can read ratings;
--   * a third ride, Keke Napep (tricycle). It starts switched off with no
--     price: the super admin sets the price and turns it on.
--
-- The first home stays in inspection_bookings.property_id; only the others are
-- in inspection_extra_homes, so older bookings need no change.
-- Safe to run twice.

-- ───────────────────────────── Settings ─────────────────────────────

alter table public.inspection_settings
  add column if not exists extra_homes_pricing text not null default 'off',
  add column if not exists extra_home_price int not null default 0,
  add column if not exists max_homes int not null default 5;
do $$ begin
  alter table public.inspection_settings add constraint inspection_settings_extra_homes_check check (
    extra_homes_pricing in ('off', 'extra_fee', 'full_fee', 'one_fee')
    and extra_home_price between 0 and 100000000
    and max_homes between 2 and 5
    and (extra_homes_pricing <> 'extra_fee' or extra_home_price > 0));
exception when duplicate_object then null; end $$;

-- ───────────────────────────── Keke Napep ─────────────────────────────

alter table public.transport_categories drop constraint if exists transport_categories_vehicle_check;
alter table public.transport_categories add constraint transport_categories_vehicle_check
  check (vehicle in ('motorcycle', 'tricycle', 'car'));
insert into public.transport_categories (name, description, seats, price_naira, is_active, sort_order, vehicle)
select 'Keke Napep', 'Tricycle, up to 3 people', 3, 0, false, 2, 'tricycle'
where not exists (select 1 from public.transport_categories where vehicle = 'tricycle' or name = 'Keke Napep');
-- Listed between the motorcycle and the car.
update public.transport_categories set sort_order = 3 where name = 'Comfort' and sort_order = 2;

-- ───────────────────────────── Bookings ─────────────────────────────

alter table public.inspection_bookings
  -- Part of inspection_price: what the extra homes cost, frozen when booked.
  add column if not exists extra_homes_price int not null default 0 check (extra_homes_price >= 0),
  add column if not exists started_at timestamptz,
  add column if not exists ended_at timestamptz;

create table if not exists public.inspection_extra_homes (
  booking_id uuid not null references public.inspection_bookings (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  position int not null check (position between 2 and 5),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- Not (booking_id, property_id): Supabase's API would take this for a link
  -- table, making "a booking's property" ambiguous in every existing query.
  primary key (booking_id, position),
  unique (booking_id, property_id),
  check (ends_at > starts_at)
);
create index if not exists inspection_extra_homes_property_idx on public.inspection_extra_homes (property_id);

alter table public.inspection_extra_homes enable row level security;
-- Whoever may read the booking (its own policies decide) may read its homes.
drop policy if exists "Read homes of readable bookings" on public.inspection_extra_homes;
create policy "Read homes of readable bookings" on public.inspection_extra_homes
  for select using (exists (select 1 from public.inspection_bookings b where b.id = booking_id));
revoke all on public.inspection_extra_homes from anon, authenticated;
grant select on public.inspection_extra_homes to authenticated;
grant all on public.inspection_extra_homes to service_role;

-- ───────────────────────────── Trip times ─────────────────────────────

-- The end of a trip: the first home plus p_extra more, with the drive between them.
create or replace function public.inspection_trip_end(p_start timestamptz, p_minutes int, p_extra int)
returns timestamptz language sql stable security definer set search_path = public as $$
  select p_start + make_interval(mins => p_minutes * (p_extra + 1) + p_extra * s.same_district_travel_minutes)
  from public.inspection_settings s where s.id
$$;

-- Is every home free at its own part of the trip?
create or replace function public.inspection_trip_is_free(p_property uuid, p_extra uuid[], p_start timestamptz, p_minutes int)
returns boolean language sql stable security definer set search_path = public as $$
  select bool_and(public.inspection_property_is_free(h.id, h.at, h.at + make_interval(mins => p_minutes)))
  from (
    select x.id, p_start + make_interval(mins => (x.n - 1)::int * (p_minutes + s.same_district_travel_minutes)) as at
    from unnest(p_property || coalesce(p_extra, '{}')) with ordinality x(id, n), public.inspection_settings s
    where s.id
  ) h
$$;

-- The versions without extra homes stay (older pages call them) and use these.
create or replace function public.inspection_available_slots(p_property uuid, p_type uuid, p_day date, p_extra uuid[])
returns table (starts_at timestamptz, ends_at timestamptz, transport_available boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  s public.inspection_settings;
  t public.inspection_types;
  oh public.inspection_operating_hours;
  d smallint;
  cur timestamptz;
  fin timestamptz;
  e timestamptz;
  extra uuid[] := coalesce(p_extra, '{}');
  offered boolean := exists (select 1 from public.transport_categories where is_active);
begin
  select * into s from public.inspection_settings where id;
  select * into t from public.inspection_types where id = p_type and is_active;
  if not found then return; end if;
  select district_id into d from public.properties where id = p_property and status = 'published';
  if not found then return; end if;
  select * into oh from public.inspection_operating_hours where weekday = extract(dow from p_day)::smallint;
  if oh.opens_at is null or cardinality(extra) > 4 then return; end if;
  cur := (p_day + oh.opens_at) at time zone s.time_zone;
  fin := (p_day + oh.closes_at) at time zone s.time_zone;
  loop
    e := public.inspection_trip_end(cur, t.duration_minutes, cardinality(extra));
    exit when e > fin;
    if public.inspection_slot_problem(cur, e) is null
       and public.inspection_trip_is_free(p_property, extra, cur, t.duration_minutes)
       and public.inspection_pick_assistant(cur, e, t.prep_minutes, d) is not null then
      starts_at := cur;
      ends_at := e;
      transport_available := offered;
      return next;
    end if;
    cur := cur + make_interval(mins => s.slot_step_minutes);
  end loop;
end $$;

create or replace function public.inspection_available_slots(p_property uuid, p_type uuid, p_day date)
returns table (starts_at timestamptz, ends_at timestamptz, transport_available boolean)
language sql stable security definer set search_path = public as $$
  select * from public.inspection_available_slots(p_property, p_type, p_day, '{}'::uuid[])
$$;

create or replace function public.inspection_available_days(p_property uuid, p_type uuid, p_from date, p_days int, p_extra uuid[])
returns table (day date, slots int)
language sql stable security definer set search_path = public as $$
  select g::date, (select count(*)::int from public.inspection_available_slots(p_property, p_type, g::date, p_extra))
  from generate_series(p_from, p_from + least(greatest(p_days, 1), 62) - 1, interval '1 day') g
$$;

-- ───────────────────────────── Holding, reserving, moving ─────────────────────────────

-- As migration 33, for every home of the trip.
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
  extra uuid[];
  home uuid;
  i int := 0;
  h_start timestamptz;
  h_end timestamptz;
begin
  select * into b from public.inspection_bookings where id = p_booking;
  select * into t from public.inspection_types where id = b.inspection_type_id;
  select * into s from public.inspection_settings where id;
  select district_id into d from public.properties where id = b.property_id;
  select coalesce(array_agg(x.property_id order by x.position), '{}') into extra
  from public.inspection_extra_homes x where x.booking_id = b.id;
  e := public.inspection_trip_end(p_start, t.duration_minutes, cardinality(extra));

  if not public.inspection_trip_is_free(b.property_id, extra, p_start, t.duration_minutes) then return false; end if;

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
    -- Each home is only blocked while the customer is there.
    foreach home in array b.property_id || extra loop
      h_start := p_start + make_interval(mins => i * (t.duration_minutes + s.same_district_travel_minutes));
      h_end := h_start + make_interval(mins => t.duration_minutes);
      if not coalesce(
          (select allow_group_inspections from public.inspection_property_rules where property_id = home),
          s.allow_group_inspections) then
        insert into public.inspection_reservations (booking_id, resource, resource_id, district_id, period, expires_at)
        values (b.id, 'property', home, d, tstzrange(h_start, h_end), p_expires);
      end if;
      update public.inspection_extra_homes set starts_at = h_start, ends_at = h_end
      where booking_id = b.id and property_id = home;
      i := i + 1;
    end loop;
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

-- As migration 36, plus the extra homes. New errors: extra_homes_off,
-- too_many_homes, extra_home_unavailable.
drop function if exists public.hold_inspection(uuid, uuid, timestamptz, boolean, text, text, text, uuid, uuid, int);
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

-- As migration 33, for the whole trip.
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
  problem := public.inspection_slot_problem(p_new_start, public.inspection_trip_end(p_new_start, t.duration_minutes,
    (select count(*)::int from public.inspection_extra_homes x where x.booking_id = b.id)));
  if problem is not null and not (admin and problem in ('too_soon', 'too_far')) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = problem;
  end if;

  update public.inspection_reservations set is_active = false where booking_id = b.id and is_active;
  if not public.inspection_reserve(b.id, p_new_start, b.assistant_id, b.vehicle_id, null) then
    raise exception 'slot_unavailable' using errcode = 'P0001', detail = 'taken';  -- rolls the release back
  end if;
  update public.inspection_bookings set status = 'confirmed', needs_attention = null where id = b.id;
end $$;

-- ───────────────────────────── Start and End ─────────────────────────────

-- The team or the booking's assistant, from an hour before until 12 hours after.
create or replace function public.start_inspection(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  if not public.can_handle_transport(p_booking) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into b from public.inspection_bookings where id = p_booking for update;
  if b.status <> 'confirmed' or b.started_at is not null then raise exception 'cannot_change' using errcode = 'P0001'; end if;
  if now() < b.starts_at - interval '1 hour' then raise exception 'too_early' using errcode = 'P0001'; end if;
  if now() > b.ends_at + interval '12 hours' then raise exception 'too_late' using errcode = 'P0001'; end if;
  update public.inspection_bookings set started_at = now() where id = b.id;
  insert into public.inspection_booking_events (booking_id, actor_id, event) values (b.id, auth.uid(), 'started');
end $$;

create or replace function public.end_inspection(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  if not public.can_handle_transport(p_booking) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into b from public.inspection_bookings where id = p_booking for update;
  if b.status <> 'confirmed' or b.started_at is null then raise exception 'cannot_change' using errcode = 'P0001'; end if;
  update public.inspection_bookings set ended_at = now(), status = 'completed' where id = b.id;
  insert into public.inspection_booking_events (booking_id, actor_id, event) values (b.id, auth.uid(), 'ended');
end $$;

-- Once it has started, the customer can't cancel or move it; if the team gives
-- it a new time, it hasn't started any more.
create or replace function public.inspection_booking_progress()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.started_at is not null and old.status = 'confirmed' and not public.is_platform_admin() then
    if new.status = 'cancelled' then raise exception 'cannot_cancel' using errcode = 'P0001'; end if;
    if new.starts_at is distinct from old.starts_at then raise exception 'cannot_reschedule' using errcode = 'P0001'; end if;
  end if;
  if new.starts_at is distinct from old.starts_at then new.started_at := null; end if;
  return new;
end $$;
drop trigger if exists inspection_booking_b_progress on public.inspection_bookings;
create trigger inspection_booking_b_progress before update of status, starts_at on public.inspection_bookings
  for each row execute function public.inspection_booking_progress();

-- ───────────────────────────── Ratings ─────────────────────────────

create table if not exists public.inspection_ratings (
  booking_id uuid primary key references public.inspection_bookings (id) on delete cascade,
  assistant_id uuid references public.inspection_assistants (id) on delete set null,
  customer_id uuid not null references auth.users (id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text check (char_length(comment) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists inspection_ratings_assistant_idx on public.inspection_ratings (assistant_id, created_at desc);
create index if not exists inspection_ratings_customer_idx on public.inspection_ratings (customer_id);

alter table public.inspection_ratings enable row level security;
-- The rated assistant can't read it.
drop policy if exists "Team and author read ratings" on public.inspection_ratings;
create policy "Team and author read ratings" on public.inspection_ratings
  for select using (customer_id = (select auth.uid()) or public.is_platform_admin());
revoke all on public.inspection_ratings from anon, authenticated;
grant select on public.inspection_ratings to authenticated;
grant all on public.inspection_ratings to service_role;

create or replace function public.rate_inspection(p_booking uuid, p_stars int, p_comment text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  select * into b from public.inspection_bookings where id = p_booking;
  if not found or b.customer_id is distinct from auth.uid() then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status <> 'completed' or b.assistant_id is null
     or exists (select 1 from public.inspection_assistants a where a.id = b.assistant_id and a.user_id = b.customer_id) then
    raise exception 'cannot_rate' using errcode = 'P0001';
  end if;
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'invalid_details' using errcode = '22023'; end if;
  insert into public.inspection_ratings (booking_id, assistant_id, customer_id, stars, comment)
  values (b.id, b.assistant_id, b.customer_id, p_stars, left(nullif(trim(p_comment), ''), 500))
  on conflict (booking_id) do nothing;
  if not found then raise exception 'already_rated' using errcode = 'P0001'; end if;
end $$;

-- ───────────────────────────── Listings' organizations, notices, safeguards ─────────────────────────────

-- As migration 25, with every home of a trip.
create or replace function public.organization_inspections(p_org uuid)
returns table (
  reference text, property_title text, property_slug text, inspection_type text,
  starts_at timestamptz, ends_at timestamptz, status public.inspection_status)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_org_member(p_org) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query
  select b.reference, p.title, p.slug, t.name, h.starts_at, h.ends_at, b.status
  from public.inspection_bookings b
  -- Every home of the trip, each at its own time.
  cross join lateral (
    select b.property_id, b.starts_at, b.starts_at + make_interval(mins => coalesce(
      (select it.duration_minutes from public.inspection_types it where it.id = b.inspection_type_id), 45)) as ends_at
    where exists (select 1 from public.inspection_extra_homes x where x.booking_id = b.id)
    union all
    select b.property_id, b.starts_at, b.ends_at
    where not exists (select 1 from public.inspection_extra_homes x where x.booking_id = b.id)
    union all
    select x.property_id, x.starts_at, x.ends_at from public.inspection_extra_homes x where x.booking_id = b.id
  ) h
  join public.properties p on p.id = h.property_id
  left join public.inspection_types t on t.id = b.inspection_type_id
  where p.organization_id = p_org
    and b.status in ('confirmed', 'completed', 'no_show')
    and b.starts_at >= now() - interval '30 days'
  order by h.starts_at
  limit 200;
end $$;

-- As migration 23, naming the whole trip and asking for a rating at the end.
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
        || case when new.payment_status = 'refund_due' then ' You''ll be refunded.' else '' end, link, 'inspection', new.id);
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

-- As migration 37, counting the extra homes too.
create or replace function public.properties_guard_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.inspection_bookings b
    where (b.property_id = old.id
           or exists (select 1 from public.inspection_extra_homes x where x.booking_id = b.id and x.property_id = old.id))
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

create or replace function public.properties_flag_withdrawn()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'published' and new.status <> 'published' then
    update public.inspection_bookings b set needs_attention = 'listing_withdrawn'
    where (b.property_id = new.id
           or exists (select 1 from public.inspection_extra_homes x where x.booking_id = b.id and x.property_id = new.id))
      and status = 'confirmed' and starts_at > now() and needs_attention is null;
  elsif old.status <> 'published' and new.status = 'published' then
    -- Cleared only when every home of the trip is back.
    update public.inspection_bookings b set needs_attention = null
    where needs_attention = 'listing_withdrawn'
      and (b.property_id = new.id
           or exists (select 1 from public.inspection_extra_homes x where x.booking_id = b.id and x.property_id = new.id))
      and not exists (
        select 1 from public.properties p
        where p.status <> 'published'
          and (p.id = b.property_id or p.id in (select x.property_id from public.inspection_extra_homes x where x.booking_id = b.id)));
  end if;
  return null;
end $$;

create or replace function public.inspection_booking_flag_withdrawn()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'confirmed' and old.status <> 'confirmed' and new.needs_attention is null
     and exists (select 1 from public.properties p where p.status <> 'published'
       and (p.id = new.property_id or p.id in (select x.property_id from public.inspection_extra_homes x where x.booking_id = new.id))) then
    new.needs_attention := 'listing_withdrawn';
  end if;
  return new;
end $$;

-- ───────────────────────────── Who may call what ─────────────────────────────

revoke all on function public.inspection_trip_end(timestamptz, int, int) from public, anon, authenticated;
revoke all on function public.inspection_trip_is_free(uuid, uuid[], timestamptz, int) from public, anon, authenticated;
revoke all on function public.inspection_booking_progress() from public, anon, authenticated;
revoke all on function public.inspection_available_slots(uuid, uuid, date, uuid[]) from public;
revoke all on function public.inspection_available_days(uuid, uuid, date, int, uuid[]) from public;
grant execute on function public.inspection_available_slots(uuid, uuid, date, uuid[]) to anon, authenticated;
grant execute on function public.inspection_available_days(uuid, uuid, date, int, uuid[]) to anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.hold_inspection(uuid, uuid, timestamptz, boolean, text, text, text, uuid, uuid, int, uuid[])',
    'public.start_inspection(uuid)',
    'public.end_inspection(uuid)',
    'public.rate_inspection(uuid, int, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ===================== supabase/migrations/20270105000041_booking_guards.sql =====================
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

-- ===================== supabase/migrations/20270106000042_executive_ride.sql =====================
-- Migration 42: the Executive ride (owner, 28 Dec 2026).
--
-- A fourth ride, after Comfort. Like Keke Napep it starts switched off with no
-- price: the super admin sets the price and turns it on at /dashboard/transport.
-- Safe to run twice.
insert into public.transport_categories (name, description, seats, price_naira, is_active, sort_order, vehicle)
select 'Executive', 'Executive car, up to 4 people', 4, 0, false, 4, 'car'
where not exists (select 1 from public.transport_categories where lower(name) = 'executive');

-- ===================== supabase/migrations/20270107000043_starting_prices.sql =====================
-- Migration 43: starting prices for Keke Napep, Executive and extra homes.
--
-- Owner, 28 Dec 2026: "just set it yourself now and when we launch the super
-- admin will set". Fills in only what nobody has priced yet, so a price the
-- super admin saved is never replaced. They change these on Transport and in
-- Operations > Settings.
-- Safe to run twice.
update public.transport_categories set price_naira = 5000, is_active = true
where name = 'Keke Napep' and price_naira = 0 and not is_active;

update public.transport_categories set price_naira = 9000, is_active = true
where name = 'Executive' and price_naira = 0 and not is_active;

-- Each extra home on the same trip adds this amount; the ride is charged once.
update public.inspection_settings set extra_homes_pricing = 'extra_fee', extra_home_price = 5000
where extra_homes_pricing = 'off' and extra_home_price = 0;

-- ===================== supabase/migrations/20270108000044_booking_map.sql =====================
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

-- ===================== supabase/migrations/20270109000045_district_scores.sql =====================
-- ============================================================================
-- District scores from public information (owner: "just do the district score
-- yourself", 29 Dec 2026). Rules and sources: docs/district-ratings-draft.md.
-- Security, infrastructure and traffic are left unscored: no fair source.
-- Only fills gaps: a score the team has entered is never replaced.
-- Safe to run more than once.
-- ============================================================================
insert into public.district_ratings (district_id, category, score, note)
select d.id, v.category::public.district_rating_category, v.score, v.note
from (values
  ('airport-road', 'electricity', 4, 'About 16 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('airport-road', 'road_access', 3, '33 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('airport-road', 'flood_safety', 3, 'Some flooding reported (2023-2026).'),
  ('apo', 'electricity', 4, 'About 18 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('apo', 'road_access', 3, '29 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('apo', 'flood_safety', 3, 'Named as at risk in 2026; blocked drains or a flood alert.'),
  ('asokoro', 'electricity', 5, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('asokoro', 'road_access', 4, '45 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('asokoro', 'flood_safety', 2, 'Homes or roads badly flooded in 2026, or an official warning.'),
  ('central-business-district', 'electricity', 5, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('central-business-district', 'road_access', 5, '113 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('central-business-district', 'flood_safety', 4, 'No flood reports found for 2023-2026. Check the street yourself.'),
  ('central-business-district', 'lifestyle', 4, '29 places to eat or go out and 23 parks or sports places within 2 km (OpenStreetMap).'),
  ('dawaki', 'electricity', 4, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower. Few lines are listed for this area.'),
  ('dawaki', 'road_access', 2, '13 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('dawaki', 'flood_safety', 4, 'No flood reports found for 2023-2026. Check the street yourself.'),
  ('durumi', 'electricity', 4, 'About 16 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('durumi', 'road_access', 4, '43 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('durumi', 'flood_safety', 2, 'Homes or roads badly flooded in 2026, or an official warning.'),
  ('dutse', 'electricity', 4, 'About 19 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('dutse', 'road_access', 3, '33 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('dutse', 'flood_safety', 3, 'Named as at risk in 2026; blocked drains or a flood alert.'),
  ('galadimawa', 'electricity', 4, 'About 16 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('galadimawa', 'road_access', 2, '16 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('galadimawa', 'flood_safety', 2, 'Reported as flooding repeatedly (2026).'),
  ('garki', 'electricity', 5, 'About 19 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('garki', 'road_access', 5, '98 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('garki', 'flood_safety', 3, 'Some flooding reported (2023-2026).'),
  ('gudu', 'road_access', 4, '49 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('gudu', 'flood_safety', 2, 'Homes or roads badly flooded in 2026, or an official warning.'),
  ('guzape', 'electricity', 4, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower. Few lines are listed for this area.'),
  ('guzape', 'road_access', 4, '48 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('guzape', 'flood_safety', 2, 'Homes or roads badly flooded in 2026, or an official warning.'),
  ('gwagwalada', 'electricity', 2, 'About 10 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('gwagwalada', 'road_access', 3, '24 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('gwagwalada', 'flood_safety', 2, 'Homes or roads badly flooded in 2026, or an official warning.'),
  ('gwarinpa', 'electricity', 5, 'About 19 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('gwarinpa', 'road_access', 3, '28 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('gwarinpa', 'flood_safety', 3, 'Some flooding reported (2023-2026).'),
  ('idu', 'electricity', 4, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower. Few lines are listed for this area.'),
  ('idu', 'road_access', 2, '3 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('idu', 'flood_safety', 2, 'Reported as flooding repeatedly (2026).'),
  ('jabi', 'electricity', 5, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('jabi', 'road_access', 4, '48 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('jabi', 'flood_safety', 3, 'Some flooding reported (2023-2026).'),
  ('jabi', 'lifestyle', 4, '13 places to eat or go out and 12 parks or sports places within 2 km (OpenStreetMap).'),
  ('jahi', 'electricity', 4, 'About 16 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('jahi', 'road_access', 3, '31 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('jahi', 'flood_safety', 4, 'No flood reports found for 2023-2026. Check the street yourself.'),
  ('kado', 'electricity', 4, 'About 17 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('kado', 'road_access', 4, '47 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('kado', 'flood_safety', 4, 'No flood reports found for 2023-2026. Check the street yourself.'),
  ('karsana', 'road_access', 2, '18 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('karsana', 'flood_safety', 4, 'No flood reports found for 2023-2026. Check the street yourself.'),
  ('karu', 'electricity', 3, 'About 14 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('karu', 'road_access', 3, '29 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('karu', 'flood_safety', 3, 'Named as at risk in 2026; blocked drains or a flood alert.'),
  ('katampe', 'electricity', 4, 'About 16 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('katampe', 'road_access', 3, '26 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('katampe', 'flood_safety', 3, 'Some flooding reported (2023-2026).'),
  ('kubwa', 'electricity', 3, 'About 14 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('kubwa', 'road_access', 3, '28 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('kubwa', 'flood_safety', 3, 'Named as at risk in 2026; blocked drains or a flood alert.'),
  ('kuje', 'electricity', 3, 'About 13 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('kuje', 'road_access', 2, '10 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('kuje', 'flood_safety', 3, 'Named as at risk in 2026; blocked drains or a flood alert.'),
  ('life-camp', 'electricity', 4, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower. Few lines are listed for this area.'),
  ('life-camp', 'road_access', 4, '36 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('life-camp', 'flood_safety', 4, 'No flood reports found for 2023-2026. Check the street yourself.'),
  ('lokogoma', 'electricity', 5, 'About 19 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('lokogoma', 'road_access', 2, '17 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('lokogoma', 'flood_safety', 1, 'Floods in most rainy seasons, with official warnings (2023-2026).'),
  ('lugbe', 'electricity', 4, 'About 16 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('lugbe', 'road_access', 3, '28 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('lugbe', 'flood_safety', 1, 'Floods in most rainy seasons, with official warnings (2023-2026).'),
  ('mabushi', 'electricity', 4, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower. Few lines are listed for this area.'),
  ('mabushi', 'road_access', 5, '74 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('mabushi', 'flood_safety', 2, 'Homes or roads badly flooded in 2026, or an official warning.'),
  ('maitama', 'electricity', 5, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('maitama', 'road_access', 4, '53 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('maitama', 'flood_safety', 2, 'Homes or roads badly flooded in 2026, or an official warning.'),
  ('maitama', 'lifestyle', 5, '32 places to eat or go out and 92 parks or sports places within 2 km (OpenStreetMap).'),
  ('mpape', 'electricity', 4, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower. Few lines are listed for this area.'),
  ('mpape', 'road_access', 2, '4 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('mpape', 'flood_safety', 4, 'No flood reports found for 2023-2026. Check the street yourself.'),
  ('nyanya', 'electricity', 3, 'About 12 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('nyanya', 'road_access', 3, '31 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('nyanya', 'flood_safety', 2, 'Homes or roads badly flooded in 2026, or an official warning.'),
  ('utako', 'electricity', 4, 'About 16 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('utako', 'road_access', 5, '68 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('utako', 'flood_safety', 3, 'Some flooding reported (2023-2026).'),
  ('utako', 'lifestyle', 4, '10 places to eat or go out and 11 parks or sports places within 2 km (OpenStreetMap).'),
  ('wuse', 'electricity', 5, 'About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('wuse', 'road_access', 5, '83 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('wuse', 'flood_safety', 2, 'Homes or roads badly flooded in 2026, or an official warning.'),
  ('wuse', 'lifestyle', 5, '53 places to eat or go out and 19 parks or sports places within 2 km (OpenStreetMap).'),
  ('wuse-ii', 'electricity', 5, 'Same power lines as Wuse. About 20 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('wuse-ii', 'road_access', 5, '87 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('wuse-ii', 'flood_safety', 2, 'Homes or roads badly flooded in 2026, or an official warning.'),
  ('wuse-ii', 'lifestyle', 5, '38 places to eat or go out and 22 parks or sports places within 2 km (OpenStreetMap).'),
  ('wuye', 'electricity', 4, 'About 18 hours a day promised by the electricity regulator (July 2025). Real supply can be lower.'),
  ('wuye', 'road_access', 4, '43 km of main and connecting roads within 2 km (OpenStreetMap). Road condition isn''t measured.'),
  ('wuye', 'flood_safety', 3, 'Some flooding reported (2023-2026).')
) as v (slug, category, score, note)
join public.districts d on d.slug = v.slug
on conflict (district_id, category) do nothing;
