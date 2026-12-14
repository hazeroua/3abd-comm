import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.mjs';
import { createGateway } from '../lib/gateway.mjs';
import { createOrchestrator } from '../lib/orchestrator.mjs';
import { startFakeGateway } from './fake-gateway.mjs';

test('étape faite par l’étudiant (CAPTCHA, connexion) : l’agent reprend seul quand la page change', async () => {
  process.env.HUMAN_STEP_POLL_MS = '60';
  const fake = await startFakeGateway({ delayMs: 5, token: null });
  let signature = 'https://portail.test/connexion\u0000Connexion';
  const browserFiles = { enabled: true, pagesSignature: async () => signature, googleIntervention: async () => null, basicGoogleConsent: async () => false, upload: async () => ({}), attach: async () => ({}) };
  const store = createStore(mkdtempSync(join(tmpdir(), '3abd-etape-')));
  const orchestrator = createOrchestrator({ store, gateway: createGateway({ url: fake.url, token: 'x' }), profile: { prenom: 'Camille' }, browserFiles, captureEveryMs: 100000, log: () => {} });
  try {
    const { item } = orchestrator.create('https://portail.test/offre/main');
    const until = async (check, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if (check()) return true; await new Promise(r => setTimeout(r, 30)); } return false; };
    if (await until(() => store.get(item.id).status === 'cv')) await orchestrator.cvDecision(item.id, { action: 'skip' });
    assert.ok(await until(() => store.get(item.id).status === 'action'), `attend une action, état : ${store.get(item.id).status}`);
    assert.equal(store.get(item.id).action.type, 'prise_de_main');
    await new Promise(r => setTimeout(r, 300));
    assert.equal(store.get(item.id).status, 'action', 'rien ne bouge tant que la page ne change pas');
    signature = 'https://portail.test/formulaire\u0000Candidature';
    assert.ok(await until(() => store.get(item.id).status === 'review'), `reprise automatique attendue, état : ${store.get(item.id).status}`);
    assert.ok(store.get(item.id).events.some(e => /La page a changé/.test(e.text || e.message || '')));
  } finally { orchestrator.dispose(); fake.server.close(); delete process.env.HUMAN_STEP_POLL_MS; }
});
