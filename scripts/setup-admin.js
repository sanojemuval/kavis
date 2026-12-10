import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env');

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}

loadEnv(envPath);
loadEnv(path.join(root, '.env.local'));

const username = process.env.ADMIN_USERNAME || process.env.ADMIN_INITIAL_USERNAME || 'kavisAdmin';
const password = process.env.ADMIN_INITIAL_PASSWORD || crypto.randomBytes(18).toString('base64url');
const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.pbkdf2Sync(password, salt, 310000, 32, 'sha256').toString('hex');
const passwordHash = `${salt}:${hash}`;

const mysqlConfig = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 13306),
  user: process.env.MYSQL_USER || 'kavis',
  password: process.env.MYSQL_PASSWORD || 'kavis',
  database: process.env.MYSQL_DATABASE || 'kavis',
  allowPublicKeyRetrieval: true
};

const envLines = {
  MYSQL_HOST: mysqlConfig.host,
  MYSQL_PORT: String(mysqlConfig.port),
  MYSQL_USER: mysqlConfig.user,
  MYSQL_PASSWORD: mysqlConfig.password,
  MYSQL_DATABASE: mysqlConfig.database,
  USE_DOCKER_MYSQL: process.env.USE_DOCKER_MYSQL || '1',
  API_PORT: process.env.API_PORT || '4174',
  NODE_ENV: process.env.NODE_ENV || 'development',
  ADMIN_USERNAME: username,
  ADMIN_PASSWORD_HASH: passwordHash,
  ADMIN_NOTIFICATION_EMAIL: process.env.ADMIN_NOTIFICATION_EMAIL || '',
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  RESEND_FROM: process.env.RESEND_FROM || ''
};

const existing = fs.existsSync(envPath)
  ? Object.fromEntries(
    fs.readFileSync(envPath, 'utf8').split(/\r?\n/).filter(Boolean).map(line => {
      const i = line.indexOf('=');
      return i > 0 ? [line.slice(0, i), line.slice(i + 1)] : null;
    }).filter(Boolean)
  )
  : {};

const merged = { ...existing, ...envLines };
fs.writeFileSync(envPath, Object.entries(merged).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
try { fs.chmodSync(envPath, 0o600); } catch { /* ignore */ }

try {
  const mysql = await import('mysql2/promise');
  const connection = await mysql.createConnection(mysqlConfig);
  await connection.execute(
    `INSERT INTO admins (username, password_hash) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)`,
    [username, passwordHash]
  );
  await connection.end();
  console.log('\nKAVIS ADMIN ACCOUNT CREATED (MySQL + .env)\n-------------------------');
} catch (error) {
  console.log('\nKAVIS ADMIN ACCOUNT WRITTEN TO .env\n-------------------------');
  console.warn('Could not upsert MySQL admins row (is MySQL running and db:init applied?):', error.message);
  console.warn('Login will still work from ADMIN_* env values once the API can reach MySQL for CMS data.');
}

console.log(`Username: ${username}`);
if (process.env.ADMIN_INITIAL_PASSWORD) console.log('Password: set from ADMIN_INITIAL_PASSWORD environment variable (not shown).');
else console.log(`Password: ${password}`);
console.log('Credential file .env was updated and must never be committed.\n');
