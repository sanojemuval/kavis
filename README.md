# KAVIS Partners Website + Admin CMS

A React/Vite website with a local Node CMS starter. The design uses the KAVIS navy, green, and gold brand palette, glass-style surfaces, and a scroll-based corporate layout.


## Local setup (Windows CMD)
1. Extract the ZIP.
2. Open the extracted `kavis-partners-site` folder in File Explorer.
3. Click the folder address bar, type `cmd`, and press Enter.
4. Install packages: `npm install`
5. Generate the administrator account: `npm run setup-admin`. Save the one-time generated password in a password manager.
6. Start the website: `npm run dev`
7. Public website: `http://localhost:5175`
8. Admin Portal: `http://localhost:5175/admin` (not linked in public navigation; login is required).

Use Node.js 22 LTS. Do not share or commit `.env`.

## Admin CMS sections
- Dashboard
- Services
- Governance (Board of Directors and Management Team)
- Partners
- Clients
- Gallery
- Careers
- Messages
- Settings (branding, hero background, text, colors, fonts, navigation, visibility, contact details, map query, SEO, and password rotation)

Drafts are browser-local; publishing sends content to the local server. Private inquiry messages are kept out of public `/api/content` and are no longer copied to browser storage as drafts.

## Important production status
This is a **local development starter, not production-approved**. It still uses local JSON files and in-memory sessions, and contact messages are stored on the server's local disk. It is not yet connected to Firebase or Supabase. Review `docs/SECURITY_REVIEW.md`, `docs/PLATFORM_SETUP.md`, and `SECURITY.md` before deployment.

## Recommended deployment architecture
- GitHub: private repository, pull requests, branch protection, and CI.
- Firebase Hosting: static frontend hosting, only after API calls are migrated off the local Node server.
- Supabase: PostgreSQL, Auth, Storage, RLS, and server-side/Edge Functions.

A Supabase schema scaffold is in `supabase/migrations/0001_initial.sql`. It must be reviewed and applied to a test project before use. This project currently has no Firebase Hosting configuration because deploying it as static-only would break the `/api` routes.

## GitHub
When dependencies install successfully, run `npm install` locally so a `package-lock.json` is generated, then commit it. A GitHub Actions workflow in `.github/workflows/ci.yml` runs syntax checks, dependency audit, and a Vite build.

## Production checklist (must be completed)
- Complete Supabase backend/auth/storage migration and test Row Level Security policies.
- Generate and commit `package-lock.json`.
- Run `npm audit`, fix vulnerabilities, and complete a production build.
- Configure HTTPS, hosting, DNS, secrets, staging, monitoring, and backups.
- Verify company copy, contact details, service scope, photos, governance, and client/partner display permissions.
- Run accessibility, responsive, browser, and final security testing.

## Admin credential setup and security notifications

The first administrator username defaults to `kavisAdminJe`. Generate the initial password hash locally; do not place the plain password in source control or in a shared ZIP. To use a chosen initial password, set `ADMIN_INITIAL_PASSWORD` temporarily in your shell before running `npm run setup-admin`; the script hashes it and does not print it. If that environment variable is omitted, a random one-time password is generated and displayed.

Credential-change notifications use the Resend email API. Configure `ADMIN_NOTIFICATION_EMAIL`, `RESEND_API_KEY`, and `RESEND_FROM` in the private `.env` file (the sender must be verified with Resend). If those are not configured, username/password changes still complete but notifications cannot be delivered. The notification recipient currently comes from `.env`; it will move into the Supabase database/settings during the database migration.

Admin username and password changes require the current password and sign out all sessions. Username format: 3–40 characters using letters, numbers, dot, underscore, or hyphen. Passwords must be 12–128 characters.
