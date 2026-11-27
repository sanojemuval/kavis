# v8 contact form and service selector correction

## Service selector
The Contact page now builds its service options from the same published `cms.services` collection used by the Services page, in the same sort order. Unpublished services are excluded. Submissions now send the selected service's ID and exact title, rather than a separate hard-coded list. A general inquiry remains available.

## Contact connection error
The previous generic message did not identify which Supabase project and website origin the deployed build was attempting to use. The updated error now reports the current browser origin and the configured Supabase project hostname (never the key), and directs the administrator to inspect the matching Edge Function logs.

The screenshot's error is a network/function invocation failure: the browser did not receive a normal response from `submit-contact`. It does not establish that the SQL insert or rate limiter rejected the inquiry. Check all of the following against the exact deployed environment:

1. `VITE_SUPABASE_URL` points to the same Supabase project where the function is deployed.
2. `VITE_SUPABASE_ANON_KEY` is the publishable/anon key for that project.
3. `submit-contact` is deployed in that project.
4. `ALLOWED_ORIGINS` contains the exact browser origin displayed in the error (scheme + host, no trailing slash), including any `www` variant or preview domain actually used.
5. In Supabase Dashboard → Edge Functions → `submit-contact` → Logs, inspect the timestamp of a test submission.
6. Rebuild and redeploy the frontend after changing Vite environment variables; Vite embeds them at build time.

Do not put the service-role key in the frontend. It belongs only in Supabase Edge Function secrets.

## Verification
- Existing security tests: `npm test`
- Static project checks: `npm run check`
- JSX transpilation: no diagnostics
- A live Supabase submission and production build were not run in this environment.
