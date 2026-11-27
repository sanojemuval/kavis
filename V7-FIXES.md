# KAVIS Partners v7 fixes

## Contact form
- The production CORS allowlist in `supabase/functions/submit-contact/index.ts` now includes both `https://kavispartners.com` and `https://www.kavispartners.com` by default. Extra preview/staging origins can still be configured with `ALLOWED_ORIGINS`.
- Browser-side errors now explain the likely deployment/configuration causes instead of showing only the generic Edge Function fetch error.
- Both contact forms provide a mail-app fallback if the Edge Function cannot be reached.
- The contact page now tags service inquiries as `services` and passes the selected service name.

## Map
- Default map query uses the building-level plus code `24R6+FCH` for Ikaze House, KG 11 Ave, Remera, Kigali.
- The map action now opens Google Maps directions, not just a generic place search.
- Admin can still enter exact latitude/longitude to override the building-level pin. A third-floor suite cannot be independently pinpointed by ordinary map coordinates; the pin is for the building entrance.

## Logo
- The uploaded logo is reused by the header, homepage hero, footer and admin brand.
- Admin can choose homepage logo shape (circle/square), homepage display size, and navigation logo width in Settings → Website Logo.
- Header logo keeps its original proportions and is constrained to the navigation bar; homepage circular logo is contained in a white circular field so the full wordmark is not cropped.

## Deployment required
- Deploy the updated website and redeploy the `submit-contact` Supabase Edge Function.
- Confirm `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are present in the production website build environment.
- If using preview/staging domains, add their exact origins to `ALLOWED_ORIGINS` and redeploy the function.
- Production build was not run in this environment because Vite dependencies are not installed. Existing security tests and JSX transpilation pass.
