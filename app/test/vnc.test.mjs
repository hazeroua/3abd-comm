import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startApp, loginDemo, signupVerified } from './helpers.mjs';
import { startFakeGateway } from './fake-gateway.mjs';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
let vnc; let app; let gateway; const PORT = 4393; const base = `http://127.0.0.1:${PORT}`;
let upgrades = 0;

before(async () => {
  vnc = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html><head></head><body>noVNC</body></html>'); });
  vnc.on('upgrade', (req, socket) => { upgrades++; socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n'); socket.end(); });
  await new Promise(r => vnc.listen(0, '127.0.0.1', r));
  gateway = await startFakeGateway({ delayMs: 400 });
  app = await startApp(PORT, { BROWSER_VNC_URL: `http://127.0.0.1:${vnc.address().port}`, OPENCLAW_GATEWAY_URL: gateway.url, OPENCLAW_GATEWAY_TOKEN: gateway.token, CREDIT_WELCOME_GRANT: '1000' });
});
after(() => { app.child.kill(); vnc.close(); gateway.server.close(); });

function upgrade(cookie) {
  return new Promise(resolve => {
    const socket = net.connect(PORT, '127.0.0.1', () => socket.write(`GET /vnc/websockify HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGVzdA==\r\nSec-WebSocket-Version: 13\r\n${cookie ? `Cookie: ${cookie}\r\n` : ''}\r\n`));
    let data = ''; socket.on('data', d => { data += d; }); socket.on('close', () => resolve(data.split('\r\n')[0]));
  });
}

test('bureau distant : rien sans connexion, ni pour un autre étudiant, seulement pendant le travail de l’agent', async () => {
  assert.equal((await fetch(`${base}/vnc/vnc_lite.html`)).status, 401);
  assert.equal((await fetch(`${base}/api/photo/original`)).status, 401, 'la photo est protégée par la connexion');
  assert.match(await upgrade(), /401/);
  assert.equal(upgrades, 0, 'aucun flux VNC ouvert sans connexion');
  const demo = await loginDemo(app);
  const other = await signupVerified(app, 'autre@3abd.test');
  assert.equal((await fetch(`${base}/vnc/vnc_lite.html`, { headers: { cookie: demo.cookie } })).status, 403, 'pas de bureau quand l’agent ne travaille pas');
  const created = await demo.call('/api/applications', { url: 'https://portail.test/offre/vnc' });
  assert.equal(created.status, 201);
  for (let i = 0; i < 50; i++) { if ((await demo.call(`/api/applications/${created.json.id}`)).json.status === 'running') break; await new Promise(r => setTimeout(r, 40)); }
  const page = await fetch(`${base}/vnc/vnc_lite.html?view_only=1`, { headers: { cookie: demo.cookie } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /top_bar\{display:none/);
  assert.match(await upgrade(demo.cookie), /101/);
  assert.equal(upgrades, 1);
  assert.equal((await fetch(`${base}/vnc/vnc_lite.html`, { headers: { cookie: other.cookie } })).status, 403, 'un autre étudiant ne voit pas le navigateur');
  assert.match(await upgrade(other.cookie), /403|401/);
  assert.equal(upgrades, 1);
  assert.equal((await demo.call('/api/session')).json.vnc, true);
});
