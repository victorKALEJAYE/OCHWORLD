-- Migration 14: book inspections without online payment (while Paystack is
-- being set up). When online_payment_required is off (the default), a
-- customer confirms their held time and pays the OCHWORLD team directly; the
-- team marks it paid in Operations. Turn it on once Paystack is live.
-- Safe to run twice.

alter table public.inspection_settings
  add column if not exists online_payment_required boolean not null default false;

-- Customer: confirm a held time without paying online (only when allowed).
create or replace function public.confirm_inspection_pay_later(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare b public.inspection_bookings;
begin
  perform public.inspection_lock();
  perform public.release_expired_inspection_holds();
  select * into b from public.inspection_bookings where id = p_booking and customer_id = auth.uid() for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.status <> 'held' then raise exception 'hold_expired' using errcode = 'P0001'; end if;
  if (select online_payment_required from public.inspection_settings where id) and b.total_price > 0 then
    raise exception 'payment_required' using errcode = 'P0001';
  end if;
  update public.inspection_reservations set expires_at = null where booking_id = b.id and is_active;
  update public.inspection_bookings set status = 'confirmed', hold_expires_at = null where id = b.id;
end $$;

-- Operations: record a payment taken directly (cash, transfer).
create or replace function public.mark_inspection_paid_offline(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.inspection_bookings set payment_status = 'paid', needs_attention = null
  where id = p_booking and payment_status in ('unpaid', 'pending') and status in ('confirmed', 'completed', 'no_show');
  if not found then raise exception 'cannot_change' using errcode = 'P0001'; end if;
end $$;

revoke all on function public.confirm_inspection_pay_later(uuid) from public, anon;
grant execute on function public.confirm_inspection_pay_later(uuid) to authenticated;
revoke all on function public.mark_inspection_paid_offline(uuid) from public, anon;
grant execute on function public.mark_inspection_paid_offline(uuid) to authenticated;
