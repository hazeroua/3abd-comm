import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.mjs';
import { createOrchestrator } from '../lib/orchestrator.mjs';

test('un écran Google sensible interrompt le tour et demande une prise de main', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-google-action-'));
  const store = createStore(dir);
  let aborted = false;
  const gateway = {
    runTurn: ({ signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')); }, { once: true });
    }),
    screenshot: async () => null,
  };
  const browserFiles = { googleIntervention: async () => ({ type: 'prise_de_main', message: 'Appuie sur 70 sur ton téléphone.' }) };
  const orchestrator = createOrchestrator({ store, gateway, browserFiles, profile: {}, captureEveryMs: 10000, log: () => {} });
  try {
    const { item } = orchestrator.create('https://offre.test/google');
    const deadline = Date.now() + 7000;
    while (store.get(item.id).status !== 'action' && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(store.get(item.id).status, 'action');
    assert.equal(store.get(item.id).action.type, 'prise_de_main');
    assert.match(store.get(item.id).action.message, /70/);
    assert.equal(aborted, true);
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});
