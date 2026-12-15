-- Migration 28: listing details from the owner's 15 Dec 2026 property page
-- design. All optional, filled in by the listing's agency and shown as what
-- the agency states; nothing here means OCHWORLD has checked it.
--
-- * title_document: the title the agency says the property has (C of O, ...).
-- * land_size_sqm: the plot, separate from the floor area in area_sqm.
-- * completion_percent and development_note: for homes still being built
--   ("Development status: 89% complete, finishing works left").
-- Same row and column rules as the rest of properties (migrations 2-4, 26):
-- public reads of published listings, writes by the listing's organization.
-- Safe to run twice.

alter table public.properties
  add column if not exists title_document text
    check (title_document in ('c_of_o', 'r_of_o', 'deed_of_assignment', 'governors_consent', 'allocation_letter', 'other')),
  add column if not exists land_size_sqm integer check (land_size_sqm > 0 and land_size_sqm <= 10000000),
  add column if not exists completion_percent smallint check (completion_percent between 0 and 100),
  add column if not exists development_note text check (char_length(development_note) <= 200);
