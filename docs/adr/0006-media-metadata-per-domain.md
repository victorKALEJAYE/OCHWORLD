# 0006. Media metadata in domain tables; direct-to-storage uploads

**Status:** Accepted (14 Dec 2026; built in Phase 5, 14 Dec 2026: migration 20, `server/media`, `client/media`)

## Context
Many file types (listing photos, logos, verification documents, inspection evidence) belong to different tenants and have different visibility. Uploads must be secure, fast on Nigerian mobile networks, and cheap.

## Decision
- Files live in Supabase Storage, and metadata lives in each domain's own table (`property_images`, `verification_documents`, `inspection_evidence`…), all with the same standard columns.
- Shared behaviour lives in `server/media` (upload intents, validation, signed URLs, cleanup) and in SQL helpers.
- Public and private buckets are separate.
- The first path segment is the id that the storage policy checks.

Upload flow:
1. The server checks permission and issues a short-lived signed upload URL.
2. The browser resizes the image and creates WebP derivatives, then uploads directly.
3. The server finalises the upload.
4. Cleanup and retention run as cron jobs.

## Alternatives
- **One polymorphic `files` table.** Loses foreign keys, and makes every policy conditional.
- **Uploading through the app server.** Slow, and costly on serverless.
- **Server-side image transforms.** A paid-plan feature that is metered.

## Revisit when
Storage egress costs grow (consider R2 with a CDN), or derivatives need server-side processing such as video.
