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
