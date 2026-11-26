import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.KAVIS_ADMIN_EMAIL?.trim().toLowerCase();
if (!url || !serviceKey || !email) {
  console.error('Set VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and KAVIS_ADMIN_EMAIL.');
  process.exit(1);
}
const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
if (error) throw error;
const user = data.users.find(item => item.email?.toLowerCase() === email);
if (!user) {
  console.error(`No Supabase Auth user found for ${email}. Create/invite the user first.`);
  process.exit(1);
}
const { error: updateError } = await supabase.auth.admin.updateUserById(user.id, {
  app_metadata: { ...user.app_metadata, role: 'kavis_admin' }
});
if (updateError) throw updateError;
console.log(`KAVIS administrator role assigned to ${email}.`);
