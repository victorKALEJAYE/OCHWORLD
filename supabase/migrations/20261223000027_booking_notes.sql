-- Migration 27: a customer's note on an inspection booking (Phase 13, the
-- 3-step booking from the owner's 15 Dec 2026 designs: "Special request").
--
-- * The customer adds or changes it while the booking is held or confirmed and
--   still in the future. Nobody else writes it.
-- * It is part of the booking row, so it is read by exactly those who read the
--   booking today: the customer, the OCHWORLD team and the property assistants
--   (migrations 13, 24, 25). The listing's organization does not see it:
--   organization_inspections() has no such column.
-- Safe to run twice.

alter table public.inspection_bookings
  add column if not exists customer_note text check (char_length(customer_note) <= 500);

create or replace function public.set_inspection_note(p_booking uuid, p_note text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare b public.inspection_bookings;
begin
  select * into b from public.inspection_bookings where id = p_booking for update;
  if b.id is null or b.customer_id is distinct from (select auth.uid()) then
    raise exception 'Booking not found' using errcode = '42501';
  end if;
  if b.status not in ('held', 'confirmed') or b.starts_at <= now() then
    raise exception 'cannot_change' using errcode = '55000';
  end if;
  update public.inspection_bookings
  set customer_note = nullif(btrim(left(p_note, 500)), ''), updated_at = now()
  where id = b.id;
end;
$$;

revoke all on function public.set_inspection_note(uuid, text) from public, anon;
grant execute on function public.set_inspection_note(uuid, text) to authenticated;
