import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pingDb, query } from './src/server/db.js';

const root = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(root, '.env'));
loadEnv(path.join(root, '.env.local'));
const isProduction = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || process.env.API_PORT || 4174);
const uploadsDir = path.join(root, 'uploads');
const sessionMap = new Map();
const loginRateMap = new Map();
const contactRateMap = new Map();
const cookieName = 'kavis_admin_session';
const SESSION_MS = 8 * 60 * 60 * 1000;
const MAX_CMS_BODY = 12 * 1024 * 1024;
const MAX_UPLOAD = 50 * 1024 * 1024;
const MAX_CONTACTS = 5000;
const ALLOWED_MEDIA = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'video/mp4', 'video/webm', 'video/quicktime']);
const EXT_FOR = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov'
};

const defaultContent = {
  services: [
    { id: 'svc-audit', title: 'Audit & Assurance', desc: 'Independent audit and assurance services that support accountability, compliance, and confidence in reporting.', details: ['Statutory audits', 'Performance audits', 'Compliance and internal audits', 'Forensic audit engagements'] },
    { id: 'svc-tax', title: 'Tax & Accounting Services', desc: 'Tax compliance and accounting support to help organizations maintain accurate records and meet obligations.', details: ['Tax compliance and advisory', 'Accounting services', 'Financial records and reporting', 'Tax planning support'] },
    { id: 'svc-advisory', title: 'Business Consulting & Advisory', desc: 'Practical consulting and advisory support tailored to organizational needs and business goals.', details: ['Human resource management consulting', 'Project management advisory', 'Risk management', 'Legal compliance support', 'Corporate training'] }
  ],
  board: [], management: [], partners: [], clients: [], gallery: [], jobs: [],
  governanceGroups: [
    { id: 'board', title: 'Board of Directors', collection: 'board' },
    { id: 'management', title: 'Management Team', collection: 'management' }
  ],
  settings: {
    companyName: 'Kavis Partners Ltd', tagline: 'Insight. Integrity. Impact.',
    headline: 'Trusted Financial Expertise for Your Business Growth',
    heroDescription: 'Strategic audit, tax and advisory solutions that help businesses navigate complexity and achieve sustainable growth.',
    email: 'kavispartners@gmail.com', phone: '+250 788 782 137', address: 'KG 11 AV, Ikaze House, 3rd Floor, Kismenti, Remera, Gasabo, Kigali, Rwanda', mapQuery: 'KG 11 AV, Ikaze House, 3rd Floor, Kismenti, Remera, Gasabo, Kigali, Rwanda',
    logoData: '', heroData: '', heroVideoData: '', heroMediaType: 'image', innerBackgroundImageData: '', innerBackgroundVideoData: '', innerBackgroundMediaType: 'image', accentColor: '#f5b82e', greenColor: '#2a9c58', primaryColor: '#062451',
    fontFamily: 'DM Sans', navLabelsText: 'Home, About, Governance, Clients, Gallery, Services, Contact, Careers',
    navOrderText: 'home, about, governance, clients, gallery, services, contact, careers'
  }
};

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}

function ensureDirs() {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

function parseJsonColumn(value) {
  if (value == null) return {};
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return {}; }
}

async function readPublicContent() {
  const rows = await query('SELECT public_content FROM site_settings WHERE id = ? LIMIT 1', ['main']);
  if (!rows.length) return structuredClone(defaultContent);
  const content = parseJsonColumn(rows[0].public_content);
  return Object.keys(content || {}).length ? content : structuredClone(defaultContent);
}

async function writePublicContent(content) {
  const { messages, deletedMessageIds, ...publicContent } = content || {};
  await query(
    `INSERT INTO site_settings (id, public_content) VALUES (?, CAST(? AS JSON))
     ON DUPLICATE KEY UPDATE public_content = VALUES(public_content)`,
    ['main', JSON.stringify(publicContent)]
  );
  return publicContent;
}

function mapMessageRow(m) {
  return {
    id: m.id,
    name: m.name,
    email: m.email,
    organization: m.organization || '',
    subject: m.subject || '',
    message: m.message,
    category: m.category || 'general',
    serviceId: m.service_id || '',
    serviceName: m.service_name || '',
    channel: m.channel || 'contact_form',
    receivedAt: m.created_at instanceof Date ? m.created_at.toISOString() : m.created_at,
    read: Boolean(m.read_at)
  };
}

async function loadMessages() {
  const rows = await query('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT ?', [MAX_CONTACTS]);
  return rows.map(mapMessageRow);
}

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https: blob:; media-src 'self' blob:; object-src 'none'; connect-src 'self'; frame-src https://maps.google.com https://www.google.com https://maps.googleapis.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    ...(isProduction ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {})
  };
}

function send(res, status, data, extra = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    ...securityHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extra
  });
  res.end(body);
}

function getCookies(req) {
  const parsed = {};
  for (const cookie of (req.headers.cookie || '').split(';').map(s => s.trim()).filter(Boolean)) {
    const i = cookie.indexOf('=');
    if (i < 1) continue;
    try { parsed[cookie.slice(0, i)] = decodeURIComponent(cookie.slice(i + 1)); }
    catch { /* ignore malformed cookie */ }
  }
  return parsed;
}

function readBody(req, max = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let chunks = [], size = 0, rejected = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > max && !rejected) {
        rejected = true;
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      if (!rejected) chunks.push(chunk);
    });
    req.on('end', () => {
      if (rejected) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(Object.assign(new Error('Invalid JSON'), { statusCode: 400 })); }
    });
    req.on('error', error => { if (!rejected) reject(error); });
  });
}

function readRawBody(req, max = MAX_UPLOAD) {
  return new Promise((resolve, reject) => {
    let chunks = [], size = 0, rejected = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > max && !rejected) {
        rejected = true;
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      if (!rejected) chunks.push(chunk);
    });
    req.on('end', () => { if (!rejected) resolve(Buffer.concat(chunks)); });
    req.on('error', error => { if (!rejected) reject(error); });
  });
}

function allowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = req.headers.host || '';
    if (isProduction) return parsed.protocol === 'https:' && parsed.host === host;
    if (parsed.host === host && ['http:', 'https:'].includes(parsed.protocol)) return true;
    // Dev: Vite (5175) proxies to API (4174); allow local frontend origins.
    return !isProduction && ['http:', 'https:'].includes(parsed.protocol)
      && ['localhost', '127.0.0.1'].includes(parsed.hostname)
      && ['5175', '4174', String(port)].includes(parsed.port || (parsed.protocol === 'https:' ? '443' : '80'));
  } catch { return false; }
}

function originAllowedForPublicForm(req) { return !req.headers.origin || allowedOrigin(req); }

function pruneExpired() {
  const now = Date.now();
  for (const [token, session] of sessionMap) if (now - session.created > SESSION_MS) sessionMap.delete(token);
  for (const [ip, record] of loginRateMap) if (now - record.first > 30 * 60 * 1000) loginRateMap.delete(ip);
  for (const [ip, record] of contactRateMap) if (now - record.first > 30 * 60 * 1000) contactRateMap.delete(ip);
}

function auth(req) {
  const token = getCookies(req)[cookieName];
  const session = token && sessionMap.get(token);
  if (session && Date.now() - session.created > SESSION_MS) { sessionMap.delete(token); return null; }
  return session ? { token, session } : null;
}

function verifyPasswordHash(password, storedHash) {
  const [salt, stored] = String(storedHash || '').split(':');
  if (!salt || !stored || !/^[a-f\d]{64}$/i.test(stored)) return false;
  const computed = crypto.pbkdf2Sync(password, salt, 310000, 32, 'sha256');
  const expected = Buffer.from(stored, 'hex');
  return computed.length === expected.length && crypto.timingSafeEqual(computed, expected);
}

async function authenticateAdmin(username, password) {
  const name = String(username || '').trim();
  const rows = await query('SELECT username, password_hash FROM admins WHERE username = ? LIMIT 1', [name]);
  if (rows.length) return verifyPasswordHash(password, rows[0].password_hash) ? rows[0].username : null;
  if (process.env.ADMIN_USERNAME && name === process.env.ADMIN_USERNAME && verifyPasswordHash(password, process.env.ADMIN_PASSWORD_HASH)) {
    return process.env.ADMIN_USERNAME;
  }
  return null;
}

async function adminReady() {
  const rows = await query('SELECT id FROM admins LIMIT 1');
  if (rows.length) return true;
  return Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD_HASH);
}

function rateLimit(map, ip, max, windowMs) {
  const now = Date.now();
  const key = String(ip || 'unknown').slice(0, 100);
  const record = map.get(key) || { count: 0, first: now };
  if (now - record.first > windowMs) { record.count = 0; record.first = now; }
  record.count++;
  if (!map.has(key) && map.size >= 5000) { const oldest = map.keys().next().value; if (oldest !== undefined) map.delete(oldest); }
  map.set(key, record);
  return record.count <= max;
}

function setEnvValue(key, value) {
  const file = path.join(root, '.env');
  const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(line => line && !line.startsWith(`${key}=`)) : [];
  lines.push(`${key}=${value}`);
  fs.writeFileSync(file, `${lines.join('\n')}\n`, { mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch { /* platform may not support POSIX modes */ }
  process.env[key] = value;
}

async function upsertAdmin(username, passwordHash) {
  await query(
    `INSERT INTO admins (username, password_hash) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)`,
    [username, passwordHash]
  );
}

async function sendSecurityNotification(subject, text) {
  const recipient = process.env.ADMIN_NOTIFICATION_EMAIL;
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!recipient || !apiKey || !from) return { sent: false, reason: 'Email notification is not configured.' };
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [recipient], subject, text })
    });
    return response.ok ? { sent: true } : { sent: false, reason: 'Email provider rejected the notification.' };
  } catch { return { sent: false, reason: 'Email provider could not be reached.' }; }
}

function maskedEmail(email) {
  if (!email || !email.includes('@')) return '';
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}${'*'.repeat(Math.min(6, Math.max(2, local.length - 1)))}@${domain}`;
}

function sessionCookie(token) {
  return `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${isProduction ? '; Secure' : ''}`;
}
function clearedCookie() { return `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${isProduction ? '; Secure' : ''}`; }
function requireCSRF(req, current) { return allowedOrigin(req) && req.headers['x-csrf-token'] === current.session.csrf; }
function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 200; }

function validateCMS(cms) {
  if (!cms || typeof cms !== 'object' || Array.isArray(cms)) return 'CMS must be an object.';
  if (!Array.isArray(cms.services)) return 'Services must be an array.';
  const limits = { services: 100, board: 100, management: 100, partners: 500, clients: 500, gallery: 500, jobs: 200, messages: MAX_CONTACTS };
  for (const [key, max] of Object.entries(limits)) {
    if (cms[key] !== undefined && (!Array.isArray(cms[key]) || cms[key].length > max)) return `Invalid ${key} collection.`;
    for (const item of cms[key] || []) if (!item || typeof item !== 'object' || Array.isArray(item)) return `Invalid item in ${key}.`;
  }
  if (!cms.settings || typeof cms.settings !== 'object' || Array.isArray(cms.settings)) return 'Settings must be an object.';
  if (Buffer.byteLength(JSON.stringify(cms)) > MAX_CMS_BODY) return 'CMS content is too large. Remove or compress some images.';
  return null;
}

function kigaliDateString(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kigali', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(date);
}

function sanitizePagePath(value) {
  const pathValue = String(value || '/').trim() || '/';
  if (pathValue.length > 255) return null;
  if (!/^\/[A-Za-z0-9/_-]*$/.test(pathValue)) return null;
  return pathValue;
}

async function saveUploadFromDataUri(dataUri, folder = 'cms') {
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(dataUri);
  if (!match) throw Object.assign(new Error('Unsupported uploaded media format.'), { statusCode: 400 });
  const mime = match[1];
  if (!ALLOWED_MEDIA.has(mime)) throw Object.assign(new Error(`Unsupported media type: ${mime}`), { statusCode: 400 });
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > MAX_UPLOAD) throw Object.assign(new Error('A media file exceeds the 50 MB storage limit.'), { statusCode: 413 });
  const safeFolder = String(folder || 'cms').replace(/[^a-zA-Z0-9/_-]/g, '').replace(/\.\./g, '') || 'cms';
  const dir = path.join(uploadsDir, safeFolder);
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${crypto.randomUUID()}.${EXT_FOR[mime] || 'bin'}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return `/uploads/${safeFolder}/${filename}`;
}

async function externalizeMedia(value, folder = 'cms') {
  if (Array.isArray(value)) return Promise.all(value.map((item, i) => externalizeMedia(item, `${folder}/${i}`)));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, child] of Object.entries(value)) out[key] = await externalizeMedia(child, `${folder}/${key}`);
    return out;
  }
  if (typeof value === 'string' && value.startsWith('data:')) return saveUploadFromDataUri(value, folder);
  return value;
}

async function handleAPI(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/health') {
    try {
      await pingDb();
      return send(res, 200, { ok: true, database: 'mysql' });
    } catch (error) {
      return send(res, 503, { ok: false, error: 'Database unavailable', detail: error.message });
    }
  }

  if (req.method === 'GET' && url.pathname === '/api/content') {
    const content = await readPublicContent();
    const { messages, ...publicContent } = content;
    return send(res, 200, publicContent);
  }

  if (req.method === 'POST' && url.pathname === '/api/messages') {
    if (!originAllowedForPublicForm(req)) return send(res, 403, { error: 'Origin not allowed' });
    if (!rateLimit(contactRateMap, req.socket.remoteAddress, 5, 10 * 60 * 1000)) {
      return send(res, 429, { error: 'Too many inquiries. Please try again later.' });
    }
    try {
      const data = await readBody(req, 24 * 1024);
      if (String(data.website || data.companyWebsite || '').trim()) return send(res, 201, { ok: true });
      const name = String(data.name || '').trim().slice(0, 120);
      const email = String(data.email || '').trim().slice(0, 200).toLowerCase();
      const message = String(data.message || '').trim().slice(0, 5000);
      const channel = String(data.channel || 'contact_form').slice(0, 40);
      if (!name || !validEmail(email) || !message) return send(res, 400, { error: 'Please provide a valid name, email, and message.' });

      const today = kigaliDateString();
      const dayStart = new Date(`${today}T00:00:00+02:00`);
      const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+02:00`);
      if (channel === 'floating_email') {
        const [{ count }] = await query(
          `SELECT COUNT(*) AS count FROM contact_messages
           WHERE LOWER(email) = ? AND channel = 'floating_email' AND created_at >= ?`,
          [email, dayStart]
        );
        if (Number(count) >= 1) return send(res, 429, { error: 'One floating message per email address per day is allowed.' });
      } else {
        const [{ count }] = await query(
          `SELECT COUNT(*) AS count FROM contact_messages
           WHERE LOWER(email) = ? AND created_at >= ?`,
          [email, monthStart]
        );
        if (Number(count) >= 3) return send(res, 429, { error: 'This email has reached the monthly inquiry limit.' });
      }

      const [{ count: total }] = await query('SELECT COUNT(*) AS count FROM contact_messages');
      if (Number(total) >= MAX_CONTACTS) return send(res, 503, { error: 'The inquiry inbox is full. Please contact the company by email.' });

      const id = crypto.randomUUID();
      await query(
        `INSERT INTO contact_messages
         (id, name, email, organization, subject, message, category, service_id, service_name, channel)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, name, email,
          String(data.organization || '').trim().slice(0, 200) || null,
          String(data.subject || data.service || 'Website inquiry').trim().slice(0, 160) || null,
          message,
          String(data.category || 'general').slice(0, 40),
          String(data.serviceId || '').slice(0, 120) || null,
          String(data.serviceName || '').slice(0, 200) || null,
          channel
        ]
      );
      return send(res, 201, { ok: true });
    } catch (error) {
      return send(res, error.statusCode || 400, { error: error.statusCode === 413 ? 'Inquiry is too large.' : 'Unable to submit inquiry.' });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/analytics') {
    if (!originAllowedForPublicForm(req)) return send(res, 403, { error: 'Origin not allowed' });
    try {
      const data = await readBody(req, 4 * 1024);
      const visitorId = String(data.visitorId || '').trim();
      const pagePath = sanitizePagePath(data.pagePath);
      if (!/^[0-9a-f-]{36}$/i.test(visitorId) || !pagePath) return send(res, 400, { error: 'Invalid analytics payload.' });
      const visitDate = kigaliDateString();
      await query(
        `INSERT IGNORE INTO daily_visitors (visit_date, visitor_id, page_path) VALUES (?, ?, ?)`,
        [visitDate, visitorId, pagePath]
      );
      return send(res, 201, { ok: true });
    } catch (error) {
      return send(res, error.statusCode || 400, { error: 'Unable to record visit.' });
    }
  }

  if (!url.pathname.startsWith('/api/admin/')) return null;

  if (req.method === 'GET' && url.pathname === '/api/admin/session') {
    const current = auth(req);
    return send(res, 200, { authenticated: Boolean(current), csrf: current?.session.csrf || null, username: current?.session.username || null });
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/login') {
    if (!allowedOrigin(req)) return send(res, 403, { error: 'Origin not allowed' });
    if (!rateLimit(loginRateMap, req.socket.remoteAddress, 8, 15 * 60 * 1000)) {
      return send(res, 429, { error: 'Too many login attempts. Wait 15 minutes.' });
    }
    if (!(await adminReady())) return send(res, 503, { error: 'Admin account not configured. Run pnpm run setup-admin in the project folder first.' });
    try {
      const data = await readBody(req, 12 * 1024);
      const username = String(data.username || data.email || '').trim();
      const authedUser = await authenticateAdmin(username, String(data.password || ''));
      if (!authedUser) return send(res, 401, { error: 'Invalid username or password' });
      pruneExpired();
      if (sessionMap.size >= 1000) return send(res, 503, { error: 'Session capacity reached. Try again later.' });
      loginRateMap.delete(String(req.socket.remoteAddress || 'unknown').slice(0, 100));
      const token = crypto.randomBytes(32).toString('hex');
      const csrf = crypto.randomBytes(24).toString('hex');
      sessionMap.set(token, { csrf, created: Date.now(), username: authedUser });
      return send(res, 200, { ok: true, csrf, username: authedUser }, { 'Set-Cookie': sessionCookie(token) });
    } catch {
      return send(res, 400, { error: 'Unable to process sign-in.' });
    }
  }

  const current = auth(req);
  if (!current) return send(res, 401, { error: 'Authentication required' });

  if (req.method === 'POST' && url.pathname === '/api/admin/logout') {
    if (!requireCSRF(req, current)) return send(res, 403, { error: 'Invalid request' });
    sessionMap.delete(current.token);
    return send(res, 200, { ok: true }, { 'Set-Cookie': clearedCookie() });
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/account') {
    return send(res, 200, {
      username: current.session.username || process.env.ADMIN_USERNAME || '',
      notificationEmail: maskedEmail(process.env.ADMIN_NOTIFICATION_EMAIL),
      csrf: current.session.csrf
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/password') {
    if (!requireCSRF(req, current)) return send(res, 403, { error: 'Invalid request token' });
    try {
      const data = await readBody(req, 12 * 1024);
      const oldPassword = String(data.currentPassword || '');
      const newPassword = String(data.newPassword || '');
      const username = current.session.username || process.env.ADMIN_USERNAME;
      if (!(await authenticateAdmin(username, oldPassword))) return send(res, 401, { error: 'Current password is incorrect' });
      if (newPassword.length < 12 || newPassword.length > 128) return send(res, 400, { error: 'New password must be 12–128 characters.' });
      if (newPassword === oldPassword) return send(res, 400, { error: 'Choose a password different from your current one.' });
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.pbkdf2Sync(newPassword, salt, 310000, 32, 'sha256').toString('hex');
      const passwordHash = `${salt}:${hash}`;
      await upsertAdmin(username, passwordHash);
      setEnvValue('ADMIN_USERNAME', username);
      setEnvValue('ADMIN_PASSWORD_HASH', passwordHash);
      const notification = await sendSecurityNotification('KAVIS admin password changed', 'The KAVIS administrator password was changed. If you did not make this change, secure the administrator account immediately.');
      sessionMap.clear();
      return send(res, 200, { ok: true, notificationSent: notification.sent }, { 'Set-Cookie': clearedCookie() });
    } catch {
      return send(res, 400, { error: 'Unable to change password.' });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/username') {
    if (!requireCSRF(req, current)) return send(res, 403, { error: 'Invalid request token' });
    try {
      const data = await readBody(req, 12 * 1024);
      const currentPassword = String(data.currentPassword || '');
      const newUsername = String(data.newUsername || '').trim();
      const oldUsername = current.session.username || process.env.ADMIN_USERNAME;
      if (!(await authenticateAdmin(oldUsername, currentPassword))) return send(res, 401, { error: 'Current password is incorrect' });
      if (!/^[A-Za-z0-9_.-]{3,40}$/.test(newUsername)) return send(res, 400, { error: 'Username must be 3–40 characters and use letters, numbers, dots, underscores, or hyphens.' });
      if (newUsername === oldUsername) return send(res, 400, { error: 'Choose a username different from the current one.' });
      const rows = await query('SELECT password_hash FROM admins WHERE username = ? LIMIT 1', [oldUsername]);
      const passwordHash = rows[0]?.password_hash || process.env.ADMIN_PASSWORD_HASH;
      await query('DELETE FROM admins WHERE username = ?', [oldUsername]);
      await upsertAdmin(newUsername, passwordHash);
      setEnvValue('ADMIN_USERNAME', newUsername);
      const notification = await sendSecurityNotification('KAVIS admin username changed', `The KAVIS administrator username was changed.\n\nNew username: ${newUsername}\n\nIf you did not make this change, secure the administrator account immediately.`);
      sessionMap.clear();
      return send(res, 200, { ok: true, notificationSent: notification.sent }, { 'Set-Cookie': clearedCookie() });
    } catch {
      return send(res, 400, { error: 'Unable to change username.' });
    }
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/content') {
    const content = await readPublicContent();
    const messages = await loadMessages();
    return send(res, 200, { content: { ...content, messages }, csrf: current.session.csrf });
  }

  if (req.method === 'PUT' && url.pathname === '/api/admin/content') {
    if (!requireCSRF(req, current)) return send(res, 403, { error: 'Invalid request token' });
    try {
      const next = await readBody(req, MAX_CMS_BODY);
      const validationError = validateCMS(next);
      if (validationError) return send(res, 400, { error: validationError });
      const deletedIds = Array.isArray(next.deletedMessageIds)
        ? next.deletedMessageIds.filter(id => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id))
        : [];
      const safeContent = await externalizeMedia({ ...next, messages: undefined, deletedMessageIds: undefined });
      await writePublicContent(safeContent);

      if (deletedIds.length) {
        await query(`DELETE FROM contact_messages WHERE id IN (${deletedIds.map(() => '?').join(',')})`, deletedIds);
      }
      for (const message of next.messages || []) {
        if (!/^[0-9a-f-]{36}$/i.test(message.id || '')) continue;
        await query(
          `UPDATE contact_messages SET
            name = ?, email = ?, organization = ?, subject = ?, message = ?,
            category = ?, service_id = ?, service_name = ?,
            read_at = ?
           WHERE id = ?`,
          [
            String(message.name || '').slice(0, 120),
            String(message.email || '').slice(0, 200),
            message.organization || null,
            message.subject || null,
            String(message.message || ''),
            message.category || 'general',
            message.serviceId || null,
            message.serviceName || null,
            message.read ? new Date() : null,
            message.id
          ]
        );
      }
      const messages = await loadMessages();
      return send(res, 200, { ok: true, content: { ...safeContent, messages } });
    } catch (error) {
      console.error('CMS save failed:', error);
      return send(res, error.statusCode || 400, { error: error.statusCode === 413 ? 'CMS update is too large.' : (error.message || 'Unable to save CMS content.') });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/upload') {
    if (!requireCSRF(req, current)) return send(res, 403, { error: 'Invalid request token' });
    try {
      const contentType = req.headers['content-type'] || '';
      if (contentType.includes('application/json')) {
        const data = await readBody(req, MAX_UPLOAD);
        if (data.dataUri) {
          const urlPath = await saveUploadFromDataUri(String(data.dataUri), String(data.path || 'uploads'));
          return send(res, 201, { url: urlPath });
        }
        return send(res, 400, { error: 'Expected dataUri in JSON body.' });
      }
      const buffer = await readRawBody(req, MAX_UPLOAD);
      const mime = String(req.headers['x-file-type'] || 'application/octet-stream');
      if (!ALLOWED_MEDIA.has(mime)) return send(res, 400, { error: `Unsupported file type (${mime}).` });
      const max = mime.startsWith('video/') ? 45 * 1024 * 1024 : 10 * 1024 * 1024;
      if (buffer.length > max) return send(res, 413, { error: mime.startsWith('video/') ? 'Video must be 45 MB or smaller.' : 'Image must be 10 MB or smaller.' });
      const folder = String(url.searchParams.get('path') || req.headers['x-upload-path'] || 'uploads').replace(/[^a-zA-Z0-9/_-]/g, '').replace(/\.\./g, '') || 'uploads';
      const dir = path.join(uploadsDir, folder);
      fs.mkdirSync(dir, { recursive: true });
      const filename = `${crypto.randomUUID()}.${EXT_FOR[mime] || 'bin'}`;
      fs.writeFileSync(path.join(dir, filename), buffer);
      return send(res, 201, { url: `/uploads/${folder}/${filename}` });
    } catch (error) {
      return send(res, error.statusCode || 400, { error: error.message || 'Upload failed.' });
    }
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/analytics') {
    const rows = await query(
      'SELECT visit_date, visitor_id, page_path, created_at FROM daily_visitors ORDER BY created_at DESC LIMIT 5000'
    );
    return send(res, 200, {
      rows: rows.map(r => ({
        visit_date: r.visit_date instanceof Date ? r.visit_date.toISOString().slice(0, 10) : String(r.visit_date).slice(0, 10),
        visitor_id: r.visitor_id,
        page_path: r.page_path,
        created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at
      }))
    });
  }

  if (req.method === 'DELETE' && url.pathname === '/api/admin/analytics') {
    if (!requireCSRF(req, current)) return send(res, 403, { error: 'Invalid request token' });
    await query('DELETE FROM daily_visitors');
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Not found' });
}

function withinDirectory(directory, target) {
  const relative = path.relative(directory, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function contentTypeFor(extension) {
  return ({
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
    '.avif': 'image/avif', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
    '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8'
  })[extension] || 'application/octet-stream';
}

function serveUploads(req, res, url) {
  let requested;
  try { requested = decodeURIComponent(url.pathname.replace(/^\/uploads\/?/, '')); }
  catch { res.writeHead(400, securityHeaders()); res.end('Bad request'); return true; }
  if (!requested || requested.includes('\\') || requested.includes('\0') || requested.includes('..')) {
    res.writeHead(400, securityHeaders()); res.end('Bad request'); return true;
  }
  const file = path.resolve(uploadsDir, requested);
  if (!withinDirectory(uploadsDir, file) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, securityHeaders()); res.end('Not found'); return true;
  }
  const extension = path.extname(file).toLowerCase();
  res.writeHead(200, {
    ...securityHeaders(),
    'Content-Type': contentTypeFor(extension),
    'Cache-Control': 'public, max-age=31536000, immutable'
  });
  fs.createReadStream(file).pipe(res);
  return true;
}

function serveStatic(req, res, url) {
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(dist)) { res.writeHead(503, { ...securityHeaders(), 'Content-Type': 'text/plain' }); res.end('Build the frontend first (pnpm run build).'); return; }
  let requested;
  try { requested = decodeURIComponent(url.pathname); }
  catch { res.writeHead(400, securityHeaders()); res.end('Bad request'); return; }
  if (requested.includes('\\') || requested.includes('\0')) { res.writeHead(400, securityHeaders()); res.end('Bad request'); return; }
  if (requested === '/') requested = '/index.html';
  const file = path.resolve(dist, `.${requested}`);
  if (!withinDirectory(dist, file)) { res.writeHead(403, securityHeaders()); res.end('Forbidden'); return; }
  let target = file;
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) target = path.join(dist, 'index.html');
  if (!fs.existsSync(target)) { res.writeHead(404, securityHeaders()); res.end('Not found'); return; }
  const realDist = fs.realpathSync(dist), realTarget = fs.realpathSync(target);
  if (!withinDirectory(realDist, realTarget)) { res.writeHead(403, securityHeaders()); res.end('Forbidden'); return; }
  const extension = path.extname(target).toLowerCase();
  res.writeHead(200, {
    ...securityHeaders(),
    'Content-Type': contentTypeFor(extension),
    'Cache-Control': extension === '.html' ? 'no-store' : 'public, max-age=3600'
  });
  fs.createReadStream(target).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    pruneExpired();
    if (url.pathname.startsWith('/uploads/')) {
      serveUploads(req, res, url);
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      const handled = await handleAPI(req, res, url);
      if (handled === null) send(res, 404, { error: 'API route not found' });
      return;
    }
    serveStatic(req, res, url);
  } catch (error) {
    if (!res.headersSent) send(res, 500, { error: 'Server error' });
    else res.destroy();
    console.error('Request error:', error?.message || error);
  }
});

ensureDirs();
server.requestTimeout = 60_000;
server.headersTimeout = 30_000;
server.keepAliveTimeout = 5_000;

pingDb()
  .then(() => {
    server.listen(port, isProduction ? '0.0.0.0' : '127.0.0.1', () => {
      console.log(`Kavis CMS API listening at http://localhost:${port} (MySQL)`);
    });
  })
  .catch((error) => {
    console.error('Unable to connect to MySQL. Start Docker MySQL and run pnpm run db:init.', error.message);
    process.exit(1);
  });
