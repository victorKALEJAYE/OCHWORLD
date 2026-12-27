-- Migration 43: starting prices for Keke Napep, Executive and extra homes.
--
-- Owner, 28 Dec 2026: "just set it yourself now and when we launch the super
-- admin will set". Fills in only what nobody has priced yet, so a price the
-- super admin saved is never replaced. They change these on Transport and in
-- Operations > Settings.
-- Safe to run twice.
update public.transport_categories set price_naira = 5000, is_active = true
where name = 'Keke Napep' and price_naira = 0 and not is_active;

update public.transport_categories set price_naira = 9000, is_active = true
where name = 'Executive' and price_naira = 0 and not is_active;

-- Each extra home on the same trip adds this amount; the ride is charged once.
update public.inspection_settings set extra_homes_pricing = 'extra_fee', extra_home_price = 5000
where extra_homes_pricing = 'off' and extra_home_price = 0;
