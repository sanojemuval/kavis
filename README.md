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

Apply the SQL migrations in `supabase/migrations/` in numeric order (0001 through 0005) to the existing Supabase project after taking a backup. Do not rerun the full initial schema against a live database. Deploy the `submit-contact` Edge Function after applying the migrations and set its `ALLOWED_ORIGINS` secret to the exact production website origin(s), comma-separated and without trailing slashes (for example `https://www.example.com,https://example.com`). For the current public domain, include `https://www.kavispartners.com` and `https://kavispartners.com` (plus any preview domain used for testing). If this secret is missing or does not match the browser origin exactly, the function rejects the request before it reaches the database.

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
