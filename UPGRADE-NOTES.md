# KAVIS website upgrade notes

## Included changes

- Governance now supports admin-created categories in addition to Board and Management. Each profile opens a biography dialog; its photo can be clicked to zoom.
- The floating email control now opens a website message form. Its submissions are stored in the protected `contact_messages` inbox and are limited server-side to one per email address per calendar day in the Kigali timezone.
- Existing Contact-page submissions continue to use the existing monthly email limit.
- Career listings support detailed opportunity pages, optional images, responsibilities, qualifications, application requirements, application URL, application email, and a closing date.
- Service cards use a more consistent icon treatment.
- Service normalization now preserves the saved services array exactly. Previously, the normalizer rebuilt the four built-in services on every load, which made deletion of those services ineffective.
- Admin governance controls support adding and removing custom groups. Admin content remains in the existing CMS JSON document; contact messages remain in `contact_messages`.

## Supabase deployment

1. Back up the existing Supabase project.
2. Apply only `supabase/migrations/0005_floating_email_daily_limit.sql` after the already-applied migrations 0001–0004. Do not run the initial setup SQL files against a live project.
3. Deploy the updated `supabase/functions/submit-contact/index.ts` Edge Function.
4. Verify the Edge Function `ALLOWED_ORIGINS` secret contains the exact deployed website origin(s).
5. Test a floating message with a new email address, then test a second submission using that same address on the same Kigali calendar day. The second attempt should be rejected. Confirm the first message appears in Admin → Messages.
6. Test the normal Contact form separately; its existing monthly cap remains unchanged.
7. Sign in to Admin, create a governance category and profile, add a career vacancy, delete a built-in service, publish, and verify each change on the public site.

## Validation

- `npm run check`: passed.
- `npm test`: passed (4 security regression tests).
- JSX/TS transpile parse: passed with zero diagnostics.
- `npm run build`: not completed in this environment because dependency installation timed out and the Vite executable was not available. Run `npm ci && npm run build` in an environment with npm registry access before deploying.

## Responsive navigation correction (27 November 2026)

- Corrected the public header at tablet and compact desktop widths. The full eight-link navigation and call-to-action no longer compete for the same horizontal space.
- At widths up to 1100px, the header uses a compact brand + menu control and opens a full-width, aligned dropdown beneath the glass header.
- Tightened the header spacing and brand sizing on narrow phones.
- Regression checks: `npm run check` passed, all 4 security tests passed, and JSX transpilation reported zero diagnostics.
- A fresh production build could not be completed in this environment because `npm ci` did not finish and the Vite executable was unavailable. Run `npm ci && npm run build` in an environment with npm registry access before deployment.


## Header alignment correction (v4)
- The primary desktop navigation is centered at the exact horizontal midpoint of the header, independent of logo and CTA widths.
- At widths up to 1250px, the links and CTA collapse into one dropdown so they cannot push the navigation off-center or overlap.
- The mobile dropdown is anchored to the header container and has a bounded scroll area.


## v6 layout, admin, map and contact updates
- Rebuilt the header sizing rules so the glass navigation spans the available viewport instead of collapsing to a half-width pill; mobile/tablet keeps the brand visible and the menu button aligned at the right.
- Added a dedicated **About Us** admin workspace. Banner, introduction, company details, mission, vision, values, network and CTA edits are now handled there, not in general Settings.
- Removed the password-change panel from the website admin portal; administrator passwords remain managed in Supabase Authentication.
- The admin brand now uses the same uploaded logo as the public header/footer and updates when the published CMS logo changes.
- Map supports exact latitude/longitude and zooms to building level. The fallback uses the office address currently published on the website: KG 11 AV, Ikaze House, 3rd Floor, Kismenti, Remera, Gasabo, Kigali, Rwanda. For a truly exact pin, confirm and enter the office coordinates in Settings.
- The contact Edge Function now returns a diagnostic response and logs unexpected server errors. `ALLOWED_ORIGINS` must include the exact deployed site origin(s); this environment cannot inspect the live Supabase secrets or function logs, so the live cause of a failed submission still needs to be confirmed after deployment.

## Verification note (Nov 30, 2026)
- Fixed a public content-load failure handler that referenced an undefined error variable; it now logs the caught error safely.
- `npm run check` and `npm test` passed in the review environment.
- Frontend production build could not be verified in this environment: Vite was missing from the installed `node_modules`, and `npm ci` timed out while fetching packages. Re-run `npm ci` and `npm run build` on the local machine before deployment.
- Visitor analytics require applying `supabase/migrations/0006_daily_visitor_analytics.sql` to the project's Supabase database before admin analytics can load.


## Dec 1, 2026 review update (supersedes earlier migration instructions)

- Settings jump links now have matching anchor targets and the Settings content is grouped into section cards. A Media jump link was added.
- Analytics display a full 14-day calendar (including zero-visitor days). Migration `0007_analytics_validation_and_limits.sql` validates allowed route paths, caps writes at 25,000 records/day and 20 records/visitor/day, serializes daily cap checks, and adds date/time indexes.
- Migration `0008_storage_media_type_alignment.sql` aligns Supabase Storage MIME types with the frontend picker (JPEG, PNG, WebP, GIF, AVIF, MP4, WebM, QuickTime).
- Exact map coordinates are range-checked (latitude −90..90, longitude −180..180) before being used; otherwise the map falls back to the address/query.
- Server and Vercel security headers now include CSP permissions for Supabase API connections and hosted video, while blocking object embeds.
- For an existing database, **do not re-run 0001–0005**. Verify `0006` exists; apply `0007`, then `0008`. If `0006` is missing, apply `0006` before `0007`. Back up first.
- Verification in this environment: `npm test` passes 11 tests; `npm run check` passes; JSX parser reports zero diagnostics. The full Vite build and live Supabase verification remain blocked because npm installation timed out.
- Contact submission hardening: streamed 16 KiB request cap; rate-limit IP identifiers now use HMAC-SHA-256 with the server-only Supabase service-role secret; internal database errors are logged but not returned to visitors.
- Hidden Services/Careers sections now also block direct detail routes, not just top-level navigation.
