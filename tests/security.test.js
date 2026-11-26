import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import net from 'node:net';
import http from 'node:http';

let tempRoot, port, origin, host, password, serverProcess;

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
  for (let i = 0; i < 40; i++) {
    try {
      const result = await request('/api/health');
      if (result.status === 200) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Test server did not start');
}

before(async () => {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kavis-sec-test-'));
  fs.mkdirSync(path.join(tempRoot, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(tempRoot, 'dist'), { recursive: true });
  fs.mkdirSync(path.join(tempRoot, 'dist-secret'), { recursive: true });
  fs.copyFileSync(path.resolve('server.js'), path.join(tempRoot, 'server.js'));
  fs.copyFileSync(path.resolve('scripts/setup-admin.js'), path.join(tempRoot, 'scripts/setup-admin.js'));
  fs.writeFileSync(path.join(tempRoot, 'package.json'), JSON.stringify({ type: 'module' }));
  fs.writeFileSync(path.join(tempRoot, 'dist/index.html'), 'test-homepage');
  fs.writeFileSync(path.join(tempRoot, 'dist-secret/private.txt'), 'private-marker');
  const setupOutput = execFileSync(process.execPath, ['scripts/setup-admin.js'], { cwd: tempRoot, encoding: 'utf8', env: { ...process.env, ADMIN_USERNAME: 'admin' } });
  password = setupOutput.match(/Password: (.+)/)?.[1]?.trim();
  assert.ok(password, 'setup script should generate a password');
  port = await freePort();
  host = `kavis-test.local:${port}`;
  origin = `https://${host}`;
  serverProcess = spawn(process.execPath, ['server.js'], { cwd: tempRoot, env: { ...process.env, NODE_ENV: 'production', API_PORT: String(port) }, stdio: 'ignore' });
  await waitForServer();
});

after(() => {
  if (serverProcess && !serverProcess.killed) serverProcess.kill('SIGTERM');
  if (tempRoot) fs.rmSync(tempRoot, { recursive: true, force: true });
});

test('production headers, public content, and traversal defense', async () => {
  let res = await request('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.headers['x-frame-options'], 'DENY');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.ok(res.headers['content-security-policy']);
  assert.ok(res.headers['strict-transport-security']);
  res = await request('/api/content');
  const content = JSON.parse(res.body.toString());
  assert.equal(content.services.length, 3);
  assert.equal(content.settings.email, 'kavispartners@gmail.com');
  assert.ok(!('messages' in content));
  res = await request('/..%2fdist-secret%2fprivate.txt');
  assert.ok(!res.body.toString().includes('private-marker'));
});

test('public inquiry validation, origin check, honeypot, and rate limiting', async () => {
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

test('admin auth, CSRF, private inbox, CMS validation and message deletion', async () => {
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
  res = await request('/api/admin/content', 'PUT', { ...baseHeaders, Cookie: cookieValue, 'X-CSRF-Token': login.csrf }, JSON.stringify({ ...cms, settings: { ...cms.settings, logoData: 'data:image/svg+xml;base64,PHN2Zy8+' } }));
  assert.equal(res.status, 400);
  res = await request('/api/admin/content', 'PUT', { ...baseHeaders, Cookie: cookieValue, 'X-CSRF-Token': login.csrf }, JSON.stringify({ ...cms, messages: [], deletedMessageIds: cms.messages.map(m => m.id) }));
  assert.equal(res.status, 200);
  res = await request('/api/admin/content', 'GET', { Cookie: cookieValue });
  assert.equal(JSON.parse(res.body.toString()).content.messages.length, 0);
  res = await request('/api/content');
  assert.ok(!('messages' in JSON.parse(res.body.toString())));
});


test('admin credential changes verify current password, update values, and invalidate sessions', async () => {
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
