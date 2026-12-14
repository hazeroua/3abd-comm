import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.mjs';
import { createOrchestrator } from '../lib/orchestrator.mjs';

test('« Arrêter » sur un dossier qui attend déjà une action renvoie son état, sans erreur', () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-stop-'));
  const store = createStore(dir);
  store.add({ id: 'attente', url: 'https://portail.test/o', status: 'action', action: { type: 'autre', message: 'Question' }, events: [], captures: [] });
  const orchestrator = createOrchestrator({ store, gateway: { runTurn: async () => ({ calls: [] }), screenshot: async () => null }, profile: {}, captureEveryMs: 10000, log: () => {} });
  try {
    const result = orchestrator.stop('attente');
    assert.equal(result.error, undefined);
    assert.equal(result.item.status, 'action');
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});
