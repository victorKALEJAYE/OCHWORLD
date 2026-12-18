-- Migration 35: video call link for virtual inspections (owner, 18 Dec 2026).
--
-- A virtual inspection is a live video call. The OCHWORLD team or the
-- booking's property assistant pastes a call link (Google Meet, Zoom,
-- WhatsApp and so on); the customer sees "Join video call" on the booking and
-- the link is emailed to them (notification outbox). Without a link, the
-- assistant WhatsApp video calls the customer's number at the booked time.
--
-- Only set_inspection_video_link() writes the column: bookings stay closed to
-- direct writes (migration 13). It can be read by whoever can already read the
-- booking (the customer, its assistant, area assistants and the team); the
-- listing's organization never reads booking rows (migration 25).
-- Safe to run twice.

alter table public.inspection_bookings
  add column if not exists video_link text
    check (char_length(video_link) between 12 and 500 and video_link ~ '^https://[^[:space:]<>"]+$');

create or replace function public.set_inspection_video_link(p_booking uuid, p_link text)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  b public.inspection_bookings;
  t public.inspection_types;
  link text := nullif(btrim(coalesce(p_link, '')), '');
  title text;
  starts text;
begin
  select * into b from public.inspection_bookings where id = p_booking for update;
  if not found or not public.can_handle_transport(b.id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into t from public.inspection_types where id = b.inspection_type_id;
  if t.mode is distinct from 'virtual' then
    raise exception 'not_virtual' using errcode = 'P0001';
  end if;
  if b.status not in ('held', 'confirmed') or b.ends_at <= now() then
    raise exception 'cannot_change' using errcode = 'P0001';
  end if;
  if link is not null and (char_length(link) not between 12 and 500 or link !~ '^https://[^[:space:]<>"]+$') then
    raise exception 'bad_link' using errcode = '22023';
  end if;
  if link is not distinct from b.video_link then
    return;
  end if;

  update public.inspection_bookings set video_link = link, updated_at = now() where id = b.id;
  insert into public.inspection_booking_events (booking_id, actor_id, event, details)
  values (b.id, (select auth.uid()), 'video_link', jsonb_build_object('set', link is not null));

  if link is not null then
    select p.title into title from public.properties p where p.id = b.property_id;
    starts := public.notification_when(b.starts_at);
    perform public.notify(
      b.customer_id, 'inspection_video', 'Your video call link',
      left(format('Join your virtual inspection of %s, %s, with this link: %s',
        coalesce(title, 'the property'), starts, link), 500),
      '/dashboard/inspections/' || b.id, 'inspection', b.id);
  end if;
end;
$$;

revoke all on function public.set_inspection_video_link(uuid, text) from public, anon;
grant execute on function public.set_inspection_video_link(uuid, text) to authenticated;
