-- Migration 26: agents per listing (proposal §9, Phase 12).
--
-- Owner's choices (14 Dec 2026):
-- * Each organization chooses: organizations.restrict_agents_to_assigned,
--   off by default, so nothing changes until an owner turns it on.
-- * When it is on, an agent works only on listings assigned to them
--   (property_agents) or that they created: they see and edit those, their
--   photos and their enquiries, and are notified only of those enquiries.
--   Owners and admins still see everything.
-- * Agents may request ads for listings they work on; owners and admins pay
--   (begin_ad_payment is unchanged) and OCHWORLD still reviews.
-- Published listings stay public to everyone, as before: the restriction is
-- about working on a listing, not about seeing the public page.
-- Safe to run twice.

alter table public.organizations
  add column if not exists restrict_agents_to_assigned boolean not null default false;
grant select (restrict_agents_to_assigned) on public.organizations to authenticated;
grant update (restrict_agents_to_assigned) on public.organizations to authenticated;

-- Who created a listing, set by the database (never by the form).
alter table public.properties
  add column if not exists created_by uuid references auth.users (id) on delete set null;

create or replace function public.properties_set_created_by()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
  else
    new.created_by := old.created_by;
  end if;
  return new;
end $$;
drop trigger if exists properties_set_created_by on public.properties;
create trigger properties_set_created_by before insert or update on public.properties
  for each row execute function public.properties_set_created_by();

create table if not exists public.property_agents (
  property_id uuid not null references public.properties (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  assigned_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (property_id, user_id)
);
create index if not exists property_agents_user_idx on public.property_agents (user_id, organization_id);

-- The organization comes from the listing, and the person must belong to it.
create or replace function public.property_agents_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select p.organization_id into new.organization_id from public.properties p where p.id = new.property_id;
  if new.organization_id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.organization_members m
                 where m.organization_id = new.organization_id and m.user_id = new.user_id) then
    raise exception 'not_a_member' using errcode = '23514';
  end if;
  new.assigned_by := (select auth.uid());
  return new;
end $$;
drop trigger if exists property_agents_check on public.property_agents;
create trigger property_agents_check before insert or update on public.property_agents
  for each row execute function public.property_agents_check();

-- Someone leaving an organization loses its assignments.
create or replace function public.property_agents_on_leave()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.property_agents where organization_id = old.organization_id and user_id = old.user_id;
  return old;
end $$;
drop trigger if exists organization_members_clear_assignments on public.organization_members;
create trigger organization_members_clear_assignments after delete on public.organization_members
  for each row execute function public.property_agents_on_leave();

-- ───────────────────────────── The rule ─────────────────────────────

-- May the signed-in person work on this listing (or, with no listing, on the
-- organization's shared items)? Team, owners and admins: always. Agents: when
-- the organization doesn't restrict them, or the listing is assigned to them
-- or was created by them.
create or replace function public.can_work_on_listing(p_org uuid, p_property uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin()
    or public.has_org_role(p_org, '{owner,admin}')
    or (
      public.is_org_member(p_org)
      and (
        not coalesce((select o.restrict_agents_to_assigned from public.organizations o where o.id = p_org), false)
        or (p_property is not null and (
          exists (select 1 from public.property_agents pa where pa.property_id = p_property and pa.user_id = (select auth.uid()))
          or exists (select 1 from public.properties p where p.id = p_property and p.created_by = (select auth.uid()))
        ))
      )
    )
$$;

-- For dashboard lists: null when the person works on every listing of the
-- organization, else the ids they work on.
create or replace function public.my_listing_ids(p_org uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select case
    when public.can_work_on_listing(p_org, null) then null
    else coalesce(array(
      select p.id from public.properties p
      where p.organization_id = p_org
        and (p.created_by = (select auth.uid())
             or exists (select 1 from public.property_agents pa where pa.property_id = p.id and pa.user_id = (select auth.uid())))
    ), '{}')
  end
$$;

-- Same name and signature as migration 3, used by photo policies and the media functions.
create or replace function public.can_manage_property(property uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.properties p
    where p.id = property and public.can_work_on_listing(p.organization_id, p.id)
  );
$$;

-- ───────────────────────────── Policies ─────────────────────────────

drop policy if exists "Members see all their organization's listings" on public.properties;
create policy "Members see all their organization's listings"
  on public.properties for select to authenticated
  using (public.can_work_on_listing(organization_id, id) or created_by = (select auth.uid()));

drop policy if exists "Members edit their organization's listings" on public.properties;
create policy "Members edit their organization's listings"
  on public.properties for update to authenticated
  using (public.can_work_on_listing(organization_id, id))
  with check (public.is_org_member(organization_id) or public.is_platform_admin());

drop policy if exists "Organizations read their enquiries; senders read their own" on public.enquiries;
create policy "Organizations read their enquiries; senders read their own"
  on public.enquiries for select to authenticated
  using (
    public.can_work_on_listing(organization_id, property_id)
    or sender_user_id = (select auth.uid())
  );

drop policy if exists "Members update enquiry status" on public.enquiries;
create policy "Members update enquiry status"
  on public.enquiries for update to authenticated
  using (public.can_work_on_listing(organization_id, property_id))
  with check (public.can_work_on_listing(organization_id, property_id));

alter table public.property_agents enable row level security;
drop policy if exists "Members see assignments" on public.property_agents;
create policy "Members see assignments" on public.property_agents for select to authenticated
  using (public.is_org_member(organization_id) or public.is_platform_admin());
drop policy if exists "Owners and admins assign" on public.property_agents;
create policy "Owners and admins assign" on public.property_agents for insert to authenticated
  with check (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());
drop policy if exists "Owners and admins unassign" on public.property_agents;
create policy "Owners and admins unassign" on public.property_agents for delete to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}') or public.is_platform_admin());
revoke all on public.property_agents from anon, authenticated;
grant select, insert, delete on public.property_agents to authenticated;
grant all on public.property_agents to service_role;

-- ───────────────────────────── Enquiry notices ─────────────────────────────

-- Owners and admins, plus the agents who work on the listing.
create or replace function public.notify_new_enquiry()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  title text;
  restricted boolean;
  r record;
begin
  select p.title into title from public.properties p where p.id = new.property_id;
  select o.restrict_agents_to_assigned into restricted from public.organizations o where o.id = new.organization_id;
  for r in
    select m.user_id from public.organization_members m
    where m.organization_id = new.organization_id
      and (m.role in ('owner', 'admin') or not coalesce(restricted, false)
           or exists (select 1 from public.property_agents pa where pa.property_id = new.property_id and pa.user_id = m.user_id)
           or exists (select 1 from public.properties p where p.id = new.property_id and p.created_by = m.user_id))
  loop
    perform public.notify(r.user_id, 'enquiry', 'New enquiry',
      'About ' || coalesce(title, 'one of your listings') || '. Open OCHWORLD to read and reply.', '/dashboard/enquiries',
      'enquiry', new.id, true);
  end loop;
  return new;
end $$;

-- ───────────────────────────── Ads ─────────────────────────────

-- As migration 21, except agents may request ads for listings they work on.
create or replace function public.create_ad_campaign(p_property uuid, p_package uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  prop public.properties;
  pkg public.ad_packages;
  org public.organizations;
  new_id uuid;
begin
  select * into prop from public.properties where id = p_property;
  if prop.id is null or not public.is_org_member(prop.organization_id) or not public.can_work_on_listing(prop.organization_id, prop.id) then
    raise exception 'Only your organization''s team can promote this listing' using errcode = '42501';
  end if;
  if prop.status <> 'published' then
    raise exception 'listing_not_published' using errcode = '55000';
  end if;
  if not public.organization_is_verified(prop.organization_id) then
    raise exception 'not_verified' using errcode = '55000';
  end if;
  select * into pkg from public.ad_packages where id = p_package;
  select * into org from public.organizations where id = prop.organization_id;
  if pkg.id is null or not pkg.is_active
     or not exists (select 1 from public.ad_placements pl where pl.key = pkg.placement and pl.is_active)
     or not (org.type = any (pkg.organization_types)) then
    raise exception 'package_unavailable' using errcode = '22023';
  end if;
  if exists (select 1 from public.ad_campaigns c where c.property_id = p_property and c.placement = pkg.placement
             and c.status in ('pending_review', 'approved', 'active', 'paused')
             and (c.ends_at is null or c.ends_at > now())) then
    raise exception 'already_promoted' using errcode = '23505';
  end if;
  update public.ad_campaigns c set status = 'ended', updated_at = now()
  where c.property_id = p_property and c.placement = pkg.placement
    and c.status in ('active', 'paused') and c.ends_at <= now();

  insert into public.ad_campaigns
    (organization_id, property_id, package_id, placement, days, price_naira, impressions_cap, created_by)
  values
    (prop.organization_id, prop.id, pkg.id, pkg.placement, pkg.days, pkg.price_naira, pkg.impressions_cap, (select auth.uid()))
  returning id into new_id;
  return new_id;
end;
$$;

-- Owners and admins cancel any request; an agent can withdraw their own before it is approved.
create or replace function public.cancel_ad_campaign(p_campaign uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare c public.ad_campaigns;
begin
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null or not (
       public.has_org_role(c.organization_id, '{owner,admin}')
       or (c.created_by = (select auth.uid()) and c.status = 'pending_review' and public.is_org_member(c.organization_id))) then
    raise exception 'Campaign not found' using errcode = '42501';
  end if;
  if c.status not in ('pending_review', 'approved') then
    raise exception 'cannot_cancel' using errcode = '55000';
  end if;
  update public.ad_campaigns set status = 'cancelled', updated_at = now() where id = c.id;
end;
$$;

-- Agents see the campaigns they requested (results included); owners and admins see all.
drop policy if exists "Agents read campaigns they requested" on public.ad_campaigns;
create policy "Agents read campaigns they requested" on public.ad_campaigns for select to authenticated
  using (created_by = (select auth.uid()) and public.is_org_member(organization_id));

-- The agent who asked also hears the outcome (owners and admins already do, migration 23).
create or replace function public.notify_ad_requester()
returns trigger language plpgsql security definer set search_path = public as $$
declare title text;
begin
  if new.created_by is null or public.has_org_role_of(new.organization_id, new.created_by, '{owner,admin}') then return new; end if;
  if new.status is distinct from old.status and new.status in ('approved', 'rejected', 'active') then
    select p.title into title from public.properties p where p.id = new.property_id;
    perform public.notify(new.created_by, 'ad_' || new.status::text,
      case new.status when 'approved' then 'Ad approved: waiting for payment'
                      when 'rejected' then 'Ad not approved'
                      else 'Ad is live' end,
      coalesce(title, 'Your listing') || case new.status
        when 'approved' then '. Your organization''s owner or admin can pay for it on the Ads page.'
        when 'rejected' then ': ' || coalesce(new.rejection_reason, 'see the Ads page') || '.'
        else ' now shows in Sponsored spots.' end,
      '/dashboard/ads', 'ad_campaign', new.id, true);
  end if;
  return new;
end $$;

create or replace function public.has_org_role_of(p_org uuid, p_user uuid, p_roles public.org_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organization_members m
                 where m.organization_id = p_org and m.user_id = p_user and m.role = any (p_roles))
$$;

drop trigger if exists ad_campaign_notify_requester on public.ad_campaigns;
create trigger ad_campaign_notify_requester after update on public.ad_campaigns
  for each row execute function public.notify_ad_requester();

-- ───────────────────────────── Grants ─────────────────────────────

revoke all on function public.can_work_on_listing(uuid, uuid) from public, anon;
grant execute on function public.can_work_on_listing(uuid, uuid) to authenticated;
revoke all on function public.my_listing_ids(uuid) from public, anon;
grant execute on function public.my_listing_ids(uuid) to authenticated;
revoke all on function public.has_org_role_of(uuid, uuid, public.org_role[]) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.properties_set_created_by()', 'public.property_agents_check()', 'public.property_agents_on_leave()',
    'public.notify_new_enquiry()', 'public.notify_ad_requester()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
