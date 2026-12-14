-- Search foundation (migration 20261214000017), using the seed listings.
-- See supabase/tests/README.md. Runs in a transaction and rolls back.
\set ON_ERROR_STOP 0
begin;

create or replace function pg_temp.check(name text, ok boolean) returns void language plpgsql as
$$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;

select pg_temp.check('search indexes exist',
  (select count(*) from pg_indexes where indexname in
     ('properties_search_document_idx', 'properties_title_trgm_idx', 'districts_name_trgm_idx')) = 3);
select pg_temp.check('the search document is filled from title, address and description',
  (select search_document @@ to_tsquery('simple', 'staff') from public.properties
    where slug = 'test-5-bed-detached-duplex-maitama'));

set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.check('a guest finds a listing by a word prefix ("serv")',
  exists (select 1 from public.search_suggest('serv') where slug = 'test-3-bed-serviced-apartment-wuse-ii'));
select pg_temp.check('a misspelt title still matches ("bungalo" is a draft, "terace" finds the terrace)',
  exists (select 1 from public.search_suggest('terace') where slug = 'test-4-bed-terrace-gwarinpa'));
select pg_temp.check('drafts never appear in suggestions',
  not exists (select 1 from public.search_suggest('bungalow') where slug like '%draft%'));
select pg_temp.check('a title that starts with the text comes first',
  (select slug from public.search_suggest('open-plan office') limit 1) = 'test-open-plan-office-cbd');
select pg_temp.check('suggestions include the area name',
  (select district from public.search_suggest('open-plan office') limit 1) = 'Central Business District');
select pg_temp.check('one letter returns nothing', (select count(*) from public.search_suggest('a')) = 0);
select pg_temp.check('empty and null input return nothing',
  (select count(*) from public.search_suggest('')) = 0 and (select count(*) from public.search_suggest(null)) = 0);
select pg_temp.check('symbols cannot break the query',
  (select count(*) from public.search_suggest($q$'); drop table x; -- & | ! :*$q$)) >= 0);
select pg_temp.check('the limit is capped at 10', (select count(*) from public.search_suggest('test', 50)) <= 10);
select pg_temp.check('the default limit is 5', (select count(*) from public.search_suggest('test')) <= 5);
reset role;

rollback;
