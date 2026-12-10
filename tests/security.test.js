import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import net from 'node:net';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const hasMysqlDriver = (() => {
  try { require.resolve('mysql2'); return true; } catch { return false; }
})();

let tempRoot, port, origin, host, password, serverProcess, mysqlReady = false;

async function freePort() {
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const value = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return value;
}
function request(pathname, method = 'GET', headers = {}, body = undefined) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: pathname, method, headers: { Host: host, ...headers } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}
async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      const result = await request('/api/health');
      if (result.status === 200) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Test server did not start');
}

async function ensureMysql() {
  if (!hasMysqlDriver) return false;
  try {
    const mysql = await import('mysql2/promise');
    const connection = await mysql.createConnection({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number(process.env.MYSQL_PORT || 13306),
      user: process.env.MYSQL_USER || 'kavis',
      password: process.env.MYSQL_PASSWORD || 'kavis',
      database: process.env.MYSQL_DATABASE || 'kavis',
      allowPublicKeyRetrieval: true
    });
    await connection.query('SELECT 1');
    await connection.end();
    return true;
  } catch {
    return false;
  }
}

before(async () => {
  mysqlReady = await ensureMysql();
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kavis-sec-test-'));
  fs.mkdirSync(path.join(tempRoot, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(tempRoot, 'src/server'), { recursive: true });
  fs.mkdirSync(path.join(tempRoot, 'dist'), { recursive: true });
  fs.mkdirSync(path.join(tempRoot, 'dist-secret'), { recursive: true });
  fs.mkdirSync(path.join(tempRoot, 'uploads'), { recursive: true });
  fs.copyFileSync(path.resolve('server.js'), path.join(tempRoot, 'server.js'));
  fs.copyFileSync(path.resolve('src/server/db.js'), path.join(tempRoot, 'src/server/db.js'));
  fs.copyFileSync(path.resolve('scripts/setup-admin.js'), path.join(tempRoot, 'scripts/setup-admin.js'));
  fs.copyFileSync(path.resolve('mysql/schema.sql'), path.join(tempRoot, 'schema.sql'));
  fs.writeFileSync(path.join(tempRoot, 'package.json'), JSON.stringify({ type: 'module', dependencies: { mysql2: '^3.26.6' } }));
  fs.writeFileSync(path.join(tempRoot, 'dist/index.html'), 'test-homepage');
  fs.writeFileSync(path.join(tempRoot, 'dist-secret/private.txt'), 'private-marker');

  // Reuse the workspace mysql2 install via a symlink for the temp server.
  const workspaceMysql = path.resolve('node_modules/mysql2');
  if (fs.existsSync(workspaceMysql)) {
    fs.mkdirSync(path.join(tempRoot, 'node_modules'), { recursive: true });
    fs.symlinkSync(workspaceMysql, path.join(tempRoot, 'node_modules/mysql2'), 'dir');
  }

  const setupEnv = {
    ...process.env,
    ADMIN_USERNAME: 'admin',
    ADMIN_INITIAL_PASSWORD: '',
    MYSQL_HOST: process.env.MYSQL_HOST || '127.0.0.1',
    MYSQL_PORT: process.env.MYSQL_PORT || '13306',
    MYSQL_USER: process.env.MYSQL_USER || 'kavis',
    MYSQL_PASSWORD: process.env.MYSQL_PASSWORD || 'kavis',
    MYSQL_DATABASE: process.env.MYSQL_DATABASE || 'kavis'
  };
  const setupOutput = execFileSync(process.execPath, ['scripts/setup-admin.js'], {
    cwd: tempRoot,
    encoding: 'utf8',
    env: setupEnv
  });
  password = setupOutput.match(/Password: (.+)/)?.[1]?.trim();
  assert.ok(password, 'setup script should generate a password');

  if (!mysqlReady) return;

  // Reset volatile tables for a clean suite.
  const mysql = await import('mysql2/promise');
  const connection = await mysql.createConnection({
    host: setupEnv.MYSQL_HOST,
    port: Number(setupEnv.MYSQL_PORT),
    user: setupEnv.MYSQL_USER,
    password: setupEnv.MYSQL_PASSWORD,
    database: setupEnv.MYSQL_DATABASE,
    allowPublicKeyRetrieval: true,
    multipleStatements: true
  });
  await connection.query(fs.readFileSync(path.join(tempRoot, 'schema.sql'), 'utf8'));
  await connection.execute('DELETE FROM contact_messages');
  await connection.execute('DELETE FROM daily_visitors');
  await connection.execute(
    `INSERT INTO admins (username, password_hash) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)`,
    ['admin', fs.readFileSync(path.join(tempRoot, '.env'), 'utf8').match(/ADMIN_PASSWORD_HASH=(.*)/)?.[1]?.trim()]
  );
  await connection.end();

  port = await freePort();
  host = `kavis-test.local:${port}`;
  origin = `https://${host}`;
  serverProcess = spawn(process.execPath, ['server.js'], {
    cwd: tempRoot,
    env: {
      ...setupEnv,
      NODE_ENV: 'production',
      API_PORT: String(port),
      ADMIN_USERNAME: 'admin'
    },
    stdio: 'ignore'
  });
  await waitForServer();
});

after(() => {
  if (serverProcess && !serverProcess.killed) serverProcess.kill('SIGTERM');
  if (tempRoot) fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('production headers, public content, and traversal defense', async (t) => {
  if (!mysqlReady) return t.skip('MySQL is not available');
  let res = await request('/api/health');
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.body.toString()).database, 'mysql');
  assert.equal(res.headers['x-frame-options'], 'DENY');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.ok(res.headers['content-security-policy']);
  assert.match(res.headers['content-security-policy'], /object-src 'none'/);
  assert.match(res.headers['content-security-policy'], /connect-src 'self'/);
  assert.ok(res.headers['strict-transport-security']);
  res = await request('/api/content');
  const content = JSON.parse(res.body.toString());
  assert.equal(content.services.length, 3);
  assert.equal(content.settings.email, 'kavispartners@gmail.com');
  assert.ok(!('messages' in content));
  res = await request('/..%2fdist-secret%2fprivate.txt');
  assert.ok(!res.body.toString().includes('private-marker'));
});

test('public inquiry validation, origin check, honeypot, and rate limiting', async (t) => {
  if (!mysqlReady) return t.skip('MySQL is not available');
  const json = data => JSON.stringify(data);
  const baseHeaders = { Origin: origin, 'Content-Type': 'application/json' };
  let res = await request('/api/messages', 'POST', { ...baseHeaders, Origin: 'https://attacker.invalid' }, json({ name: 'Spam', email: 'spam@example.org', message: 'Spam' }));
  assert.equal(res.status, 403);
  res = await request('/api/messages', 'POST', baseHeaders, json({ name: 'Bot', email: 'bot@example.org', message: 'Bot text', website: 'filled by bot' }));
  assert.equal(res.status, 201);
  res = await request('/api/messages', 'POST', baseHeaders, json({ name: 'Bad email', email: 'not-an-email', message: 'Message' }));
  assert.equal(res.status, 400);
  const valid = { name: 'Smoke Visitor', email: 'visitor@example.org', organization: 'Test Org', message: 'Testing inquiry' };
  for (let i = 0; i < 3; i++) {
    res = await request('/api/messages', 'POST', baseHeaders, json(valid));
    assert.equal(res.status, 201);
  }
  res = await request('/api/messages', 'POST', baseHeaders, json(valid));
  assert.equal(res.status, 429);
});

test('admin auth, CSRF, private inbox, CMS validation and message deletion', async (t) => {
  if (!mysqlReady) return t.skip('MySQL is not available');
  const baseHeaders = { Origin: origin, 'Content-Type': 'application/json' };
  let res = await request('/api/admin/login', 'POST', baseHeaders, JSON.stringify({ username: 'admin', password: 'wrong' }));
  assert.equal(res.status, 401);
  res = await request('/api/admin/login', 'POST', baseHeaders, JSON.stringify({ username: 'admin', password }));
  assert.equal(res.status, 200);
  const login = JSON.parse(res.body.toString());
  const cookie = res.headers['set-cookie']?.[0];
  assert.ok(cookie?.includes('HttpOnly'));
  assert.ok(cookie?.includes('Secure'));
  const cookieValue = cookie.split(';')[0];
  res = await request('/api/admin/content', 'GET', { Cookie: cookieValue });
  assert.equal(res.status, 200);
  const cms = JSON.parse(res.body.toString()).content;
  assert.equal(cms.messages.length, 3);
  res = await request('/api/admin/content', 'GET');
  assert.equal(res.status, 401);
  res = await request('/api/admin/content', 'PUT', { ...baseHeaders, Cookie: cookieValue, 'X-CSRF-Token': 'invalid' }, JSON.stringify(cms));
  assert.equal(res.status, 403);
  res = await request('/api/admin/content', 'PUT', { ...baseHeaders, Cookie: cookieValue, 'X-CSRF-Token': login.csrf }, JSON.stringify({ services: 'bad' }));
  assert.equal(res.status, 400);
  res = await request('/api/admin/content', 'PUT', { ...baseHeaders, Cookie: cookieValue, 'X-CSRF-Token': login.csrf }, JSON.stringify({ ...cms, messages: [], deletedMessageIds: cms.messages.map(m => m.id) }));
  assert.equal(res.status, 200);
  res = await request('/api/admin/content', 'GET', { Cookie: cookieValue });
  assert.equal(JSON.parse(res.body.toString()).content.messages.length, 0);
  res = await request('/api/content');
  assert.ok(!('messages' in JSON.parse(res.body.toString())));
});

test('admin credential changes verify current password, update values, and invalidate sessions', async (t) => {
  if (!mysqlReady) return t.skip('MySQL is not available');
  const baseHeaders = { Origin: origin, 'Content-Type': 'application/json' };
  let res = await request('/api/admin/login', 'POST', baseHeaders, JSON.stringify({ username: 'admin', password }));
  assert.equal(res.status, 200);
  const login = JSON.parse(res.body.toString());
  const cookie = res.headers['set-cookie']?.[0]?.split(';')[0];
  assert.ok(cookie);
  const newPassword = 'TestOnly-NewPass-9876';
  res = await request('/api/admin/password', 'POST', { ...baseHeaders, Cookie: cookie, 'X-CSRF-Token': login.csrf }, JSON.stringify({ currentPassword: password, newPassword }));
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.body.toString()).notificationSent, false);
  res = await request('/api/admin/content', 'GET', { Cookie: cookie });
  assert.equal(res.status, 401, 'password change must invalidate active session');
  res = await request('/api/admin/login', 'POST', baseHeaders, JSON.stringify({ username: 'admin', password }));
  assert.equal(res.status, 401, 'old password must no longer work');
  res = await request('/api/admin/login', 'POST', baseHeaders, JSON.stringify({ username: 'admin', password: newPassword }));
  assert.equal(res.status, 200);
  const login2 = JSON.parse(res.body.toString());
  const cookie2 = res.headers['set-cookie']?.[0]?.split(';')[0];
  res = await request('/api/admin/username', 'POST', { ...baseHeaders, Cookie: cookie2, 'X-CSRF-Token': login2.csrf }, JSON.stringify({ currentPassword: newPassword, newUsername: 'admin-renamed' }));
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.body.toString()).notificationSent, false);
  res = await request('/api/admin/login', 'POST', baseHeaders, JSON.stringify({ username: 'admin-renamed', password: newPassword }));
  assert.equal(res.status, 200, 'new username should be accepted with the current password');
});

test('MySQL schema defines CMS, contacts, analytics, and admins', () => {
  const schema = fs.readFileSync(path.resolve('mysql/schema.sql'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS site_settings/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS contact_messages/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS daily_visitors/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS admins/);
  assert.match(schema, /UNIQUE KEY uq_daily_visitor_page/);
});

test('deployment CSP blocks object embeds and keeps connect-src self', () => {
  const server = fs.readFileSync(path.resolve('server.js'), 'utf8');
  const vercel = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'));
  assert.ok(server.includes("media-src 'self' blob:"));
  assert.ok(server.includes("connect-src 'self'"));
  assert.ok(server.includes("object-src 'none'"));
  const deployedCsp = vercel.headers[0].headers.find(h => h.key === 'Content-Security-Policy')?.value || '';
  assert.ok(deployedCsp.includes("media-src 'self' blob:"));
  assert.ok(deployedCsp.includes("connect-src 'self'"));
  assert.ok(deployedCsp.includes("object-src 'none'"));
  assert.ok(!deployedCsp.includes('supabase.co'));
});

test('frontend media allow-list matches server upload allow-list', () => {
  const frontend = fs.readFileSync(path.resolve('src/lib/cms.js'), 'utf8');
  const server = fs.readFileSync(path.resolve('server.js'), 'utf8');
  for (const mime of ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'video/mp4', 'video/webm', 'video/quicktime']) {
    assert.ok(frontend.includes(`'${mime}'`), `frontend should allow ${mime}`);
    assert.ok(server.includes(`'${mime}'`), `server should allow ${mime}`);
  }
});

test('Settings jump links resolve, section panels are grouped, and map coordinates are bounded', () => {
  const source = fs.readFileSync(path.resolve('src/main.jsx'), 'utf8');
  const links = [...source.matchAll(/\['[^']+',\s*'settings-[a-z]+'\]/g)].map(match => match[0].match(/'settings-[a-z]+'/)[0].slice(1, -1));
  const targets = [...source.matchAll(/id=['\"](settings-[a-z]+)['\"]/g)].map(match => match[1]);
  for (const id of ['settings-brand', 'settings-home', 'settings-navigation', 'settings-services', 'settings-clients', 'settings-gallery', 'settings-contact', 'settings-careers', 'settings-seo', 'settings-media', 'settings-map']) {
    assert.ok(targets.includes(id), `missing settings anchor: ${id}`);
    assert.ok(links.includes(id), `missing settings jump link: ${id}`);
  }
  assert.ok(source.includes('validMapCoordinates(s.mapLatitude,s.mapLongitude)'), 'admin map preview should use coordinate validation');
  assert.ok(source.includes('validMapCoordinates(cms.settings?.mapLatitude,cms.settings?.mapLongitude)'), 'public floating map should use coordinate validation');
  assert.ok(source.includes('min="-90" max="90"'), 'latitude input should be bounded');
  assert.ok(source.includes('min="-180" max="180"'), 'longitude input should be bounded');
  assert.ok(source.includes('className="settings-group-card"'), 'settings should use grouped section panels');
  assert.ok(links.includes('settings-media'), 'jump navigation should include Media');
});

test('navigation ordering preserves stable page IDs and page destinations', () => {
  const source = fs.readFileSync(path.resolve('src/main.jsx'), 'utf8');
  assert.match(source, /const pageIds=\['home','about','governance','clients','gallery','services','contact','careers'\]/);
  assert.match(source, /const move=\(id,delta\)=>\{const next=\[\.\.\.current\]/);
  assert.match(source, /onChange\(next\.join\(', '\)\)/);
  assert.match(source, /href=\{id==='home'\?'\/':`\/\$\{id\}`\}/);
  assert.match(source, /const days=analyticsLast14Days\(\)/);
  assert.match(source, /timeZone:'Africa\/Kigali'/);
  assert.match(source, /length:14/);
});

test('deploy uses PM2 and Apache reverse proxy docs exist', () => {
  const deploy = fs.readFileSync(path.resolve('.github/workflows/deploy-master.yml'), 'utf8');
  const ecosystem = fs.readFileSync(path.resolve('ecosystem.config.cjs'), 'utf8');
  const apache = fs.readFileSync(path.resolve('deploy/apache-kavis.conf.example'), 'utf8');
  assert.ok(deploy.includes('pm2'));
  assert.ok(ecosystem.includes("name: 'kavis'"));
  assert.ok(apache.includes('ProxyPass / http://127.0.0.1:4174/'));
});

test('hidden sections also block direct service and career detail URLs', () => {
  const source = fs.readFileSync(path.resolve('src/main.jsx'), 'utf8');
  const routeExpression = source.match(/const page=([^;]+);return <div className="public-site"/);
  assert.ok(routeExpression, 'public page route expression should exist');
  assert.ok(routeExpression[1].startsWith('hiddenSections.includes(route)?'), 'hidden section check should happen before detail-route branches');
});
