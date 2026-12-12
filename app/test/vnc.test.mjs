import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
let vnc; let server; const PORT = 4393; const base = `http://127.0.0.1:${PORT}`;
let upgrades = 0;

before(async () => {
  vnc = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html><head></head><body>noVNC</body></html>'); });
  vnc.on('upgrade', (req, socket) => { upgrades++; socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n'); socket.end(); });
  await new Promise(r => vnc.listen(0, '127.0.0.1', r));
  server = spawn(process.execPath, ['server.mjs'], { cwd: appDir, stdio: 'ignore', env: { ...process.env, PORT: String(PORT), DATA_DIR: mkdtempSync(join(tmpdir(), '3abd-vnc-')), DASHBOARD_PASSWORD: 'motdepasse', BROWSER_VNC_URL: `http://127.0.0.1:${vnc.address().port}`, OPENCLAW_GATEWAY_URL: 'http://127.0.0.1:1', OPENCLAW_GATEWAY_TOKEN: 'x' } });
  for (let i = 0; i < 50; i++) { try { const r = await fetch(base + '/healthz'); if (r.ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); }
  throw new Error('Le serveur VNC de test ne démarre pas.');
});
after(() => { server.kill(); vnc.close(); });

function upgrade(cookie) {
  return new Promise(resolve => {
    const socket = net.connect(PORT, '127.0.0.1', () => socket.write(`GET /vnc/websockify HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGVzdA==\r\nSec-WebSocket-Version: 13\r\n${cookie ? `Cookie: ${cookie}\r\n` : ''}\r\n`));
    let data = ''; socket.on('data', d => { data += d; }); socket.on('close', () => resolve(data.split('\r\n')[0]));
  });
}

test('bureau distant : rien sans connexion, tout avec', async () => {
  assert.equal((await fetch(`${base}/vnc/vnc_lite.html`)).status, 401);
  assert.equal((await fetch(`${base}/api/photo/original`)).status, 401, 'la photo est protégée par la connexion');
  assert.match(await upgrade(), /401/);
  assert.equal(upgrades, 0, 'aucun flux VNC ouvert sans connexion');
  const login = await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"password":"motdepasse"}' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const page = await fetch(`${base}/vnc/vnc_lite.html?view_only=1`, { headers: { cookie } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /top_bar\{display:none/);
  assert.match(await upgrade(cookie), /101/);
  assert.equal(upgrades, 1);
  assert.equal((await (await fetch(`${base}/api/session`, { headers: { cookie } })).json()).vnc, true);
});
