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
