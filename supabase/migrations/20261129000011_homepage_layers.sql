-- ============================================================================
-- Homepage layers (29 Nov 2026): hot deals, short-lets, premium partners and
-- property-support services
-- ============================================================================
-- Safe to run more than once.

-- 1. Short-lets: rent can now be priced per night ("day").
alter type public.rent_period add value if not exists 'day';

-- 2. Hot deals: a short offer label on a listing ("No agency fee", "10% off",
--    "Payment plan"). Like `is_featured`, only the OCHWORLD team sets it, so a
--    deal on the homepage is something we have checked (and can sell later).
alter table public.properties
  add column if not exists deal_label text check (char_length(deal_label) between 3 and 40);

create index if not exists properties_deals_idx on public.properties (published_at desc)
  where deal_label is not null and status = 'published';

create or replace function public.properties_guard_featured()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Featured placement and deal labels are set by platform admins only. For
  -- anyone else they are silently kept as they were (or cleared on insert).
  if (select auth.uid()) is not null and not public.is_platform_admin() then
    if tg_op = 'INSERT' then
      new.is_featured := false;
      new.deal_label := null;
    else
      new.is_featured := old.is_featured;
      new.deal_label := old.deal_label;
    end if;
  end if;
  return new;
end;
$$;

-- 3. Premium partners: organizations the OCHWORLD team shows on the homepage.
--    Members cannot set it (it is not in their update grant).
alter table public.organizations
  add column if not exists is_premium_partner boolean not null default false;
grant select (is_premium_partner) on public.organizations to anon, authenticated;

-- 4. Property-support services live in the same catalogue as legal services,
--    with a kind, so each gets its own page and request form.
alter table public.legal_services
  add column if not exists kind text not null default 'legal' check (kind in ('legal', 'property'));

insert into public.legal_services (slug, title, icon, summary, description, covers, reasons, position, kind) values
(
  'mortgage-assistance', 'Mortgage Assistance', 'handshake',
  'Get help comparing mortgage options and preparing your application for a home in Abuja.',
  'Buying with a mortgage in Nigeria means choosing between banks, mortgage banks and the National Housing Fund, and gathering a lot of paperwork. We connect you with a mortgage adviser who explains your options and helps you prepare a strong application.',
  array[
    'An explanation of the mortgage options open to you',
    'What you can afford, based on your income and deposit',
    'The documents lenders ask for, and help gathering them',
    'Checks that the property can be used as security for a loan'
  ],
  array[
    'You want to buy but cannot pay the full price at once',
    'You are not sure which lender or scheme suits you',
    'Your application was turned down and you want to know why'
  ],
  70, 'property'
),
(
  'property-inspection', 'Property Inspection', 'shield',
  'Have a property inspected before you pay, so you know its true condition.',
  'Photos can hide cracks, leaks and poor finishing. An inspector visits the property, checks the structure, roof, plumbing, electrics and surroundings, and gives you a written report with photos before you commit.',
  array[
    'A visit to the property at a time that suits you',
    'Checks of structure, roof, plumbing, electrics and drainage',
    'Confirmation that the property matches the listing',
    'A written report with photos'
  ],
  array[
    'You cannot visit the property yourself, for example from abroad',
    'You are about to pay rent or a deposit',
    'You are buying an older or uncompleted building'
  ],
  80, 'property'
),
(
  'property-management', 'Property Management', 'building',
  'Let a professional find tenants, collect rent and look after your property.',
  'Managing a property takes time: finding reliable tenants, collecting rent, handling repairs and keeping records. A property manager does this for you and reports back regularly.',
  array[
    'Finding and checking tenants',
    'Rent collection and reminders',
    'Repairs and maintenance',
    'Regular reports to the owner'
  ],
  array[
    'You own a property but live outside Abuja or abroad',
    'You are tired of chasing rent',
    'You own several units and need them looked after'
  ],
  90, 'property'
)
on conflict (slug) do nothing;

-- 5. Sample data only: give three clearly labelled sample listings a deal label
--    so the Hot deals section can be seen before real deals exist. Real
--    listings are never touched.
update public.properties set deal_label = 'No agency fee'
  where slug = 'sample-3-bed-bungalow-lokogoma' and deal_label is null;
update public.properties set deal_label = 'Payment plan available'
  where slug = 'sample-4-bed-terrace-gwarinpa' and deal_label is null;
update public.properties set deal_label = 'Price reduced'
  where slug = 'sample-2-bed-apartment-jabi' and deal_label is null;
