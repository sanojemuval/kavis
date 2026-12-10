import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}

loadEnv(path.join(projectRoot, '.env'));
loadEnv(path.join(projectRoot, '.env.local'));

const host = process.env.MYSQL_HOST || '127.0.0.1';
const port = Number(process.env.MYSQL_PORT || 13306);
const user = process.env.MYSQL_USER || 'kavis';
const password = process.env.MYSQL_PASSWORD || 'kavis';
const database = process.env.MYSQL_DATABASE || 'kavis';

const schemaPath = path.join(projectRoot, 'mysql', 'schema.sql');
const schemaSql = fs.readFileSync(schemaPath, 'utf8');

const connection = await mysql.createConnection({
  host,
  port,
  user,
  password,
  database,
  multipleStatements: true,
  allowPublicKeyRetrieval: true
});

try {
  await connection.query(schemaSql);
  const cmsPath = path.join(projectRoot, 'data', 'cms.json');
  if (fs.existsSync(cmsPath)) {
    const raw = JSON.parse(fs.readFileSync(cmsPath, 'utf8'));
    const { messages = [], ...publicContent } = raw || {};
    await connection.execute(
      `INSERT INTO \`${database}\`.site_settings (id, public_content)
       VALUES ('main', CAST(? AS JSON))
       ON DUPLICATE KEY UPDATE public_content = VALUES(public_content)`,
      [JSON.stringify(publicContent)]
    );
    for (const m of messages) {
      const id = String(m.id || crypto.randomUUID()).slice(0, 36);
      const created = m.receivedAt
        ? new Date(m.receivedAt).toISOString().slice(0, 19).replace('T', ' ')
        : new Date().toISOString().slice(0, 19).replace('T', ' ');
      await connection.execute(
        `INSERT IGNORE INTO \`${database}\`.contact_messages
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
    }
    console.log(`Imported legacy data/cms.json (${messages.length} messages).`);
  }
  console.log(`MySQL schema ready on ${host}:${port}/${database}`);
} finally {
  await connection.end();
}
