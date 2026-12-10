import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}
loadEnv(path.join(root, '.env'));

const source = process.argv[2];
if (!source || !fs.existsSync(source)) {
  console.error('Usage: node scripts/import-legacy-cms.js <path-to-cms.json>');
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(source, 'utf8'));
const { messages = [], ...publicContent } = raw || {};
const connection = await mysql.createConnection({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 13306),
  user: process.env.MYSQL_USER || 'kavis',
  password: process.env.MYSQL_PASSWORD || 'kavis',
  database: process.env.MYSQL_DATABASE || 'kavis',
  allowPublicKeyRetrieval: true
});

await connection.execute(
  `INSERT INTO site_settings (id, public_content) VALUES ('main', CAST(? AS JSON))
   ON DUPLICATE KEY UPDATE public_content = VALUES(public_content)`,
  [JSON.stringify(publicContent)]
);

let imported = 0;
for (const m of messages) {
  const id = String(m.id || crypto.randomUUID()).slice(0, 36);
  const created = m.receivedAt
    ? new Date(m.receivedAt).toISOString().slice(0, 19).replace('T', ' ')
    : new Date().toISOString().slice(0, 19).replace('T', ' ');
  const [result] = await connection.execute(
    `INSERT IGNORE INTO contact_messages
     (id, name, email, organization, subject, message, category, service_id, service_name, channel, read_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      String(m.name || '').slice(0, 120),
      String(m.email || '').slice(0, 200),
      m.organization || null,
      m.subject || null,
      String(m.message || ''),
      m.category || 'general',
      m.serviceId || null,
      m.serviceName || null,
      m.channel || 'contact_form',
      m.read ? created : null,
      created
    ]
  );
  if (result.affectedRows) imported++;
}

await connection.end();
console.log(`Imported CMS public content and ${imported} contact messages into MySQL.`);
