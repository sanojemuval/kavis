# KAVIS Partners — Update changelog (2026-12-01)

## Changes in this review
- Settings jump links now point to real section anchors; settings are grouped into distinct editor cards and a Media anchor is added.
- Map coordinates are validated before the admin preview/public floating map uses them; coordinate fields now show valid min/max bounds.
- Analytics chart now displays the last 14 calendar days including zero visitor days.
- Added `0007_analytics_validation_and_limits.sql`: allowed route validation, daily and per-visitor write caps, advisory lock, and indexes.
- Added `0008_storage_media_type_alignment.sql`: fixes mismatch between front-end media types and Supabase bucket allow-list.
- Tightened CSP in the local Node server and Vercel config to permit Supabase API/media while blocking object embeds.
- Expanded regression tests for analytics migration guards, storage MIME alignment, and deployment CSP.

## Verification
- `npm test`: **11/11 passed**.
- `npm run check`: passed.
- JSX syntax parsing using installed TypeScript parser: **0 diagnostics**.
- `vercel.json`: valid JSON.
- `npm ci`: timed out fetching packages; Vite is unavailable. **Production build not verified.**
- Live Supabase migration execution, RLS tests against actual project, deployment, and browser visual/functional QA are **not performed**.

## Existing baseline features (not new in this review)
- Stable-ID navigation ordering, Governance email/LinkedIn fields, admin Analytics page, daily analytics migration 0006, map settings, and media upload UI already existed in the baseline.
- Hardened `submit-contact`: streamed body limit, HMAC-keyed IP-rate-limit identifiers (using the server-only service-role secret), and sanitized visitor-facing internal errors.
- Hidden page visibility now blocks direct service/career detail routes too.
- Reorganized Settings more meaningfully: company/branding, home, navigation, services, clients, gallery, contact, careers, SEO, media, and map are separated; redundant address/map query fields were removed from Brand and the contact-form title moved to Contact.
- Hardened the contact Edge Function with streamed body size enforcement, HMAC-based IP-rate-limit hashes using the server-only service-role secret, and sanitized errors.
- Direct service/career detail routes now respect the section visibility toggle.
