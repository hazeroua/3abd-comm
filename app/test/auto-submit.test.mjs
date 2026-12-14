import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp, loginDemo } from './helpers.mjs';
import { startFakeGateway } from './fake-gateway.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createStore } from '../lib/store.mjs';
import { createOrchestrator } from '../lib/orchestrator.mjs';

test('lancer une offre autorise un seul envoi automatique, sans validation finale', async () => {
  const gateway = await startFakeGateway();
  const app = await startApp(4498, { AUTO_SUBMIT: '1', OPENCLAW_GATEWAY_URL: gateway.url, OPENCLAW_GATEWAY_TOKEN: gateway.token, CAPTURE_EVERY_MS: '200' });
  try {
    const user = await loginDemo(app);
    const created = await user.call('/api/applications', { url: 'https://portail.test/offre-auto' });
    assert.equal(created.status, 201);
    assert.equal(created.json.autoSubmit, true);
    const deadline = Date.now() + 10000;
    let item;
    while (Date.now() < deadline) {
      item = (await user.call(`/api/applications/${created.json.id}`)).json;
      if (item.status === 'cv') break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(item.status, 'cv');
    assert.equal((await user.call(`/api/applications/${item.id}/cv`, { action: 'skip' })).status, 200);
    while (Date.now() < deadline) {
      item = (await user.call(`/api/applications/${item.id}`)).json;
      if (['confirmed', 'uncertain', 'failed', 'interrupted'].includes(item.status)) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(item.status, 'confirmed');
    assert.equal(item.approval.source, 'lancement');
    assert.equal(item.report.bouton_envoi, 'Envoyer ma candidature');
    assert.equal(gateway.stats.submits, 1);
    assert.equal((await user.call(`/api/applications/${item.id}/approve`, { reportHash: item.reportHash })).status, 409);
    assert.equal((await user.call('/api/applications', { url: 'https://portail.test/offre-auto' })).json.id, item.id);
    assert.equal(gateway.stats.submits, 1);
  } finally { app.child.kill(); gateway.server.close(); }
});

test('un dossier prêt depuis quelques heures reprend son envoi après la mise à jour', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-auto-submit-'));
  const store = createStore(dir);
  const item = { id: 'existing-review', url: 'https://portail.test/offre', status: 'review', updatedAt: new Date(Date.now() - 4 * 60 * 60_000).toISOString(),
    events: [], captures: [], submitAttempted: false, reportHash: 'empreinte-test', report: { bouton_envoi: 'Postuler' },
    pendingCall: { name: 'dossier_pret', callId: 'call-old' } };
  store.add(item);
  let submissions = 0;
  const gateway = {
    runTurn: async () => { submissions++; return { text: '', responseId: 'resp-test', calls: [{ name: 'envoi_effectue', callId: 'call-done', args: { statut: 'confirme', confirmation: 'Candidature reçue.' } }] }; },
    screenshot: async () => null,
  };
  const orchestrator = createOrchestrator({ store, gateway, profile: {}, autoSubmit: true, captureEveryMs: 10000, log: () => {} });
  try {
    assert.equal(orchestrator.resumePendingSubmissions(), 1);
    assert.equal(orchestrator.resumePendingSubmissions(), 0);
    const deadline = Date.now() + 2000;
    while (orchestrator.isBusy() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(item.status, 'confirmed');
    assert.equal(submissions, 1);
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});

test('un dossier lancé avant la mise à jour part automatiquement quand son formulaire est prêt', async () => {
  const gateway = await startFakeGateway();
  let app = await startApp(4499, { AUTO_SUBMIT: '0', OPENCLAW_GATEWAY_URL: gateway.url, OPENCLAW_GATEWAY_TOKEN: gateway.token });
  try {
    let user = await loginDemo(app);
    const created = await user.call('/api/applications', { url: 'https://portail.test/offre-en-cours' });
    assert.equal(created.status, 201);
    const deadline = Date.now() + 10000;
    let item;
    while (Date.now() < deadline) {
      item = (await user.call(`/api/applications/${created.json.id}`)).json;
      if (item.status === 'cv') break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(item.status, 'cv');
    const dataDir = app.dataDir;
    const exited = once(app.child, 'exit');
    app.child.kill();
    await exited;
    app = await startApp(4500, { DATA_DIR: dataDir, AUTO_SUBMIT: '1', OPENCLAW_GATEWAY_URL: gateway.url, OPENCLAW_GATEWAY_TOKEN: gateway.token });
    user = await loginDemo(app);
    assert.equal((await user.call(`/api/applications/${item.id}/cv`, { action: 'skip' })).status, 200);
    while (Date.now() < deadline) {
      item = (await user.call(`/api/applications/${item.id}`)).json;
      if (['confirmed', 'uncertain', 'failed', 'interrupted'].includes(item.status)) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(item.status, 'confirmed');
    assert.equal(item.autoSubmit, true);
    assert.equal(gateway.stats.submits, 1);
  } finally { app.child.kill(); gateway.server.close(); }
});
