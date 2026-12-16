-- Migration 30: the owner asked (16 Dec 2026) to drop "Title searches" from
-- the Land and Title Matters summary on /legal-services. Changes the text only
-- while it still reads as migration 9 wrote it, so a later edit by the team is
-- never overwritten. Safe to run twice.

update public.legal_services
set summary = 'C of O processing, regularisation and Minister''s consent for land in the FCT.'
where summary = 'Title searches, C of O processing, regularisation and Minister''s consent for land in the FCT.';
