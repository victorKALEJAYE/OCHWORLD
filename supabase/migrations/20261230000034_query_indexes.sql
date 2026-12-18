-- Query indexes (owner's brief, 18 Dec 2026, Phase 5). Small tables today;
-- these keep the busiest reads quick as listings and bookings grow.
-- Safe to run twice.

-- SnapMap loads pins for the part of the map on screen (Phase 2): published
-- listings with a public point inside a latitude/longitude box, newest first.
create index if not exists properties_map_bounds_idx
  on public.properties (map_lat, map_lng)
  where status = 'published' and map_lat is not null and map_lng is not null;

-- "Newest" rows and the default search order across every listing type
-- (properties_search_idx only helps once a listing type is chosen).
create index if not exists properties_published_newest_idx
  on public.properties (published_at desc)
  where status = 'published';

-- release_expired_inspection_holds() runs before every hold, payment and
-- change; it only looks at live holds, so index just those.
create index if not exists inspection_bookings_live_holds_idx
  on public.inspection_bookings (hold_expires_at)
  where status = 'held';

-- Replaced by properties_map_bounds_idx (it only narrowed by status).
drop index if exists public.properties_map_point_idx;
