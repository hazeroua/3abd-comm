import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFakeGateway } from './fake-gateway.mjs';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
let gateway; let server; let base; const dataDir = mkdtempSync(join(tmpdir(), '3abd-'));
const PORT = 4391;

function startServer() {
  const child = spawn(process.execPath, ['server.mjs'], { cwd: appDir, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, OPENCLAW_GATEWAY_URL: gateway.url, OPENCLAW_GATEWAY_TOKEN: gateway.token, DASHBOARD_PASSWORD: '', CAPTURE_EVERY_MS: '200' }, stdio: 'ignore' });
  return new Promise(resolve => setTimeout(() => resolve(child), 600));
}
const api = async (path, body) => {
  const r = await fetch(base + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  return { status: r.status, json: await r.json().catch(() => null) };
};
async function waitFor(id, statuses, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const { json } = await api(`/api/applications/${id}`);
    if (statuses.includes(json.status)) return json;
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error(`statut attendu ${statuses} non atteint`);
}

before(async () => { gateway = await startFakeGateway({ delayMs: 20 }); server = await startServer(); base = `http://127.0.0.1:${PORT}`; });
after(() => { server.kill(); gateway.server.close(); });

test('santé : agent connecté', async () => {
  const { json } = await api('/api/health');
  assert.equal(json.gateway.ok, true);
});

test('parcours complet : remplissage, validation unique, confirmation', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/offre/1' });
  assert.equal(created.status, 201);
  const review = await waitFor(created.json.id, ['review']);
  assert.equal(review.report.bouton_envoi, 'Envoyer ma candidature');
  assert.ok(review.events.some(e => e.kind === 'step' && /Nom/.test(e.text)), 'les étapes de l’agent sont visibles');
  assert.ok(review.captures.length >= 1, 'capture conservée au moment de la revue');
  const bad = await api(`/api/applications/${review.id}/approve`, { reportHash: 'faux' });
  assert.equal(bad.status, 409, 'une validation sur un dossier différent est refusée');
  const submitsBefore = gateway.stats.submits;
  const [a, b] = await Promise.all([
    api(`/api/applications/${review.id}/approve`, { reportHash: review.reportHash }),
    api(`/api/applications/${review.id}/approve`, { reportHash: review.reportHash }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409], 'un double clic ne valide qu’une fois');
  const done = await waitFor(review.id, ['confirmed', 'uncertain']);
  assert.equal(done.status, 'confirmed');
  assert.equal(done.result.reference, 'NC-2027-001');
  assert.equal(gateway.stats.submits - submitsBefore, 1, 'un seul ordre d’envoi transmis à l’agent');
  const again = await api(`/api/applications/${review.id}/approve`, { reportHash: review.reportHash });
  assert.equal(again.status, 409);
});

test('doublon : la même offre rouvre le dossier existant', async () => {
  const first = await api('/api/applications', { url: 'https://portail.test/offre/2?utm_source=x' });
  const second = await api('/api/applications', { url: 'https://portail.test/offre/2/' });
  assert.equal(second.status, 200);
  assert.equal(second.json.existed, true);
  assert.equal(second.json.id, first.json.id);
  await waitFor(first.json.id, ['review']);
});

test('action requise : réponse de l’étudiant puis reprise', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/compte/3' });
  const action = await waitFor(created.json.id, ['action']);
  assert.match(action.action.question, /disponibilité/);
  const empty = await api(`/api/applications/${action.id}/answer`, { text: '  ' });
  assert.equal(empty.status, 409);
  await api(`/api/applications/${action.id}/answer`, { text: 'Septembre 2027' });
  await waitFor(action.id, ['review']);
});

test('sans confirmation claire : envoi incertain, pas de relance', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/incertain/4' });
  const review = await waitFor(created.json.id, ['review']);
  await api(`/api/applications/${review.id}/approve`, { reportHash: review.reportHash });
  const done = await waitFor(review.id, ['confirmed', 'uncertain']);
  assert.equal(done.status, 'uncertain');
  const relaunch = await api(`/api/applications/${review.id}/relaunch`, {});
  assert.equal(relaunch.status, 409, 'un dossier déjà envoyé ne peut pas être relancé');
});

test('redémarrage : les dossiers survivent', async () => {
  const before = (await api('/api/applications')).json.length;
  server.kill(); server = await startServer();
  const afterList = (await api('/api/applications')).json;
  assert.equal(afterList.length, before);
});

test('arrêter puis reprendre l’agent', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/lent/5' });
  await waitFor(created.json.id, ['running']);
  await new Promise(r => setTimeout(r, 500));
  const abortedBefore = gateway.stats.aborted;
  const stop = await api(`/api/applications/${created.json.id}/stop`, {});
  assert.equal(stop.status, 200);
  const paused = await waitFor(created.json.id, ['paused']);
  assert.ok(paused.events.some(e => /arrêté à ta demande/.test(e.text)));
  await new Promise(r => setTimeout(r, 300));
  assert.ok(gateway.stats.aborted > abortedBefore, 'la connexion vers l’agent est coupée');
  const stepsAtStop = paused.events.filter(e => e.kind === 'step').length;
  await new Promise(r => setTimeout(r, 800));
  const still = (await api(`/api/applications/${created.json.id}`)).json;
  assert.equal(still.events.filter(e => e.kind === 'step').length, stepsAtStop, 'plus aucune étape après l’arrêt');
  const resume = await api(`/api/applications/${created.json.id}/resume`, {});
  assert.equal(resume.status, 200);
  await waitFor(created.json.id, ['review']);
});

test('on ne peut pas arrêter un dossier qui ne tourne pas', async () => {
  const list = (await api('/api/applications')).json;
  const done = list.find(i => i.status === 'confirmed');
  const r = await api(`/api/applications/${done.id}/stop`, {});
  assert.equal(r.status, 409);
});

test('coupe-circuit : une capture analysée par un modèle désactive les captures', async () => {
  const { createGateway } = await import('../lib/gateway.mjs');
  let calls = 0;
  const fakeFetch = async () => { calls++; return new Response(JSON.stringify({ ok: true, result: { content: [{ type: 'text', text: '[analyzed by anthropic/claude-opus-5-5] une page' }] } }), { status: 200 }); };
  const g = createGateway({ url: 'http://x', token: 't', fetchImpl: fakeFetch });
  assert.equal(await g.screenshot(), null);
  assert.equal(await g.screenshot(), null);
  assert.equal(calls, 1, 'aucun nouvel appel après la première analyse détectée');
  assert.match(g.screenshotError(), /analyser par un modèle/);
});
