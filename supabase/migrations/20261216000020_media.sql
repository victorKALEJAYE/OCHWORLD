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
