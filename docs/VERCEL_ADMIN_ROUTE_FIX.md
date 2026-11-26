# Vercel Admin Route Fix

This package includes `vercel.json` to rewrite `/admin` and nested `/admin/*` paths to `/index.html`, allowing the Vite React single-page app to load its existing admin route.

## Deploy
1. Extract this ZIP and open the `kavis-partners-site` folder.
2. Commit/push the entire folder contents to the Git repository connected to Vercel (or redeploy using your normal workflow).
3. In Vercel, confirm the Root Directory is `kavis-partners-site` if the repo contains this folder at its root.
4. Deploy, then visit `/admin`.

## Important limitation
This routing fix only makes the React admin route load. The existing admin portal still uses the legacy `/api/admin/*` endpoints implemented in `server.js` and local-file content storage. Those endpoints are not automatically deployed as Vercel serverless functions by this configuration. Supabase Auth and CMS database migration remain separate work before admin login/content management will work on Vercel.
