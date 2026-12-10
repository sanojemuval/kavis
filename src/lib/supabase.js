// Legacy compatibility stub. Prefer ./api.js and ./cms.js.
export { apiConfigured as supabaseConfigured, getSession, loginAdmin, logoutAdmin } from './api';
export const supabase = null;
export async function isKavisAdmin() {
  const { getSession } = await import('./api');
  const session = await getSession();
  return Boolean(session?.authenticated);
}
