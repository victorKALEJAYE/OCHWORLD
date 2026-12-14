-- Preferences and search outcomes (migration 20261215000019).
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

insert into auth.users (id, email) values
  ('a0000000-0000-4000-a000-00000000000a', 'one@example.com'),
  ('b0000000-0000-4000-a000-00000000000b', 'two@example.com'),
  ('d0000000-0000-4000-a000-00000000000d', 'admin@example.com');
insert into public.platform_admins (user_id) values ('d0000000-0000-4000-a000-00000000000d');

-- User one saves the Jabi flat and enquires about the Maitama duplex.
insert into public.saved_properties (user_id, property_id)
select 'a0000000-0000-4000-a000-00000000000a', id from public.properties where slug = 'test-2-bed-apartment-jabi';
set role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-a000-00000000000a', false);
insert into public.enquiries (property_id, name, email, message)
select id, 'One', 'one@example.com', 'Can I view this week?' from public.properties where slug = 'test-5-bed-detached-duplex-maitama';

-- Preferences
select pg_temp.check('refresh builds aggregates from the user''s own saves and enquiries',
  (select (districts ? 'jabi') and (districts ? 'maitama') and log_price is not null and signal_weight > 2
   from public.refresh_my_preferences()));
select pg_temp.check('an enquiry counts more than a save',
  (select (districts->>'maitama')::numeric > (districts->>'jabi')::numeric from public.user_preferences));
select pg_temp.check('users read their own row', (select count(*) from public.user_preferences) = 1);
do $$ begin
  update public.user_preferences set districts = '{"asokoro": 99}';
  perform pg_temp.check('users cannot write aggregates directly', false);
exception when insufficient_privilege then perform pg_temp.check('users cannot write aggregates directly', true); end $$;
do $$ begin
  insert into public.user_preferences (user_id) values ('b0000000-0000-4000-a000-00000000000b');
  perform pg_temp.check('nobody inserts preference rows directly', false);
exception when insufficient_privilege then perform pg_temp.check('nobody inserts preference rows directly', true); end $$;

select public.reset_my_preferences();
select pg_temp.check('reset empties the profile', (select districts = '{}' and signal_weight = 0 and reset_at is not null from public.user_preferences));
select pg_temp.check('after a reset, earlier actions are not learned again',
  (select districts = '{}' from public.refresh_my_preferences()));

select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-a000-00000000000b', false);
select pg_temp.check('another user cannot see the first user''s preferences', (select count(*) from public.user_preferences) = 0);
select pg_temp.check('a user with no actions gets an empty profile', (select signal_weight = 0 from public.refresh_my_preferences()));
reset role;

set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform public.refresh_my_preferences();
  perform pg_temp.check('guests have no server profile', false);
exception when insufficient_privilege then perform pg_temp.check('guests have no server profile', true); end $$;
do $$ declare n int; begin
  select count(*) into n from public.user_preferences;
  perform pg_temp.check('guests cannot read preferences', n = 0);
exception when insufficient_privilege then perform pg_temp.check('guests cannot read preferences', true); end $$;

-- Search outcomes
insert into public.search_events (action, position, sort, filters, ranking_version)
values ('click', 3, 'best', '{"listing":"rent","district":"jabi","has_text":false}', 1);
select pg_temp.check('guests record a search outcome', true);
do $$ begin
  insert into public.search_events (action, position, sort, filters) values ('click', 1, 'best', '{"q":"my words"}');
  perform pg_temp.check('typed text is refused', false);
exception when check_violation then perform pg_temp.check('typed text is refused', true); end $$;
do $$ begin
  insert into public.search_events (action, position, sort, filters) values ('view', 1, 'best', '{}');
  perform pg_temp.check('unknown actions are refused', false);
exception when check_violation then perform pg_temp.check('unknown actions are refused', true); end $$;
do $$ begin
  insert into public.search_events (action, position, sort, filters, created_at) values ('click', 1, 'best', '{}', now() - interval '1 day');
  perform pg_temp.check('the time cannot be back-dated', false);
exception when insufficient_privilege then perform pg_temp.check('the time cannot be back-dated', true); end $$;
do $$ declare n int; begin
  select count(*) into n from public.search_events;
  perform pg_temp.check('guests cannot read search outcomes', n = 0);
exception when insufficient_privilege then perform pg_temp.check('guests cannot read search outcomes', true); end $$;

-- Ranking signals
select pg_temp.check('ranking_signals returns published listings only',
  (select count(*) from public.ranking_signals(array(select id from public.properties)))
  = (select count(*) from public.properties where status = 'published'));
select pg_temp.check('discovery_candidates still works on top of it',
  (select count(*) from public.discovery_candidates()) = (select count(*) from public.properties where status = 'published'));
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-a000-00000000000a', false);
select pg_temp.check('ordinary users cannot read search outcomes', (select count(*) from public.search_events) = 0);
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-a000-00000000000d', false);
select pg_temp.check('admins read search outcomes', (select count(*) from public.search_events) = 1);
select pg_temp.check('the seen-penalty setting defaults to 0.7', (select seen_multiplier = 0.70 from public.ranking_settings));
reset role;

rollback;
