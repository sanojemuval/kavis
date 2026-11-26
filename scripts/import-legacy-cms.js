import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const [,, inputPath] = process.argv;
const url = process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!inputPath || !url || !serviceKey) {
  console.error('Usage: node scripts/import-legacy-cms.js <path-to-cms.json> (with VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set)');
  process.exit(1);
}
const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
const source = JSON.parse(await fs.readFile(inputPath, 'utf8'));
const { messages = [], ...publicContent } = source;
const ext = { 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp', 'video/mp4':'mp4', 'video/webm':'webm' };

async function moveMedia(value, path = 'legacy-import') {
  if (Array.isArray(value)) return Promise.all(value.map((v, i) => moveMedia(v, `${path}/${i}`)));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, child] of Object.entries(value)) out[key] = await moveMedia(child, `${path}/${key}`);
    return out;
  }
  if (typeof value !== 'string' || !value.startsWith('data:')) return value;
  const match = /^data:([^;,]+);base64,([\\s\\S]+)$/.exec(value);
  if (!match || !ext[match[1]]) throw new Error(`Unsupported legacy media at ${path}`);
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > 50 * 1024 * 1024) throw new Error(`Media exceeds 50 MB at ${path}`);
  const objectPath = `${path}/${randomUUID()}.${ext[match[1]]}`;
  const { error } = await supabase.storage.from('kavis-public-assets').upload(objectPath, bytes, {
    contentType: match[1], cacheControl: '31536000', upsert: false
  });
  if (error) throw error;
  return supabase.storage.from('kavis-public-assets').getPublicUrl(objectPath).data.publicUrl;
}

const migratedContent = await moveMedia(publicContent);
const { error: contentError } = await supabase.from('site_settings').upsert({
  id: 'main', public_content: migratedContent
}, { onConflict: 'id' });
if (contentError) throw contentError;

let importedMessages = 0;
for (const message of messages) {
  const { error } = await supabase.from('contact_messages').insert({
    id: randomUUID(),
    name: String(message.name || '').slice(0, 120),
    email: String(message.email || '').slice(0, 200).toLowerCase(),
    organization: String(message.organization || '').slice(0, 200) || null,
    subject: String(message.subject || '').slice(0, 160) || null,
    message: String(message.message || '').slice(0, 5000),
    created_at: message.receivedAt || new Date().toISOString(),
    read_at: message.read ? (message.receivedAt || new Date().toISOString()) : null
  });
  if (error) throw error;
  importedMessages++;
}
console.log(`Imported public CMS content and ${importedMessages} contact messages.`);
