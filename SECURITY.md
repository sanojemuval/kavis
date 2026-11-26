# Security policy

## Supported deployment status
The current project is a local development starter. It is not approved for production deployment until the backend is migrated to managed authentication, database, and object storage, and the deployment checklist is completed.

## Reporting an issue
Do not post credentials, client information, or exploit details in public issues. Report suspected security problems privately to the project owner and include the affected page or component, impact, and reproducible steps for a local test environment.

## Secret handling
- Never commit `.env`, service-role keys, private credentials, backups, or production exports.
- Rotate credentials immediately if they are exposed.
- Supabase service-role keys must only be used in trusted server-side functions; never in frontend code.
