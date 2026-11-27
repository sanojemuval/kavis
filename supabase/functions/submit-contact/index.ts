import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const configuredOrigins = (Deno.env.get('ALLOWED_ORIGINS') || Deno.env.get('ALLOWED_ORIGIN') || '')
  .split(',').map((value) => value.trim()).filter(Boolean);
// Keep the production website working even if the optional allowlist secret was never added.
// Preview/staging domains still need to be explicitly listed in ALLOWED_ORIGINS.
const allowedOrigins = [...new Set([
  'https://kavispartners.com',
  'https://www.kavispartners.com',
  ...configuredOrigins
])];
const corsFor = (origin: string) => ({
  'Access-Control-Allow-Origin': allowedOrigins.includes(origin) ? origin : '',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin'
});
const json = (body: unknown, status: number, origin: string) =>
  Response.json(body, { status, headers: corsFor(origin) });

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') || '';
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsFor(origin) });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, origin);
  if (!allowedOrigins.includes(origin)) return json({ error: `This website domain is not authorised to submit messages (${origin || 'no origin'}). Add the exact production and preview domains to the submit-contact ALLOWED_ORIGINS secret, comma-separated, then redeploy the function.` }, 403, origin);

  try {
    const declaredLength = Number(req.headers.get('content-length') || 0);
    if (declaredLength > 16 * 1024) return json({ error: 'Inquiry is too large.' }, 413, origin);
    const body = await req.json();
    if (String(body.website || body.companyWebsite || '').trim()) {
      return json({ ok: true }, 200, origin);
    }
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const organization = String(body.organization || '').trim();
    const subject = String(body.subject || body.service || 'Website inquiry').trim();
    const message = String(body.message || '').trim();
    const category = body.category === 'services' ? 'services' : 'general';
    const serviceId = String(body.serviceId || '').slice(0, 80);
    const serviceName = String(body.serviceName || '').trim().slice(0, 160);
    if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 200 || organization.length > 200 || subject.length > 160 ||
        !message || message.length > 5000) {
      return json({ error: 'Please provide a valid name, email, and message.' }, 400, origin);
    }

    const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
    const ipHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    const floatingEmail = body.channel === 'floating_email';
    const { error } = floatingEmail
      ? await supabase.rpc('kavis_submit_floating_contact', {
          p_name: name, p_email: email, p_subject: subject, p_message: message
        })
      : await supabase.rpc('kavis_submit_contact', {
          p_ip_hash: ipHash, p_name: name, p_email: email,
          p_organization: organization, p_subject: subject, p_message: message,
          p_category: category, p_service_id: serviceId || null, p_service_name: serviceName || null
        });
    if (error) {
      const limited = /Rate limit exceeded/i.test(error.message);
      const monthly = /Monthly email limit reached/i.test(error.message);
      const daily = /Daily email limit reached/i.test(error.message);
      const messageText = daily ? 'This email address has already sent a message today. Please try again tomorrow.' : monthly ? 'This email address has reached its limit of 3 messages this month.' : limited ? 'Too many inquiries from this network. Please try again later.' : error.message;
      return json({ error: messageText }, monthly || limited || daily ? 429 : 400, origin);
    }
    return json({ ok: true }, 201, origin);
  } catch (err) {
    console.error('submit-contact failed:', err);
    return json({ error: err instanceof Error ? `Message service error: ${err.message}` : 'Message service error. Check the Supabase Edge Function logs.' }, 500, origin);
  }
});
