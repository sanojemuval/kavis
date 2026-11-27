import { requireSupabase } from './supabase';

const BUCKET = 'kavis-public-assets';
const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const ALLOWED_MEDIA = ['image/jpeg','image/png','image/webp','image/gif','image/avif','video/mp4','video/webm','video/quicktime'];

function dataUriToBlob(dataUri) {
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(dataUri);
  if (!match) throw new Error('Unsupported uploaded media format.');
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { blob: new Blob([bytes], { type: match[1] }), mime: match[1] };
}

function extensionFor(mime) {
  return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' })[mime] || 'bin';
}

async function uploadMediaValue(value, path) {
  if (typeof value !== 'string' || !value.startsWith('data:')) return value;
  const client = requireSupabase();
  const { blob, mime } = dataUriToBlob(value);
  if (blob.size > MAX_MEDIA_BYTES) throw new Error('A media file exceeds the 50 MB storage limit.');
  if (!ALLOWED_MEDIA.includes(mime)) throw new Error(`Unsupported media type: ${mime}. Use JPG, PNG, WebP, GIF, AVIF, MP4, WebM, or MOV.`);
  const objectPath = `${path}/${crypto.randomUUID()}.${extensionFor(mime)}`;
  const { error } = await client.storage.from(BUCKET).upload(objectPath, blob, {
    contentType: mime, cacheControl: '31536000', upsert: false
  });
  if (error) throw error;
  return client.storage.from(BUCKET).getPublicUrl(objectPath).data.publicUrl;
}


export async function uploadMediaFile(file, path = 'uploads') {
  if (!file) throw new Error('Choose a file first.');
  if (!ALLOWED_MEDIA.includes(file.type)) throw new Error(`Unsupported file type (${file.type || 'unknown'}). Supported: JPG, PNG, WebP, GIF, AVIF, MP4, WebM, MOV.`);
  const max = file.type.startsWith('video/') ? 45 * 1024 * 1024 : 10 * 1024 * 1024;
  if (file.size > max) throw new Error(file.type.startsWith('video/') ? 'Video must be 45 MB or smaller.' : 'Image must be 10 MB or smaller.');
  const client = requireSupabase();
  const ext = extensionFor(file.type);
  const objectPath = `${path}/${crypto.randomUUID()}.${ext}`;
  const { error } = await client.storage.from(BUCKET).upload(objectPath, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  return client.storage.from(BUCKET).getPublicUrl(objectPath).data.publicUrl;
}

export async function externalizeMedia(value, path = 'cms') {
  if (Array.isArray(value)) return Promise.all(value.map((item, i) => externalizeMedia(item, `${path}/${i}`)));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, child] of Object.entries(value)) out[key] = await externalizeMedia(child, `${path}/${key}`);
    return out;
  }
  return uploadMediaValue(value, path);
}

export async function loadPublicContent(fallback) {
  const client = requireSupabase();
  const { data, error } = await client.from('site_settings').select('public_content').eq('id', 'main').maybeSingle();
  if (error) throw error;
  return data?.public_content && Object.keys(data.public_content).length ? data.public_content : fallback;
}

export async function loadAdminContent(fallback) {
  const client = requireSupabase();
  const { data: settings, error: settingsError } = await client.from('site_settings').select('public_content').eq('id', 'main').single();
  if (settingsError) throw settingsError;
  const { data: messages, error: messagesError } = await client.from('contact_messages').select('*').order('created_at', { ascending: false });
  if (messagesError) throw messagesError;
  const content = settings?.public_content && Object.keys(settings.public_content).length ? settings.public_content : fallback;
  return {
    ...content,
    messages: (messages || []).map(m => ({
      id: m.id, name: m.name, email: m.email, organization: m.organization || '',
      subject: m.subject || '', message: m.message, category: m.category || 'general', serviceId: m.service_id || '', serviceName: m.service_name || '', receivedAt: m.created_at,
      read: Boolean(m.read_at)
    }))
  };
}

export async function publishAdminContent(content, deletedMessageIds = []) {
  const client = requireSupabase();
  const { messages = [], ...publicContent } = content || {};
  const safeContent = await externalizeMedia(publicContent);
  const { error: contentError } = await client.from('site_settings').upsert({
    id: 'main', public_content: safeContent, updated_at: new Date().toISOString()
  }, { onConflict: 'id' });
  if (contentError) throw contentError;

  const deleted = deletedMessageIds.filter(id => /^[0-9a-f-]{36}$/i.test(id));
  if (deleted.length) {
    const { error } = await client.from('contact_messages').delete().in('id', deleted);
    if (error) throw error;
  }
  for (const message of messages) {
    if (!/^[0-9a-f-]{36}$/i.test(message.id || '')) continue;
    const row = {
      id: message.id, name: message.name, email: message.email,
      organization: message.organization || null, subject: message.subject || null,
      message: message.message, category: message.category || 'general', service_id: message.serviceId || null, service_name: message.serviceName || null,
      read_at: message.read ? (message.receivedAt || new Date().toISOString()) : null
    };
    const { error } = await client.from('contact_messages').update(row).eq('id', message.id);
    if (error) throw error;
  }
  return safeContent;
}

// Publish only one settings group while preserving every other already-published CMS field.
export async function publishSettingsPatch(settingsPatch) {
  const client = requireSupabase();
  const { data, error: readError } = await client.from('site_settings').select('public_content').eq('id', 'main').maybeSingle();
  if (readError) throw readError;
  const current = data?.public_content && Object.keys(data.public_content).length ? data.public_content : {};
  const next = { ...current, settings: { ...(current.settings || {}), ...(settingsPatch || {}) } };
  const safeContent = await externalizeMedia(next);
  const { error } = await client.from('site_settings').upsert({ id: 'main', public_content: safeContent, updated_at: new Date().toISOString() }, { onConflict: 'id' });
  if (error) throw error;
  return safeContent;
}

export async function submitContactMessage(payload) {
  const client = requireSupabase();
  const { error } = await client.functions.invoke('submit-contact', { body: payload });
  if (error) {
    let message = error.message || 'Message submission failed.';
    try {
      const response = error.context;
      if (response && typeof response.json === 'function') {
        const body = await response.clone().json();
        if (body?.error) message = body.error;
      }
    } catch { /* Keep the SDK error when the response has no JSON body. */ }
    if (/failed to send a request to the edge function|failed to fetch|networkerror|load failed/i.test(message)) {
      const configuredUrl = import.meta.env.VITE_SUPABASE_URL || '';
      let projectHost = 'not configured';
      try { projectHost = configuredUrl ? new URL(configuredUrl).host : 'not configured'; } catch { projectHost = 'invalid VITE_SUPABASE_URL'; }
      message = `Connection to Supabase failed before the message reached the function. Website origin: ${window.location.origin}. Supabase project: ${projectHost}. Check that this is the correct project, that submit-contact is deployed there, and that its ALLOWED_ORIGINS secret contains this exact website origin (no trailing slash). Then inspect Supabase → Edge Functions → submit-contact → Logs. This error does not prove the database rejected the message.`;
    }
    throw new Error(message);
  }
}
