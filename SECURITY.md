# Security policy

## Production architecture

The production frontend uses Supabase Auth, PostgreSQL Row Level Security, Supabase Storage, and a server-side contact Edge Function. The legacy Node server remains for local/legacy regression coverage and is not the production data plane for the Vercel static deployment.

## Secret handling

- Never commit `.env`, `.env.local`, service-role keys, private credentials, backups, or production exports.
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are browser configuration, not secrets. RLS must enforce all data permissions.
- `SUPABASE_SERVICE_ROLE_KEY` is privileged. Use it only in trusted scripts/Edge Functions and never prefix it with `VITE_`.
- Administrator access requires trusted `app_metadata.role = kavis_admin`; never accept a role from `user_metadata` or a browser form.
- Public website content is stored in `site_settings.public_content`. Contact messages and private settings must never be copied into that JSON document.
- The contact Edge Function validates origin, honeypot, payload and database rate limit. Configure `ALLOWED_ORIGIN` to the exact production origin.

## Reporting an issue

Do not post credentials, client information, or exploit details in public issues. Report suspected security problems privately to the project owner and include the affected page or component, impact, and reproducible steps for a local test environment.

## Production readiness

Do not consider the deployment production-ready until the Supabase migrations are applied, admin role provisioned, Edge Function deployed, host secrets configured, RLS tested for anon/non-admin/admin identities, backup/restore tested, and the production build verified. See `docs/SUPABASE_MIGRATION.md`.
