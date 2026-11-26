# KAVIS project review — November 2026

## Scope and method
Reviewed the provided `kavis-partners-admin-cms.zip` locally. This was a source-code review and local HTTP testing of the included Node backend. No attempt was made to attack or modify the live company website.

## Issues identified and local corrections

| Finding | Risk | Correction |
|---|---|---|
| Public contact endpoint lacked rate limiting and origin checks | Spam, automated inbox flooding | Added a per-IP contact limit, origin checks when browser Origin is supplied, basic email validation, a honeypot, and a maximum message count |
| Contact form claimed successful submission even when API failed; it stored inquiry details in visitor localStorage | False delivery assurance and unnecessary personal-data exposure | Removed local-storage fallback; form now shows an error if the server did not receive the message |
| Admin inbox content was copied into localStorage | Increased exposure of private inquiry details on shared devices | Draft storage strips messages; inbox stays in memory and server storage |
| CMS content/image validation was weak | Oversized payloads or unsupported image content could be stored | Added collection bounds, text length checks, image MIME/data URL allow-list, and total CMS payload bounds |
| Static file check used a string-prefix containment test | Potential path traversal to similarly named sibling directories | Replaced with `path.relative` containment and realpath containment checks |
| Browser security headers were missing | Reduced browser-side defense against clickjacking, content sniffing, and injection | Added frame denial, nosniff, Referrer-Policy, Permissions-Policy, CSP, and production HSTS |
| In-memory session/rate maps could grow over time | Resource exhaustion in a long-running process | Added expired-record cleanup and session-capacity limits |
| Message deletion was not honored by server-side merge | Admin could delete a message in the UI, but it remained on server | Added explicit `deletedMessageIds` handling to publish requests and backend merge |
| Careers section was not in public navigation; dropdown chevrons implied nonexistent menus | Navigation inconsistency | Added Careers to public nav and removed misleading dropdown indicators |
| Public Clients page presented invented sector categories as if they were actual clients | Reputation/content accuracy risk | Replaced unverified sector list with client/partner empty states; names/logos only appear when approved entries are added |
| No package lockfile or automated CI checks | Reproducible builds and dependency review unavailable | Added GitHub Actions workflow; lockfile still needs to be generated locally when dependency installation succeeds |

## Local checks performed

- Node syntax check: `server.js` and `scripts/setup-admin.js` — passed.
- JSX parser check using the locally installed TypeScript parser — passed.
- Local API smoke tests — passed for health/security headers, public-content privacy, valid contact submission, cross-origin rejection, failed/successful login, HttpOnly cookie, authenticated inbox access, CSRF-protected update, message deletion, unauthenticated admin rejection, and path-traversal attempt.
- Production-mode API smoke tests — passed for honeypot behavior, invalid email rejection, contact rate limiting, Secure+HttpOnly session cookie, CSRF rejection, and SVG upload rejection.

## Not verified

- Full Vite build: dependency installation timed out in this environment, so the frontend build was not completed.
- `npm audit`: not run successfully because no package lock exists and dependency installation could not complete.
- Live-site penetration test, hosting configuration, Firebase deployment, Supabase configuration, RLS tests, email delivery, backup restoration, accessibility audit, and cross-browser visual QA are not yet done.


## Production blockers that remain

1. Current backend uses local JSON file storage; migrate CMS and message data to Supabase/Postgres.
2. Current session storage is process memory; replace with Supabase Auth and role checks.
3. Move media to Supabase Storage; remove base64 images from CMS records.
4. Add server-side/Edge Function spam protections and email notification integration for contact inquiries.
5. Generate and commit `package-lock.json`, run `npm audit`, update dependencies, and build.
6. Configure HTTPS hosting, domain/DNS, backups, logging/monitoring, and staging.
7. Confirm all public claims, contact information, photos, governance details, and client/partner display permissions with KAVIS.

## Regression test added
A built-in Node test suite is now included as `tests/security.test.js`, invoked by `npm test`. It runs in an isolated temporary copy and covers production security headers, public/private CMS boundaries, path traversal, contact-origin validation, honeypot, malformed email, contact rate limiting, admin login, secure cookies, CSRF, image type validation, and message deletion.
