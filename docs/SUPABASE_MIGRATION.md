# KAVIS Supabase migration and deployment

This build keeps the existing React design and CMS content shape but replaces the browser-facing legacy Node API with Supabase Auth, PostgreSQL, Storage, and a Supabase Edge Function. The old Node server remains in the repository for local/legacy reference; the Vercel static deployment no longer depends on its in-memory sessions or local JSON file.

## 1. Supabase setup

1. Create a Supabase project and take a backup if the project already contains data.
2. In the SQL Editor, apply `supabase/migrations/0001_initial.sql`, then `0002_cms_bridge.sql`, in that order. The SQL files uploaded separately by the project owner are reference alternatives, not additional migrations to run on top of these.
3. Confirm the `kavis-public-assets` bucket exists and is public for reading. Upload/update/delete must remain admin-only through the storage policies.
4. In Authentication, create/invite the administrator using the intended email address and set a strong password. Do not use the old Node username/password.
5. Set trusted environment variables on a secure local terminal and assign the admin role:
   - `VITE_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (server/admin terminal only)
   - `KAVIS_ADMIN_EMAIL`
   - Run `node scripts/set-admin-role.js`
6. The browser login uses the Supabase email/password. The account must have `app_metadata.role = kavis_admin`; user-editable `user_metadata` is not accepted.

## 2. Deploy the contact Edge Function

Deploy `supabase/functions/submit-contact/index.ts` as the `submit-contact` function. Set function secrets:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGIN` (the exact production origin, e.g. `https://www.example.com`; do not use `*`)

The function validates inputs and honeypot, checks the origin, hashes the caller IP, and calls the database rate limiter. The service-role key must never be prefixed with `VITE_`, committed, or placed in browser code.

## 3. Frontend deployment variables

Set these build-time variables in Vercel (or the chosen static host):
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Use the Supabase publishable/anon key only. It is expected to be public; RLS is the security boundary. Rebuild and redeploy after setting/changing Vite variables.

## 4. Import existing CMS content

If you have an export of the old local `data/cms.json`, back it up first. Then run this from the project folder with `VITE_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set:

```sh
node scripts/import-legacy-cms.js ./path/to/cms.json
```

The importer uploads embedded base64 media to the public storage bucket, writes public content to `site_settings.public_content`, and imports contact messages into the protected `contact_messages` table. It does not overwrite any source file. Review the imported site and media before publishing.

If the old project has no `data/cms.json`, the current demo/default content remains the fallback until an administrator publishes content. Do not assume content from browser localStorage has been migrated: export it from the original browser/profile first if it contains material that must be preserved.

## 5. Security and functional verification

Test with three identities:
- Anonymous visitor: can read public website content and public media; cannot read contact messages or write CMS content.
- Authenticated non-admin: same public read access; cannot modify CMS, messages, or storage.
- KAVIS admin: can edit/publish public content, upload media, and manage contact messages.

Also verify:
- `/admin` loads after deployment and refresh.
- Admin sign-in, refresh/session restore, and sign-out work.
- A published change appears in a fresh incognito public session.
- A contact form submission appears in the admin Messages panel.
- Contact rate limiting rejects the sixth submission in a rolling ten-minute window for the same caller IP hash.
- Password change is reauthenticated against the current password.
- Browser devtools/network bundle contains no service-role key.
- Backup/restore and rollback procedures are tested before production cutover.

## Important implementation boundaries

- The current CMS document is stored as public JSON in `site_settings.public_content`; it must contain only material intended for the public website. Contact messages are deliberately stored separately.
- Admin drafts remain local to the current browser until published. Published content is authoritative and is reloaded from Supabase after authentication, fixing the previous stale-draft-overwrites-server bug.
- Uploaded media is moved from data URIs into Supabase Storage during publishing. Existing base64 media is not intended to remain in public JSON.
- This repository cannot apply migrations, create the Supabase project, assign roles, set deployment secrets, or deploy the Edge Function without access to the target Supabase/Vercel accounts. Those steps require the project owner.

## KAVIS update: service inquiries

After deploying the updated site and Edge Function, apply `supabase/migrations/0003_service_inquiries.sql` in the Supabase SQL Editor (or with the Supabase CLI). This adds `category`, `service_id`, and `service_name` to contact messages and updates the protected submission RPC. Then redeploy the `submit-contact` Edge Function. Service-specific messages will appear under Admin Portal → Messages → Service inquiries.

## Media uploads

Admin media is converted to a temporary data URL in the editor, then uploaded to the `kavis-public-assets` Supabase Storage bucket when **Publish Changes** is clicked. The published CMS stores the public Storage URL. Supported formats are PNG, JPEG, WebP, MP4 and WebM. Videos are limited to 40 MB by the editor; Storage is configured for up to 50 MB.

## Migration 0004 — contact and media update
Apply `supabase/migrations/0004_contact_email_monthly_limit_and_media.sql` after 0001–0003. It enforces a maximum of three contact submissions per normalized email address per calendar month and expands the public media bucket to JPEG, PNG, WebP, GIF, AVIF, MP4, WebM, and MOV. The Edge Function accepts `ALLOWED_ORIGIN` or comma-separated `ALLOWED_ORIGINS` (exact origins, including scheme and hostname).

## Migration order update (Dec 1, 2026)

For a **new empty project**, apply numbered migrations `0001` through `0008` in numeric order, then deploy the Edge Function and configure the frontend. For an **existing project**, do not reapply the initial schema or the separate full/replacement SQL scripts. Take a backup and confirm which numbered migrations and objects exist before applying anything.

- `0006_daily_visitor_analytics.sql` creates the visitor table/RPC. If it is already present, do not rerun it just to install the update.
- `0007_analytics_validation_and_limits.sql` must follow `0006`; it adds path validation, write caps, and indexes.
- `0008_storage_media_type_alignment.sql` updates the `kavis-public-assets` MIME allow-list to match the current upload picker.

The Dec 1 frontend update also groups Settings into section cards, fixes jump targets, shows 14 calendar days in analytics including zero days, and range-checks exact office coordinates. Deployment CSP now permits Supabase API and video media connections. Live database execution and host verification remain owner/deployment tasks.
