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
