# KAVIS platform setup

## Production architecture

- **Vercel:** static React/Vite frontend.
- **Supabase:** PostgreSQL, Auth, Storage, RLS, and the `submit-contact` Edge Function.
- **GitHub:** private source repository, CI, code review, and release history.

The frontend no longer depends on `/api/admin/*` or `/api/content` for its production data path. Vercel's `/admin` rewrite serves the React application; Supabase handles identity and CMS persistence.

## Setup

Follow the detailed, ordered steps in [SUPABASE_MIGRATION.md](SUPABASE_MIGRATION.md). Do not apply the separately uploaded alternative SQL scripts on top of the numbered migrations. The project ZIP's `0001_initial.sql` is the base schema for this code, and `0002_cms_bridge.sql` adds the CMS document/contact submission integration.

## Environment variables

Frontend build variables:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Trusted-only variables:
- `SUPABASE_SERVICE_ROLE_KEY`
- `KAVIS_ADMIN_EMAIL`

Edge Function secrets:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGIN`

Never expose the service-role key in browser code or Vercel frontend variables prefixed with `VITE_`.

## Rollout sequence

1. Create/backup the Supabase project.
2. Apply migrations 0001 then 0002.
3. Create the Supabase Auth admin and assign its trusted app metadata role.
4. Deploy the `submit-contact` Edge Function and set its secrets.
5. Import a legacy CMS JSON export, if one exists.
6. Configure Vercel build variables and deploy to staging.
7. Test anon, authenticated non-admin, and admin RLS behavior.
8. Verify media upload, publishing, contact submission, message inbox, refresh/session restore, password change, and mobile layout.
9. Take a database/storage backup and complete rollback planning before production cutover.

The archive provided for this review did not include the prior server-side CMS JSON file or browser localStorage data. Export these separately if they contain content that must be retained.

## Latest contact, gallery, and media update

1. Apply `supabase/migrations/0004_contact_email_monthly_limit_and_media.sql` after the existing migrations 0001–0003.
2. In Supabase Edge Function secrets, set `ALLOWED_ORIGIN` to the exact production origin (for example `https://your-domain.com`). If production and preview origins are both required, set `ALLOWED_ORIGINS` to a comma-separated list of exact origins.
3. Deploy the updated function: `npx supabase functions deploy submit-contact`.
4. Deploy the updated website to Vercel.

Contact submissions are limited to three per normalized email address per calendar month, with an additional short-window IP abuse limit. Media uploads now go directly to the `kavis-public-assets` Storage bucket instead of first storing large base64 files in browser localStorage. Accepted formats are JPG, PNG, WebP, GIF, AVIF, MP4, WebM, and MOV. Images are limited to 10 MB and videos to 45 MB by the admin UI; the bucket has a 50 MB maximum.

## Migration checklist update (Dec 1, 2026)

For an empty Supabase project, run all numbered migrations 0001–0008 in order. For a project that already contains KAVIS tables, back up first and confirm which migrations are already applied. Do not re-run 0001–0005 or any replacement/full setup SQL. The analytics validation migration 0007 depends on analytics migration 0006; apply 0007 after 0006, then apply 0008 for Storage MIME type alignment. See the latest section in `SUPABASE_MIGRATION.md` for details.
