# KAVIS Partners website

React + Vite website and content-management portal for KAVIS Partners. The existing public-site design and CMS editing screens are retained. The production data/authentication path is now Supabase-based.

## Stack

- React 18 and Vite
- Supabase Auth for administrator identity and sessions
- Supabase PostgreSQL with Row Level Security for website content and private contact messages
- Supabase Storage for public website media
- Supabase Edge Function `submit-contact` for validated, rate-limited contact submissions; floating email messages are limited to one per email address per Kigali calendar day
- Vercel static hosting with `/admin` SPA rewrites

## Local development

1. Use Node.js 22 LTS.
2. Install dependencies: `npm install`
3. Copy `.env.example` to `.env.local` and set:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Run `npm run dev`.
5. Public website: `http://localhost:5175`
6. Admin portal: `http://localhost:5175/admin`

The public anon key is intentionally present in the browser bundle; database security is enforced by RLS. Never expose `SUPABASE_SERVICE_ROLE_KEY` through a `VITE_` variable or frontend code.

## Supabase setup and deployment

For a fresh Supabase project, apply the numbered migrations `0001` through `0008` in order. For an existing project, do **not** rerun the initial schema migrations or any replacement SQL against the live database. First verify which numbered migrations are already applied and take a backup; apply only the missing, reviewed migrations. The latest update adds `0007_analytics_validation_and_limits.sql` (tightens analytics input validation and write caps; requires `0006`) and `0008_storage_media_type_alignment.sql` (aligns Storage MIME types with supported uploads). Deploy the `submit-contact` Edge Function after applying the migrations and set its `ALLOWED_ORIGINS` secret to the exact production website origin(s), comma-separated and without trailing slashes (for example `https://www.example.com,https://example.com`). For the current public domain, include `https://www.kavispartners.com` and `https://kavispartners.com` (plus any preview domain used for testing). If this secret is missing or does not match the browser origin exactly, the function rejects the request before it reaches the database.

## Useful commands

- `npm run dev` — local development
- `npm run build` — production frontend build
- `npm run preview` — preview the built frontend
- `npm test` — existing legacy Node backend security regression tests
- `npm run check` — syntax checks for server-side helper scripts
- `npm run set-admin-role` — assign `app_metadata.role=kavis_admin` using a trusted service-role environment
- `npm run import-legacy-cms -- ./path/to/cms.json` — import a legacy CMS export, including media and contact messages

## Data migration

The uploaded project archive does not include a `data/cms.json` export or the browser's localStorage. If the live deployment contains custom CMS content, export that data before cutover and use the importer. Do not assume that the default demo content represents your live production content. The admin CMS stores services, governance categories/profiles, and career listings in `site_settings.public_content`; private website messages remain in `contact_messages`.

## Production gate

This repository includes the application-side Supabase integration and deployment assets, but production is not complete until the owner applies migrations to the actual Supabase project, provisions the administrator, deploys the Edge Function, configures host environment variables, imports any legacy CMS export, and tests RLS with anonymous, non-admin, and admin accounts. A production build and live deployment could not be executed in this environment because npm registry access was unavailable.

## Daily visitor analytics (0006 and 0007)

The public site can record privacy-minimal daily analytics using a random UUID stored in the visitor's browser. It records a daily page path and does **not** store names, email addresses, IP addresses, or browser fingerprints. Admin Portal → Analytics shows the latest 5,000 records, a daily unique-visitor bar chart, and a visitor-history list with a clear-history action.

Before analytics will load in production, verify that `0006_daily_visitor_analytics.sql` is applied. Apply `0007_analytics_validation_and_limits.sql` after `0006` to restrict tracked paths and cap daily writes. The analytics panel displays an admin-only migration notice if the table/function is missing. Visitors' browser local storage can be cleared, which may result in a new anonymous visitor ID.

### Migration order update
Migration guidance for this update: review the live schema and migration state first. If `0006` is already installed, apply `0007` then `0008`; if `0006` is missing, apply `0006`, then `0007`, then `0008`. `0008` updates the existing `kavis-public-assets` bucket's MIME allow-list. Do not run alternative full setup or replacement SQL files against a live project.

## Dec 1 security/UX refinement

- The contact Edge Function now enforces a streamed 16 KiB request limit and uses HMAC-SHA-256 keyed with the server-only Supabase service-role secret for short-window rate-limit identifiers. It logs unexpected server/database errors but returns generic messages to visitors.
- Settings are grouped into section cards with direct jump links. Media and office-map settings have their own jump targets.
- The visitor chart displays a 14-day calendar including zero-visitor days. Migration 0007 validates paths and limits analytics growth; 0008 updates Storage MIME types.
- Vercel and the local Node server now set CSP/security headers that allow Supabase API/media connections while restricting object embeds.
- Settings groups now separate Branding, Home, Navigation, Services, Clients, Gallery, Contact, Careers, SEO, Media, and Office Map. Map address/coordinates are managed together; the Contact form title lives in Contact settings.
