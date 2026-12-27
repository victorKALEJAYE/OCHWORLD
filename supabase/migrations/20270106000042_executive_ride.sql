-- Migration 42: the Executive ride (owner, 28 Dec 2026).
--
-- A fourth ride, after Comfort. Like Keke Napep it starts switched off with no
-- price: the super admin sets the price and turns it on at /dashboard/transport.
-- Safe to run twice.
insert into public.transport_categories (name, description, seats, price_naira, is_active, sort_order, vehicle)
select 'Executive', 'Executive car, up to 4 people', 4, 0, false, 4, 'car'
where not exists (select 1 from public.transport_categories where lower(name) = 'executive');
