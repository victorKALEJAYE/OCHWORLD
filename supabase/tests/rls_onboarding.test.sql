-- Onboarding and verification (migration 20261211000015): profile step,
-- private documents, submit/review, audit log and the unverified publish limit.
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

-- People: a landlord, an agency owner, an outsider and the OCHWORLD team.
insert into auth.users (id, email) values
  ('e1000000-0000-4000-a000-0000000000e1', 'landlord-onb@example.com'),
  ('e2000000-0000-4000-a000-0000000000e2', 'agency-onb@example.com'),
  ('e3000000-0000-4000-a000-0000000000e3', 'outsider-onb@example.com'),
  ('e4000000-0000-4000-a000-0000000000e4', 'admin-onb@example.com')
on conflict do nothing;
insert into public.platform_admins (user_id, note) values ('e4000000-0000-4000-a000-0000000000e4', 'test')
on conflict do nothing;

create temp table ids (k text primary key, v text);
grant all on ids to authenticated, anon;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from ids where k = key $$;
create or replace function pg_temp.as_user(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, false) $$;
grant execute on function pg_temp.id(text), pg_temp.as_user(text) to authenticated, anon;

-- ── Stage 1: accounts create their organizations ──
set role authenticated;
select pg_temp.as_user('e1000000-0000-4000-a000-0000000000e1');
insert into ids select 'L', public.complete_onboarding('landlord', 'Onboarding Landlord (test)', null)::text;
select pg_temp.as_user('e2000000-0000-4000-a000-0000000000e2');
insert into ids select 'A', public.complete_onboarding('agency', 'Onboarding Agency (test)', null)::text;
reset role;

select pg_temp.check('new organizations start unverified and not exempt',
  (select bool_and(verification_status = 'not_started' and not publish_limit_exempt)
   from public.organizations where id in (pg_temp.id('L'), pg_temp.id('A'))));

-- ── Stage 2: profile ──
set role authenticated;
select pg_temp.as_user('e1000000-0000-4000-a000-0000000000e1');
do $$ begin
  perform public.save_organization_profile(pg_temp.id('L'), '12345', '12 Test Street, Jabi', null, null, null, 'owner');
  perform pg_temp.check('a bad phone number is refused', false);
exception when invalid_parameter_value then perform pg_temp.check('a bad phone number is refused', true); end $$;
do $$ begin
  perform public.save_organization_profile(pg_temp.id('L'), '08031234567', '12 Test Street, Jabi', null, null, null, null);
  perform pg_temp.check('a landlord must say how they hold the property', false);
exception when invalid_parameter_value then perform pg_temp.check('a landlord must say how they hold the property', true); end $$;
select pg_temp.check('landlord saves the profile step',
  public.save_organization_profile(pg_temp.id('L'), '0803 123 4567', '12 Test Street, Jabi', null, null, null, 'owner') is not null);
do $$ begin
  update public.organizations set verification_status = 'approved' where id = pg_temp.id('L');
  perform pg_temp.check('members cannot mark themselves verified', false);
exception when insufficient_privilege then perform pg_temp.check('members cannot mark themselves verified', true); end $$;

select pg_temp.as_user('e2000000-0000-4000-a000-0000000000e2');
do $$ begin
  perform public.save_organization_profile(pg_temp.id('A'), '08031234567', '5 Office Road, Wuse II', null, null, null, null);
  perform pg_temp.check('an agency must give a business email', false);
exception when invalid_parameter_value then perform pg_temp.check('an agency must give a business email', true); end $$;
do $$ begin
  perform public.save_organization_profile(pg_temp.id('A'), '08031234567', '5 Office Road, Wuse II', 'info@agency.test', null, 'not-a-cac', null);
  perform pg_temp.check('a malformed CAC number is refused', false);
exception when invalid_parameter_value then perform pg_temp.check('a malformed CAC number is refused', true); end $$;
select public.save_organization_profile(pg_temp.id('A'), '08031234567', '5 Office Road, Wuse II', 'info@agency.test', null, 'rc 123456', null);
select pg_temp.check('agency saves the profile step; the CAC number is tidied',
  (select profile_completed_at is not null and cac_number = 'RC123456' from public.my_onboarding() where organization_id = pg_temp.id('A')));

select pg_temp.as_user('e3000000-0000-4000-a000-0000000000e3');
do $$ begin
  perform public.save_organization_profile(pg_temp.id('L'), '08031234567', 'Somewhere else 1', null, null, null, 'owner');
  perform pg_temp.check('outsiders cannot change a profile', false);
exception when insufficient_privilege then perform pg_temp.check('outsiders cannot change a profile', true); end $$;
reset role;

-- ── Stage 3: documents in the private bucket ──
select pg_temp.check('the documents bucket is private',
  (select not public from storage.buckets where id = 'verification-documents'));

set role authenticated;
select pg_temp.as_user('e1000000-0000-4000-a000-0000000000e1');
insert into storage.objects (bucket_id, name) values ('verification-documents', pg_temp.id('L') || '/id-card.pdf');
select pg_temp.check('landlord uploads a document to their own folder',
  exists (select 1 from storage.objects where bucket_id = 'verification-documents' and name = pg_temp.id('L') || '/id-card.pdf'));
do $$ begin
  perform public.add_verification_document(pg_temp.id('L'), 'cac_certificate', pg_temp.id('L') || '/id-card.pdf', 'id.pdf', 'application/pdf', 1000);
  perform pg_temp.check('a landlord cannot send a CAC certificate', false);
exception when invalid_parameter_value then perform pg_temp.check('a landlord cannot send a CAC certificate', true); end $$;
do $$ begin
  perform public.add_verification_document(pg_temp.id('L'), 'ownership_proof', pg_temp.id('L') || '/never-uploaded.pdf', 'x.pdf', 'application/pdf', 1000);
  perform pg_temp.check('a file that was never uploaded is refused', false);
exception when invalid_parameter_value then perform pg_temp.check('a file that was never uploaded is refused', true); end $$;
insert into ids select 'docL1', public.add_verification_document(pg_temp.id('L'), 'id_document', pg_temp.id('L') || '/id-card.pdf', 'id-card.pdf', 'application/pdf', 1000)::text;
select pg_temp.check('landlord records the ID document', pg_temp.id('docL1') is not null);
do $$ begin
  perform public.submit_verification(pg_temp.id('L'));
  perform pg_temp.check('submitting without proof of ownership is refused', false);
exception when object_not_in_prerequisite_state then perform pg_temp.check('submitting without proof of ownership is refused', true); end $$;

select pg_temp.as_user('e3000000-0000-4000-a000-0000000000e3');
do $$ begin
  insert into storage.objects (bucket_id, name) values ('verification-documents', pg_temp.id('L') || '/fake.pdf');
  perform pg_temp.check('outsiders cannot upload into another folder', false);
exception when insufficient_privilege then perform pg_temp.check('outsiders cannot upload into another folder', true); end $$;
select pg_temp.check('outsiders cannot see the files',
  not exists (select 1 from storage.objects where bucket_id = 'verification-documents'));
select pg_temp.check('outsiders cannot see the document list',
  not exists (select 1 from public.verification_documents));
do $$ begin
  perform public.add_verification_document(pg_temp.id('L'), 'ownership_proof', pg_temp.id('L') || '/id-card.pdf', 'x.pdf', 'application/pdf', 1000);
  perform pg_temp.check('outsiders cannot record documents', false);
exception when insufficient_privilege then perform pg_temp.check('outsiders cannot record documents', true); end $$;

select pg_temp.as_user('e1000000-0000-4000-a000-0000000000e1');
insert into storage.objects (bucket_id, name) values ('verification-documents', pg_temp.id('L') || '/c-of-o.jpg');
select public.add_verification_document(pg_temp.id('L'), 'ownership_proof', pg_temp.id('L') || '/c-of-o.jpg', 'c-of-o.jpg', 'image/jpeg', 2000);
insert into ids select 'reqL1', public.submit_verification(pg_temp.id('L'))::text;
select pg_temp.check('landlord sends the documents for review',
  (select verification_status::text from public.my_onboarding() where organization_id = pg_temp.id('L')) = 'submitted'
  and (select count(*) from public.verification_documents where request_id = pg_temp.id('reqL1')) = 2);
do $$ begin
  perform public.submit_verification(pg_temp.id('L'));
  perform pg_temp.check('cannot send twice while under review', false);
exception when object_not_in_prerequisite_state then perform pg_temp.check('cannot send twice while under review', true); end $$;
do $$ begin
  perform public.remove_verification_document(pg_temp.id('docL1'));
  perform pg_temp.check('sent documents cannot be removed', false);
exception when object_not_in_prerequisite_state then perform pg_temp.check('sent documents cannot be removed', true); end $$;
with d as (delete from storage.objects where bucket_id = 'verification-documents' and name = pg_temp.id('L') || '/id-card.pdf' returning 1)
select pg_temp.check('sent files cannot be deleted from storage', (select count(*) from d) = 0);
do $$ begin
  perform * from public.verification_queue('submitted');
  perform pg_temp.check('members cannot open the review queue', false);
exception when insufficient_privilege then perform pg_temp.check('members cannot open the review queue', true); end $$;
do $$ begin
  perform public.review_verification(pg_temp.id('reqL1'), true, null);
  perform pg_temp.check('members cannot approve themselves', false);
exception when insufficient_privilege then perform pg_temp.check('members cannot approve themselves', true); end $$;
select pg_temp.check('members cannot read the audit log', not exists (select 1 from public.audit_log));
do $$ begin
  insert into public.audit_log (action, entity) values ('fake.entry', 'test');
  perform pg_temp.check('members cannot write the audit log', false);
exception when insufficient_privilege then perform pg_temp.check('members cannot write the audit log', true); end $$;

-- ── Review: reject, resend, approve ──
select pg_temp.as_user('e4000000-0000-4000-a000-0000000000e4');
select pg_temp.check('reviewers see the queue with contact details',
  (select phone = '08031234567' and address = '12 Test Street, Jabi' and submitted_by_email = 'landlord-onb@example.com'
   from public.verification_queue('submitted') where request_id = pg_temp.id('reqL1')));
select pg_temp.check('reviewers see the request and its files',
  exists (select 1 from public.verification_requests where id = pg_temp.id('reqL1'))
  and (select count(*) from storage.objects where bucket_id = 'verification-documents' and name like pg_temp.id('L') || '/%') = 2);
do $$ begin
  perform public.review_verification(pg_temp.id('reqL1'), false, '');
  perform pg_temp.check('a rejection needs a reason', false);
exception when invalid_parameter_value then perform pg_temp.check('a rejection needs a reason', true); end $$;
select public.review_verification(pg_temp.id('reqL1'), false, 'The ID photo is too blurry to read.');

select pg_temp.as_user('e1000000-0000-4000-a000-0000000000e1');
select pg_temp.check('landlord sees the rejection and its reason',
  (select verification_status::text = 'rejected' and rejection_reason = 'The ID photo is too blurry to read.'
   from public.my_onboarding() where organization_id = pg_temp.id('L')));
insert into storage.objects (bucket_id, name) values ('verification-documents', pg_temp.id('L') || '/id-card-2.jpg');
insert into ids select 'docL3', public.add_verification_document(pg_temp.id('L'), 'id_document', pg_temp.id('L') || '/id-card-2.jpg', 'id-2.jpg', 'image/jpeg', 3000)::text;
select pg_temp.check('an unsent document can be removed again',
  public.remove_verification_document(pg_temp.id('docL3')) = pg_temp.id('L') || '/id-card-2.jpg');
select public.add_verification_document(pg_temp.id('L'), 'id_document', pg_temp.id('L') || '/id-card-2.jpg', 'id-2.jpg', 'image/jpeg', 3000);
insert into storage.objects (bucket_id, name) values ('verification-documents', pg_temp.id('L') || '/authority.pdf');
select public.add_verification_document(pg_temp.id('L'), 'ownership_proof', pg_temp.id('L') || '/authority.pdf', 'authority.pdf', 'application/pdf', 4000);
insert into ids select 'reqL2', public.submit_verification(pg_temp.id('L'))::text;

select pg_temp.as_user('e4000000-0000-4000-a000-0000000000e4');
select public.review_verification(pg_temp.id('reqL2'), true, null);
select pg_temp.check('approval verifies the landlord until a future date',
  public.organization_is_verified(pg_temp.id('L'))
  and (select verified_until > now() + interval '23 months' from public.organizations where id = pg_temp.id('L')));
do $$ begin
  perform public.review_verification(pg_temp.id('reqL2'), false, 'Changed my mind about this');
  perform pg_temp.check('a decided request cannot be decided again', false);
exception when object_not_in_prerequisite_state then perform pg_temp.check('a decided request cannot be decided again', true); end $$;
select pg_temp.check('every step is in the audit log',
  (select count(*) from public.audit_log where entity_id = pg_temp.id('L')) = 4
  and exists (select 1 from public.audit_log where entity_id = pg_temp.id('L') and action = 'verification.rejected'
              and details ->> 'reason' = 'The ID photo is too blurry to read.'));
do $$ begin
  update public.audit_log set action = 'edited.entry' where entity_id = pg_temp.id('L');
  perform pg_temp.check('the audit log cannot be edited', false);
exception when insufficient_privilege then perform pg_temp.check('the audit log cannot be edited', true); end $$;
reset role;
do $$ begin
  delete from public.audit_log;
  perform pg_temp.check('the audit log cannot be deleted, even by the owner', false);
exception when insufficient_privilege then perform pg_temp.check('the audit log cannot be deleted, even by the owner', true); end $$;

-- ── Publish limit for unverified organizations ──
insert into ids select 'district', id::text from public.districts where slug = 'jabi';
-- Every listing gets 5 photos, the least needed to publish (migration 38).
create or replace function pg_temp.photos(s text) returns void language sql security definer as $$
  insert into public.property_images (property_id, url, position)
  select p.id, 'https://example.com/' || gen_random_uuid() || '.jpg', g from public.properties p, generate_series(1, 5) g where p.slug = s
$$;
create or replace function pg_temp.listing(org text, slug text, st text) returns void language sql as $$
  insert into public.properties (organization_id, district_id, slug, title, listing_type, category, property_type, price, rent_period, status)
  values (pg_temp.id(org), (select v::smallint from ids where k = 'district'), slug, 'Onboarding test listing ' || slug, 'rent', 'residential', 'apartment', 1000000, 'year', 'draft');
  select pg_temp.photos(slug);
  update public.properties p set status = st::public.listing_status where p.slug = $2 and st <> 'draft'
$$;
grant execute on function pg_temp.listing(text, text, text), pg_temp.photos(text) to authenticated;

set role authenticated;
select pg_temp.as_user('e3000000-0000-4000-a000-0000000000e3');
with u as (update public.onboarding_settings set unverified_listing_limit = 100 where id returning 1)
select pg_temp.check('only the OCHWORLD team changes the limit', (select count(*) from u) = 0);
select pg_temp.as_user('e4000000-0000-4000-a000-0000000000e4');
update public.onboarding_settings set unverified_listing_limit = 2 where id;

select pg_temp.as_user('e2000000-0000-4000-a000-0000000000e2');
select pg_temp.listing('A', 'onb-a-1', 'published');
select pg_temp.listing('A', 'onb-a-2', 'published');
select pg_temp.check('an unverified agency publishes up to the limit',
  (select published_count from public.my_onboarding() where organization_id = pg_temp.id('A')) = 2);
do $$ begin
  perform pg_temp.listing('A', 'onb-a-3', 'published');
  perform pg_temp.check('publishing past the limit is refused', false);
exception when sqlstate 'OCH01' then perform pg_temp.check('publishing past the limit is refused', true); end $$;
select pg_temp.listing('A', 'onb-a-4', 'draft');
select pg_temp.check('drafts are not limited', exists (select 1 from public.properties where slug = 'onb-a-4'));
do $$ begin
  update public.properties set status = 'published' where slug = 'onb-a-4';
  perform pg_temp.check('publishing a draft past the limit is refused', false);
exception when sqlstate 'OCH01' then perform pg_temp.check('publishing a draft past the limit is refused', true); end $$;
do $$ begin
  perform public.bulk_set_listing_status(array[(select id from public.properties where slug = 'onb-a-4')], 'published');
  perform pg_temp.check('bulk publishing respects the limit', false);
exception when sqlstate 'OCH01' then perform pg_temp.check('bulk publishing respects the limit', true); end $$;
do $$ begin
  perform public.set_publish_limit_exempt(pg_temp.id('A'), true);
  perform pg_temp.check('members cannot lift their own limit', false);
exception when insufficient_privilege then perform pg_temp.check('members cannot lift their own limit', true); end $$;

select pg_temp.as_user('e4000000-0000-4000-a000-0000000000e4');
select public.set_publish_limit_exempt(pg_temp.id('A'), true);
select pg_temp.as_user('e2000000-0000-4000-a000-0000000000e2');
update public.properties set status = 'published' where slug = 'onb-a-4';
select pg_temp.check('an exempt agency publishes freely',
  (select status::text from public.properties where slug = 'onb-a-4') = 'published');

select pg_temp.as_user('e1000000-0000-4000-a000-0000000000e1');
select pg_temp.listing('L', 'onb-l-1', 'published');
select pg_temp.listing('L', 'onb-l-2', 'published');
select pg_temp.listing('L', 'onb-l-3', 'published');
select pg_temp.check('a verified landlord publishes past the limit',
  (select published_count from public.my_onboarding() where organization_id = pg_temp.id('L')) = 3);
reset role;

-- ── What the public sees ──
set role anon;
select pg_temp.as_user('');
select pg_temp.check('guests can see whether an organization is verified',
  (select verification_status::text from public.organizations where id = pg_temp.id('L')) = 'approved');
do $$ begin
  perform address from public.organizations limit 1;
  perform pg_temp.check('guests cannot read addresses', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot read addresses', true); end $$;
do $$ begin
  perform 1 from public.verification_requests limit 1;
  perform pg_temp.check('guests cannot read verification requests', false);
exception when insufficient_privilege then perform pg_temp.check('guests cannot read verification requests', true); end $$;
reset role;

rollback;
