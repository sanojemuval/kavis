# Recommended KAVIS deployment workflow

## Recommended roles for the tools

- **GitHub:** private source repository, change history, pull requests, code review, and automated checks.
- **Firebase Hosting:** static React/Vite frontend hosting, after the frontend is decoupled from the current local Node API.
- **Supabase:** PostgreSQL database, administrator authentication, image storage, row-level security, and server-side/Edge Functions for contact form processing.

Firebase Authentication and Supabase Auth should not both be introduced for the same administrator login. In this design, Supabase Auth is the identity provider; Firebase is used only for frontend hosting. If a different provider is chosen, keep one source of truth for auth and data.

## Migration sequence

1. Create a private GitHub repository; keep `.env` and `data/` out of commits.
2. Push the reviewed source and enable branch protection for `main` (require pull requests and passing checks).
3. Let GitHub Actions run the dependency audit and production build on every pull request.
4. Create a Supabase project and apply the migration under `supabase/migrations/` in a test project first.
5. Configure Supabase Auth for administrators; require MFA for administrator accounts where supported.
6. Create the public image bucket and set bucket policies so only approved public assets are readable and only admins can upload/update/delete.
7. Replace the local JSON CMS API with Supabase queries and server-side/Edge Functions. Contact messages must be inserted through a function with rate limiting and spam protection; never expose the service-role key to the browser.
8. Test RLS policies using anonymous, authenticated non-admin, and administrator test accounts.
9. Configure Firebase Hosting only after `/api` calls are moved to Supabase or another deployed backend. The current local Node API will not run on Firebase Hosting by itself.
10. Deploy to a staging domain, verify all pages/forms/admin flows, then publish to production with rollback and backup procedures.

## Required environment variables after migration

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (public client key; rely on RLS and never treat it as a secret)
- Supabase service-role key: server-side only, not `VITE_`, not committed, not embedded in client code
- Firebase deployment credentials: stored only as GitHub Actions secrets


## Before Firebase Hosting deployment

The current website still calls the local `/api` Node backend for admin login, content, and contact submissions. Do not deploy this version as static-only Firebase Hosting because those API routes would not exist. First complete the Supabase backend migration or deploy the Node API separately (e.g., a managed Node service), then configure Hosting rewrites accordingly.

## First-time local administrator setup (PowerShell)

1. Open PowerShell in the project folder.
2. Enter the initial password securely, then run setup. The password is passed only to the setup process and is not printed by the script:
   ```powershell
   $env:ADMIN_USERNAME = 'kavisAdminJe'
   $secure = Read-Host 'Enter initial admin password' -AsSecureString
   $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
   try { $env:ADMIN_INITIAL_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr); npm run setup-admin }
   finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); Remove-Item Env:ADMIN_INITIAL_PASSWORD -ErrorAction SilentlyContinue }
   ```
3. Setup writes the hashed password to the local `.env` file. Keep `.env` private; do not share it or commit it.
4. Start the app using `npm run dev` and sign in using the username and password set during setup.
5. If `.env` already exists, setup refuses to overwrite it. Back it up and securely manage it before any reset.

## Supabase SQL migration notes

- Apply `supabase/migrations/0001_initial.sql` to a new/test Supabase project first.
- SQL creates CMS tables and policies, plus the public media bucket; it does not create the Supabase Auth admin user.
- Public settings table must contain public website content only. Never place credentials, private recipient addresses, secrets, or draft-only content in `site_settings.public_content`.
- Create the admin user in Supabase Auth, then assign the `kavis_admin` role only from a trusted server-side process using `app_metadata`. Do not set admin claims from browser code.
- Contact submissions intentionally have no anonymous insert policy. Implement a server/Edge Function with validation, origin controls, anti-spam, and rate limits before enabling the public contact form on the migrated backend.
- RLS policies are not a replacement for backend integration testing. Verify behavior with anon, non-admin authenticated, and admin accounts.
