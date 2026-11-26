import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || '',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin'
};

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') || '';
  const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') || '';
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: corsHeaders });
  if (!allowedOrigin || origin !== allowedOrigin) return Response.json({ error: 'Origin not allowed' }, { status: 403, headers: corsHeaders });

  try {
    const declaredLength = Number(req.headers.get('content-length') || 0);
    if (declaredLength > 16 * 1024) return Response.json({ error: 'Inquiry is too large.' }, { status: 413, headers: corsHeaders });
    const body = await req.json();
    if (String(body.website || body.companyWebsite || '').trim()) {
      return Response.json({ ok: true }, { status: 200, headers: corsHeaders });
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
      return Response.json({ error: 'Please provide a valid name, email, and message.' }, { status: 400, headers: corsHeaders });
    }

    const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
    const ipHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    const { error } = await supabase.rpc('kavis_submit_contact', {
      p_ip_hash: ipHash, p_name: name, p_email: email,
      p_organization: organization, p_subject: subject, p_message: message,
      p_category: category, p_service_id: serviceId || null, p_service_name: serviceName || null
    });
    if (error) {
      const limited = /Rate limit exceeded/i.test(error.message);
      return Response.json({ error: limited ? 'Too many inquiries. Please try again later.' : 'Unable to submit inquiry.' },
        { status: limited ? 429 : 400, headers: corsHeaders });
    }
    return Response.json({ ok: true }, { status: 201, headers: corsHeaders });
  } catch {
    return Response.json({ error: 'Unable to process your inquiry.' }, { status: 400, headers: corsHeaders });
  }
});
