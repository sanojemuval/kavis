import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(root, '.env'));
const isProduction = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || process.env.API_PORT || 4174);
const dataDir = path.join(root, 'data');
const cmsPath = path.join(dataDir, 'cms.json');
const backupsDir = path.join(dataDir, 'backups');
const sessionMap = new Map();
const loginRateMap = new Map();
const contactRateMap = new Map();
const cookieName = 'kavis_admin_session';
const SESSION_MS = 8 * 60 * 60 * 1000;
const MAX_CMS_BODY = 12 * 1024 * 1024;
const MAX_IMAGE_DATA = 6 * 1024 * 1024;
const MAX_VIDEO_DATA = 4.2 * 1024 * 1024;
const MAX_CONTACTS = 5000;


const defaultContent = {
  services: [
    { id: 'svc-audit', title: 'Audit & Assurance', desc: 'Independent audit and assurance services that support accountability, compliance, and confidence in reporting.', details: ['Statutory audits', 'Performance audits', 'Compliance and internal audits', 'Forensic audit engagements'] },
    { id: 'svc-tax', title: 'Tax & Accounting Services', desc: 'Tax compliance and accounting support to help organizations maintain accurate records and meet obligations.', details: ['Tax compliance and advisory', 'Accounting services', 'Financial records and reporting', 'Tax planning support'] },
    { id: 'svc-advisory', title: 'Business Consulting & Advisory', desc: 'Practical consulting and advisory support tailored to organizational needs and business goals.', details: ['Human resource management consulting', 'Project management advisory', 'Risk management', 'Legal compliance support', 'Corporate training'] }
  ],
  board: [], management: [], partners: [], clients: [], gallery: [], jobs: [], messages: [],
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
function ensure() {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });
  if (!fs.existsSync(cmsPath)) writeCMS(defaultContent);
}
function readCMS() {
  ensure();
  try { return JSON.parse(fs.readFileSync(cmsPath, 'utf8')); }
  catch { return structuredClone(defaultContent); }
}
function writeCMS(content) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });
  const raw = JSON.stringify(content, null, 2);
  if (fs.existsSync(cmsPath)) {
    const backup = path.join(backupsDir, `cms-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.json`);
    fs.copyFileSync(cmsPath, backup);
    const backups = fs.readdirSync(backupsDir).filter(name => name.endsWith('.json')).sort().reverse();
    backups.slice(12).forEach(name => fs.rmSync(path.join(backupsDir, name), { force: true }));
  }
  const temp = `${cmsPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(temp, raw, { mode: 0o600 });
  fs.renameSync(temp, cmsPath);
}
function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https: blob:; media-src 'self' https://*.supabase.co blob:; object-src 'none'; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.supabase.in wss://*.supabase.in; frame-src https://maps.google.com https://www.google.com https://maps.googleapis.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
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
function allowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = req.headers.host || '';
    if (isProduction) return parsed.protocol === 'https:' && parsed.host === host;
    return parsed.host === host && ['http:', 'https:'].includes(parsed.protocol);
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
function passwordCheck(password) {
  const storedHash = process.env.ADMIN_PASSWORD_HASH || '';
  const [salt, stored] = storedHash.split(':');
  if (!salt || !stored || !/^[a-f\d]{64}$/i.test(stored)) return false;
  const computed = crypto.pbkdf2Sync(password, salt, 310000, 32, 'sha256');
  const expected = Buffer.from(stored, 'hex');
  return computed.length === expected.length && crypto.timingSafeEqual(computed, expected);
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
function adminReady() { return Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD_HASH); }
function setEnvValue(key, value) {
  const file = path.join(root, '.env');
  const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(line => line && !line.startsWith(`${key}=`)) : [];
  lines.push(`${key}=${value}`);
  fs.writeFileSync(file, `${lines.join('\n')}\n`, { mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch { /* platform may not support POSIX modes */ }
  process.env[key] = value;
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
function validateImageData(value) {
  if (!value || typeof value !== 'string') return true;
  if (!value.startsWith('data:image/')) return false;
  if (value.length > MAX_IMAGE_DATA) return false;
  return /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}
function validateVideoData(value) {
  if (!value || typeof value !== 'string') return true;
  if (value.length > MAX_VIDEO_DATA) return false;
  return /^data:video\/(?:mp4|webm);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}
function validateCMS(cms) {
  if (!cms || typeof cms !== 'object' || Array.isArray(cms)) return 'CMS must be an object.';
  if (!Array.isArray(cms.services)) return 'Services must be an array.';
  const limits = { services: 100, board: 100, management: 100, partners: 500, clients: 500, gallery: 500, jobs: 200, messages: MAX_CONTACTS };
  for (const [key, max] of Object.entries(limits)) {
    if (cms[key] !== undefined && (!Array.isArray(cms[key]) || cms[key].length > max)) return `Invalid ${key} collection.`;
    for (const item of cms[key] || []) if (!item || typeof item !== 'object' || Array.isArray(item)) return `Invalid item in ${key}.`;
  }
  if (!cms.settings || typeof cms.settings !== 'object' || Array.isArray(cms.settings)) return 'Settings must be an object.';
  for (const key of Object.keys(cms.settings)) {
    const value = cms.settings[key];
    if (typeof value === 'string' && !['heroVideoData','innerBackgroundVideoData'].includes(key) && value.length > 12000) return `Settings field ${key} is too long.`;
  }
  for (const key of ['logoData', 'heroData', 'innerBackgroundImageData']) if (!validateImageData(cms.settings[key])) return `Invalid or oversized image in ${key}.`;
  for (const key of ['heroVideoData', 'innerBackgroundVideoData']) if (!validateVideoData(cms.settings[key])) return `Invalid or oversized video in ${key}.`;
  const inspectContent = (value, depth = 0) => {
    if (depth > 8) return false;
    if (typeof value === 'string') return value.startsWith('data:image/') ? validateImageData(value) : value.startsWith('data:video/') ? validateVideoData(value) : value.length <= 12000;
    if (Array.isArray(value)) return value.every(item => inspectContent(item, depth + 1));
    if (value && typeof value === 'object') {
      if (Object.keys(value).some(key => ['__proto__', 'prototype', 'constructor'].includes(key))) return false;
      return Object.values(value).every(item => inspectContent(item, depth + 1));
    }
    return true;
  };
  if (!inspectContent(cms)) return 'One or more content fields or image uploads are invalid or too large.';
  if (Array.isArray(cms.messages)) {
    for (const m of cms.messages) {
      if (String(m.message || '').length > 5000 || String(m.email || '').length > 200 || String(m.name || '').length > 120) return 'Invalid message record.';
    }
  }
  if (Buffer.byteLength(JSON.stringify(cms)) > MAX_CMS_BODY) return 'CMS content is too large. Remove or compress some images.';
  return null;
}
async function handleAPI(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/health') return send(res, 200, { ok: true });
  if (req.method === 'GET' && url.pathname === '/api/content') {
    const content = readCMS();
    const { messages, ...publicContent } = content;
    return send(res, 200, publicContent);
  }
  if (req.method === 'POST' && url.pathname === '/api/messages') {
    if (!originAllowedForPublicForm(req)) return send(res, 403, { error: 'Origin not allowed' });
    if (!rateLimit(contactRateMap, req.socket.remoteAddress, 5, 10 * 60 * 1000)) return send(res, 429, { error: 'Too many inquiries. Please try again later.' });
    try {
      const data = await readBody(req, 24 * 1024);
      if (String(data.website || data.companyWebsite || '').trim()) return send(res, 201, { ok: true }); // honeypot
      const item = {
        id: `msg-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        name: String(data.name || '').trim().slice(0, 120),
        email: String(data.email || '').trim().slice(0, 200),
        organization: String(data.organization || '').trim().slice(0, 200),
        subject: String(data.subject || data.service || 'Website inquiry').trim().slice(0, 160),
        message: String(data.message || '').trim().slice(0, 5000),
        receivedAt: new Date().toISOString(), read: false
      };
      if (!item.name || !validEmail(item.email) || !item.message) return send(res, 400, { error: 'Please provide a valid name, email, and message.' });
      const content = readCMS();
      if ((content.messages || []).length >= MAX_CONTACTS) return send(res, 503, { error: 'The inquiry inbox is full. Please contact the company by email.' });
      content.messages = [...(content.messages || []), item];
      writeCMS(content);
      return send(res, 201, { ok: true });
    } catch (error) { return send(res, error.statusCode || 400, { error: error.statusCode === 413 ? 'Inquiry is too large.' : 'Unable to submit inquiry.' }); }
  }
  if (!url.pathname.startsWith('/api/admin/')) return null;
  if (req.method === 'GET' && url.pathname === '/api/admin/session') {
    const current = auth(req);
    return send(res, 200, { authenticated: Boolean(current), csrf: current?.session.csrf || null });
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/login') {
    if (!allowedOrigin(req)) return send(res, 403, { error: 'Origin not allowed' });
    if (!rateLimit(loginRateMap, req.socket.remoteAddress, 8, 15 * 60 * 1000)) return send(res, 429, { error: 'Too many login attempts. Wait 15 minutes.' });
    if (!adminReady()) return send(res, 503, { error: 'Admin account not configured. Run npm run setup-admin in the project folder first.' });
    try {
      const data = await readBody(req, 12 * 1024);
      if (String(data.username || '') !== process.env.ADMIN_USERNAME || !passwordCheck(String(data.password || ''))) return send(res, 401, { error: 'Invalid username or password' });
      pruneExpired();
      if (sessionMap.size >= 1000) return send(res, 503, { error: 'Session capacity reached. Try again later.' });
      // Reset the failed-attempt counter after a successful authentication.
      loginRateMap.delete(String(req.socket.remoteAddress || 'unknown').slice(0, 100));
      const token = crypto.randomBytes(32).toString('hex');
      const csrf = crypto.randomBytes(24).toString('hex');
      sessionMap.set(token, { csrf, created: Date.now() });
      return send(res, 200, { ok: true, csrf }, { 'Set-Cookie': sessionCookie(token) });
    } catch (error) { return send(res, error.statusCode || 400, { error: 'Unable to process sign-in.' }); }
  }
  const current = auth(req);
  if (!current) return send(res, 401, { error: 'Authentication required' });
  if (req.method === 'POST' && url.pathname === '/api/admin/password') {
    if (!requireCSRF(req, current)) return send(res, 403, { error: 'Invalid request token' });
    if (!fs.existsSync(path.join(root, '.env'))) return send(res, 400, { error: 'Password rotation requires credentials in the project .env file.' });
    try {
      const data = await readBody(req, 12 * 1024);
      const oldPassword = String(data.currentPassword || ''), newPassword = String(data.newPassword || '');
      if (!passwordCheck(oldPassword)) return send(res, 401, { error: 'Current password is incorrect' });
      if (newPassword.length < 12 || newPassword.length > 128) return send(res, 400, { error: 'New password must be 12–128 characters.' });
      if (newPassword === oldPassword) return send(res, 400, { error: 'Choose a password different from your current one.' });
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.pbkdf2Sync(newPassword, salt, 310000, 32, 'sha256').toString('hex');
      setEnvValue('ADMIN_PASSWORD_HASH', `${salt}:${hash}`);
      const notification = await sendSecurityNotification('KAVIS admin password changed', 'The KAVIS administrator password was changed. If you did not make this change, secure the administrator account immediately.');
      sessionMap.clear();
      return send(res, 200, { ok: true, notificationSent: notification.sent }, { 'Set-Cookie': clearedCookie() });
    } catch { return send(res, 400, { error: 'Unable to change password.' }); }
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/logout') {
    if (!requireCSRF(req, current)) return send(res, 403, { error: 'Invalid request' });
    sessionMap.delete(current.token);
    return send(res, 200, { ok: true }, { 'Set-Cookie': clearedCookie() });
  }
  if (req.method === 'GET' && url.pathname === '/api/admin/account') return send(res, 200, { username: process.env.ADMIN_USERNAME || '', notificationEmail: maskedEmail(process.env.ADMIN_NOTIFICATION_EMAIL), csrf: current.session.csrf });
  if (req.method === 'POST' && url.pathname === '/api/admin/username') {
    if (!requireCSRF(req, current)) return send(res, 403, { error: 'Invalid request token' });
    try {
      const data = await readBody(req, 12 * 1024);
      const currentPassword = String(data.currentPassword || ''), newUsername = String(data.newUsername || '').trim();
      if (!passwordCheck(currentPassword)) return send(res, 401, { error: 'Current password is incorrect' });
      if (!/^[A-Za-z0-9_.-]{3,40}$/.test(newUsername)) return send(res, 400, { error: 'Username must be 3–40 characters and use letters, numbers, dots, underscores, or hyphens.' });
      if (newUsername === process.env.ADMIN_USERNAME) return send(res, 400, { error: 'Choose a username different from the current one.' });
      setEnvValue('ADMIN_USERNAME', newUsername);
      const notification = await sendSecurityNotification('KAVIS admin username changed', `The KAVIS administrator username was changed.

New username: ${newUsername}

If you did not make this change, secure the administrator account immediately.`);
      sessionMap.clear();
      return send(res, 200, { ok: true, notificationSent: notification.sent }, { 'Set-Cookie': clearedCookie() });
    } catch { return send(res, 400, { error: 'Unable to change username.' }); }
  }
  if (req.method === 'GET' && url.pathname === '/api/admin/content') return send(res, 200, { content: readCMS(), csrf: current.session.csrf });
  if (req.method === 'PUT' && url.pathname === '/api/admin/content') {
    if (!requireCSRF(req, current)) return send(res, 403, { error: 'Invalid request token' });
    try {
      const next = await readBody(req, MAX_CMS_BODY);
      const validationError = validateCMS(next);
      if (validationError) return send(res, 400, { error: validationError });
      const previous = readCMS();
      const incoming = Array.isArray(next.messages) ? next.messages : (previous.messages || []);
      const deletedIds = Array.isArray(next.deletedMessageIds) ? next.deletedMessageIds.filter(id => typeof id === 'string') : [];
      const mergedMessages = (previous.messages || []).filter(m => !deletedIds.includes(m.id)).map(m => incoming.find(x => x.id === m.id) || m);
      incoming.forEach(m => { if (!(previous.messages || []).some(x => x.id === m.id) && !deletedIds.includes(m.id)) mergedMessages.push(m); });
      next.messages = mergedMessages;
      delete next.deletedMessageIds;
      const finalError = validateCMS(next);
      if (finalError) return send(res, 400, { error: finalError });
      writeCMS(next);
      return send(res, 200, { ok: true });
    } catch (error) { return send(res, error.statusCode || 400, { error: error.statusCode === 413 ? 'CMS update is too large.' : 'Unable to save CMS content.' }); }
  }
  return send(res, 404, { error: 'Not found' });
}
function withinDirectory(directory, target) {
  const relative = path.relative(directory, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
function serveStatic(req, res, url) {
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(dist)) { res.writeHead(503, { ...securityHeaders(), 'Content-Type': 'text/plain' }); res.end('Build the frontend first (npm run build).'); return; }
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
  // Resolve symlinks as well as dot-segments before serving.
  const realDist = fs.realpathSync(dist), realTarget = fs.realpathSync(target);
  if (!withinDirectory(realDist, realTarget)) { res.writeHead(403, securityHeaders()); res.end('Forbidden'); return; }
  const extension = path.extname(target).toLowerCase();
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8' };
  res.writeHead(200, { ...securityHeaders(), 'Content-Type': types[extension] || 'application/octet-stream', 'Cache-Control': extension === '.html' ? 'no-store' : 'public, max-age=3600' });
  fs.createReadStream(target).pipe(res);
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    pruneExpired();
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
ensure();
server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
server.keepAliveTimeout = 5_000;
server.listen(port, isProduction ? '0.0.0.0' : '127.0.0.1', () => console.log(`Kavis CMS API listening at http://localhost:${port}`));
