-- Media uploads (migration 20261216000020): upload intents, storage paths,
-- finishing into property_images / verification_documents, cancel, expiry,
-- limits and the cleanup list.
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

-- Org A (seed agency): owner + agent. Org B (seed landlord): owner.
insert into auth.users (id, email) values
  ('a1000000-0000-4000-a000-00000000000a', 'media-owner-a@example.com'),
  ('a1000000-0000-4000-a000-0000000000aa', 'media-agent-a@example.com'),
  ('b1000000-0000-4000-a000-00000000000b', 'media-owner-b@example.com');
insert into public.organization_members (organization_id, user_id, role) values
  ('00000000-0000-4000-a000-000000000001', 'a1000000-0000-4000-a000-00000000000a', 'owner'),
  ('00000000-0000-4000-a000-000000000001', 'a1000000-0000-4000-a000-0000000000aa', 'agent'),
  ('00000000-0000-4000-a000-000000000002', 'b1000000-0000-4000-a000-00000000000b', 'owner');

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon, service_role;
create or replace function pg_temp.v(key text) returns text language sql as $$ select v from ids where k = key $$;
grant execute on function pg_temp.v(text) to authenticated, anon, service_role;

insert into ids
select 'listing', p.id::text from public.properties p
where p.organization_id = '00000000-0000-4000-a000-000000000001' order by p.created_at limit 1;
insert into ids values ('base', 'https://example.supabase.co/storage/v1/object/public/property-images/');

-- ── Guests ──
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform public.begin_media_upload('property_photo', pg_temp.v('listing')::uuid, 'image/webp', 1000, 'a.jpg');
  perform pg_temp.check('guests cannot start uploads', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot start uploads', true); end $$;
reset role;

-- ── Agent A starts a listing photo ──
set role authenticated;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-a000-0000000000aa', false);
insert into ids
select 'u1', upload_id::text from public.begin_media_upload('property_photo', pg_temp.v('listing')::uuid, 'image/webp', 250000, 'front.jpg', repeat('a', 64), 1600, 1200);
insert into ids select 'u1_path', storage_path from public.media_uploads where id = pg_temp.v('u1')::uuid;
insert into ids select 'u1_card', card_path from public.media_uploads where id = pg_temp.v('u1')::uuid;
select pg_temp.check('an upload intent names gallery and card files in the listing''s folder',
  pg_temp.v('u1_path') = '00000000-0000-4000-a000-000000000001/' || pg_temp.v('listing') || '/' || pg_temp.v('u1') || '-1600.webp'
  and pg_temp.v('u1_card') like '%/' || pg_temp.v('u1') || '-480.webp');

do $$ begin
  insert into storage.objects (bucket_id, name) values ('property-images', pg_temp.v('u1_path'));
  perform pg_temp.check('the agent uploads to the path they were given', true);
exception when others then perform pg_temp.check('the agent uploads to the path they were given: ' || sqlerrm, false); end $$;
do $$ begin
  insert into storage.objects (bucket_id, name)
  values ('property-images', '00000000-0000-4000-a000-000000000001/' || pg_temp.v('listing') || '/made-up.webp');
  perform pg_temp.check('other paths in the agent''s own folder are refused', false);
exception when insufficient_privilege then perform pg_temp.check('other paths in the agent''s own folder are refused', true); end $$;

do $$ begin
  perform public.finish_media_upload(pg_temp.v('u1')::uuid, pg_temp.v('base') || pg_temp.v('u1_path'), pg_temp.v('base') || pg_temp.v('u1_card'));
  perform pg_temp.check('finishing before the card file is uploaded is refused', false);
exception when invalid_parameter_value then perform pg_temp.check('finishing before the card file is uploaded is refused', true); end $$;
insert into storage.objects (bucket_id, name) values ('property-images', pg_temp.v('u1_card'));

-- ── Owner B (another organization) ──
select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-a000-00000000000b', false);
do $$ begin
  perform public.begin_media_upload('property_photo', pg_temp.v('listing')::uuid, 'image/webp', 1000, 'x.jpg');
  perform pg_temp.check('other organizations cannot start uploads for the listing', false);
exception when insufficient_privilege then perform pg_temp.check('other organizations cannot start uploads for the listing', true); end $$;
do $$ begin
  perform public.finish_media_upload(pg_temp.v('u1')::uuid, pg_temp.v('base') || pg_temp.v('u1_path'), pg_temp.v('base') || pg_temp.v('u1_card'));
  perform pg_temp.check('nobody else can finish the agent''s upload', false);
exception when insufficient_privilege then perform pg_temp.check('nobody else can finish the agent''s upload', true); end $$;
select pg_temp.check('nobody else sees the agent''s upload intents', (select count(*) from public.media_uploads) = 0);
select pg_temp.check('nobody else can cancel the agent''s upload',
  (select count(*) from public.cancel_media_upload(pg_temp.v('u1')::uuid)) = 0);

-- ── Agent A finishes ──
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-a000-0000000000aa', false);
do $$ begin
  perform public.finish_media_upload(pg_temp.v('u1')::uuid, 'https://evil.example.com/x.webp', pg_temp.v('base') || pg_temp.v('u1_card'));
  perform pg_temp.check('a URL that is not the uploaded file is refused', false);
exception when invalid_parameter_value then perform pg_temp.check('a URL that is not the uploaded file is refused', true); end $$;
insert into ids
select 'img1', record_id::text
from public.finish_media_upload(pg_temp.v('u1')::uuid, pg_temp.v('base') || pg_temp.v('u1_path'), pg_temp.v('base') || pg_temp.v('u1_card'));
select pg_temp.check('finishing adds the photo with its card file, size and organization',
  (select card_path = pg_temp.v('u1_card') and width = 1600 and status = 'ready' and visibility = 'public'
          and organization_id = '00000000-0000-4000-a000-000000000001' and sha256 = repeat('a', 64)
   from public.property_images where id = pg_temp.v('img1')::uuid));
select pg_temp.check('the intent is gone once finished',
  not exists (select 1 from public.media_uploads where id = pg_temp.v('u1')::uuid));
select pg_temp.check('the same photo again returns the existing one without a new upload',
  (select existing_id = pg_temp.v('img1')::uuid and upload_id is null
   from public.begin_media_upload('property_photo', pg_temp.v('listing')::uuid, 'image/webp', 250000, 'front.jpg', repeat('a', 64))));
do $$ begin
  perform public.begin_media_upload('property_photo', pg_temp.v('listing')::uuid, 'image/gif', 1000, 'x.gif');
  perform pg_temp.check('unsupported photo types are refused', false);
exception when invalid_parameter_value then perform pg_temp.check('unsupported photo types are refused', true); end $$;
do $$ begin
  perform public.begin_media_upload('property_photo', pg_temp.v('listing')::uuid, 'image/webp', 6000000, 'x.webp');
  perform pg_temp.check('photos over 5 MB are refused', false);
exception when invalid_parameter_value then perform pg_temp.check('photos over 5 MB are refused', true); end $$;
with u as (update public.property_images set alt = 'Front of the house', position = 3 where id = pg_temp.v('img1')::uuid returning 1)
select pg_temp.check('members still caption and reorder photos', (select count(*) from u) = 1);
do $$ begin
  update public.property_images set url = 'https://evil.example.com/x.jpg' where id = pg_temp.v('img1')::uuid;
  perform pg_temp.check('members cannot change a photo''s file URL', false);
exception when insufficient_privilege then perform pg_temp.check('members cannot change a photo''s file URL', true); end $$;

-- Cancel
insert into ids
select 'u2', upload_id::text from public.begin_media_upload('property_photo', pg_temp.v('listing')::uuid, 'image/jpeg', 1000, 'back.jpg');
select pg_temp.check('JPEG is accepted where the browser cannot make WebP',
  (select storage_path like '%-1600.jpg' from public.media_uploads where id = pg_temp.v('u2')::uuid));
select pg_temp.check('cancel returns both files',
  (select count(*) from public.cancel_media_upload(pg_temp.v('u2')::uuid)) = 2);
select pg_temp.check('cancel drops the intent',
  not exists (select 1 from public.media_uploads where id = pg_temp.v('u2')::uuid));
reset role;

-- ── Expiry ──
insert into public.media_uploads (id, kind, organization_id, property_id, uploaded_by, bucket, storage_path, card_path,
                                  original_name, mime_type, size_bytes, created_at, expires_at)
values ('c1000000-0000-4000-a000-000000000001', 'property_photo', '00000000-0000-4000-a000-000000000001',
        pg_temp.v('listing')::uuid, 'a1000000-0000-4000-a000-0000000000aa', 'property-images',
        '00000000-0000-4000-a000-000000000001/' || pg_temp.v('listing') || '/c1000000-0000-4000-a000-000000000001-1600.webp',
        '00000000-0000-4000-a000-000000000001/' || pg_temp.v('listing') || '/c1000000-0000-4000-a000-000000000001-480.webp',
        'old.jpg', 'image/webp', 1000, now() - interval '2 days', now() - interval '46 hours');
set role authenticated;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-a000-0000000000aa', false);
do $$ begin
  insert into storage.objects (bucket_id, name)
  values ('property-images', '00000000-0000-4000-a000-000000000001/' || pg_temp.v('listing') || '/c1000000-0000-4000-a000-000000000001-1600.webp');
  perform pg_temp.check('an expired intent no longer allows uploading', false);
exception when insufficient_privilege then perform pg_temp.check('an expired intent no longer allows uploading', true); end $$;
do $$ begin
  perform public.media_cleanup_candidates();
  perform pg_temp.check('members cannot read the cleanup list', false);
exception when insufficient_privilege then perform pg_temp.check('members cannot read the cleanup list', true); end $$;
reset role;

-- An old file nothing points at.
insert into storage.objects (bucket_id, name, created_at)
values ('property-images', '00000000-0000-4000-a000-000000000001/' || pg_temp.v('listing') || '/stray.jpg', now() - interval '3 days');
set role service_role;
select pg_temp.check('the cleanup list has the abandoned upload''s two files and the stray file, not live photos',
  (select count(*) filter (where reason = 'abandoned') = 2
      and count(*) filter (where reason = 'orphan' and path like '%/stray.jpg') = 1
      and count(*) filter (where path = pg_temp.v('u1_path') or path = pg_temp.v('u1_card')) = 0
   from public.media_cleanup_candidates()));
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-a000-0000000000aa', false);
select pg_temp.check('the uploader''s own expired intents are cleared with their files',
  (select count(*) from public.clear_my_expired_uploads()) = 2);
select pg_temp.check('no intents are left', (select count(*) from public.media_uploads) = 0);
reset role;

-- ── Photo limit (20 per listing) ──
insert into public.property_images (property_id, url, position)
select pg_temp.v('listing')::uuid, 'https://example.supabase.co/p' || n || '.jpg', 10 + n
from generate_series(1, 20 - (select count(*) from public.property_images where property_id = pg_temp.v('listing')::uuid)::int) n;
set role authenticated;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-a000-0000000000aa', false);
do $$ begin
  perform public.begin_media_upload('property_photo', pg_temp.v('listing')::uuid, 'image/webp', 1000, 'more.jpg');
  perform pg_temp.check('a listing with 20 photos takes no more', false);
exception when program_limit_exceeded then perform pg_temp.check('a listing with 20 photos takes no more', true); end $$;

-- ── Verification documents ──
do $$ begin
  perform public.begin_media_upload('verification_document', '00000000-0000-4000-a000-000000000001', 'application/pdf', 1000, 'cac.pdf', null, null, null, 'cac_certificate');
  perform pg_temp.check('agents cannot upload verification documents', false);
exception when insufficient_privilege then perform pg_temp.check('agents cannot upload verification documents', true); end $$;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-a000-00000000000a', false);
do $$ begin
  perform public.begin_media_upload('verification_document', '00000000-0000-4000-a000-000000000001', 'application/pdf', 1000, 'id.pdf', null, null, null, 'id_document');
  perform pg_temp.check('an agency cannot upload a landlord''s document kind', false);
exception when invalid_parameter_value then perform pg_temp.check('an agency cannot upload a landlord''s document kind', true); end $$;
insert into ids
select 'd1', upload_id::text
from public.begin_media_upload('verification_document', '00000000-0000-4000-a000-000000000001', 'application/pdf', 1000, 'cac.pdf', repeat('b', 64), null, null, 'cac_certificate');
insert into ids select 'd1_path', storage_path from public.media_uploads where id = pg_temp.v('d1')::uuid;
select pg_temp.check('documents go to the private bucket in the organization''s folder',
  (select bucket = 'verification-documents' and card_path is null from public.media_uploads where id = pg_temp.v('d1')::uuid)
  and pg_temp.v('d1_path') = '00000000-0000-4000-a000-000000000001/' || pg_temp.v('d1') || '.pdf');
insert into storage.objects (bucket_id, name) values ('verification-documents', pg_temp.v('d1_path'));
insert into ids select 'doc1', record_id::text from public.finish_media_upload(pg_temp.v('d1')::uuid);
select pg_temp.check('finishing records the document with its checksum',
  (select kind = 'cac_certificate' and sha256 = repeat('b', 64) and visibility = 'private' and request_id is null
   from public.verification_documents where id = pg_temp.v('doc1')::uuid));
reset role;

rollback;
