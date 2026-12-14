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
