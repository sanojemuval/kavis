# KAVIS Partners website

React + Vite website and content-management portal for KAVIS Partners. The existing public-site design and CMS editing screens are retained. The production data/authentication path is now Supabase-based.

## Stack

- React 18 and Vite
- Supabase Auth for administrator identity and sessions
- Supabase PostgreSQL with Row Level Security for website content and private contact messages
- Supabase Storage for public website media
- Supabase Edge Function `submit-contact` for validated, rate-limited contact submissions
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

Follow [docs/SUPABASE_MIGRATION.md](docs/SUPABASE_MIGRATION.md) in order. It documents SQL migrations, admin role provisioning, Edge Function deployment, media migration, Vercel variables, and security verification.

## Useful commands

- `npm run dev` — local development
- `npm run build` — production frontend build
- `npm run preview` — preview the built frontend
- `npm test` — existing legacy Node backend security regression tests
- `npm run check` — syntax checks for server-side helper scripts
- `npm run set-admin-role` — assign `app_metadata.role=kavis_admin` using a trusted service-role environment
- `npm run import-legacy-cms -- ./path/to/cms.json` — import a legacy CMS export, including media and contact messages

## Data migration

The uploaded project archive does not include a `data/cms.json` export or the browser's localStorage. If the old deployment contains custom CMS content, export that data before cutover and use the importer. Do not assume that the default demo content represents your live production content.

## Production gate

This repository includes the application-side Supabase integration and deployment assets, but production is not complete until the owner applies migrations to the actual Supabase project, provisions the administrator, deploys the Edge Function, configures host environment variables, imports any legacy CMS export, and tests RLS with anonymous, non-admin, and admin accounts. A production build and live deployment could not be executed in this environment because npm registry access was unavailable.
