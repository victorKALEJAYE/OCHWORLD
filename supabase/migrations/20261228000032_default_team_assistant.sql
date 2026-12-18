-- Migration 32: a default "OCHWORLD team" assistant (owner, 18 Dec 2026: "just make it available for now").
--
-- Inspection times only show when an active property assistant is free. The live site
-- had none, so every day showed as unavailable. This adds one shared team assistant,
-- covering every area, Monday to Saturday 09:00-17:00, on the site's phone number.
-- Only added when no active assistant exists, so it never duplicates real staff.
-- The team can rename, change hours, or switch it off under Operations -> Settings.
-- It takes one inspection at a time; add real assistants for more.

insert into public.inspection_assistants (name, phone, work_days, starts_at, ends_at, is_active)
select 'OCHWORLD team', '07050308648', '{1,2,3,4,5,6}', '09:00', '17:00', true
where not exists (select 1 from public.inspection_assistants where is_active);
