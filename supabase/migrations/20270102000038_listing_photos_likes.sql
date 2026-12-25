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
