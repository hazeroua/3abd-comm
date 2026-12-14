import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.mjs';
import { createOrchestrator } from '../lib/orchestrator.mjs';
import { publicView } from '../lib/views.mjs';

test('le réveil de la machine est visible dans le dossier, puis disparaît quand elle est prête', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-waking-'));
  const store = createStore(dir);
  const item = { id: 'dossier-reveil', url: 'https://portail.test/offre', status: 'review', updatedAt: new Date().toISOString(),
    events: [], captures: [], submitAttempted: false, reportHash: 'empreinte', report: { bouton_envoi: 'Postuler' },
    pendingCall: { name: 'dossier_pret', callId: 'call-old' } };
  store.add(item);
  const seen = [];
  const gateway = {
    runTurn: async () => ({ text: '', responseId: 'r', calls: [{ name: 'envoi_effectue', callId: 'c', args: { statut: 'confirme', confirmation: 'Reçue.' } }] }),
    screenshot: async () => null,
  };
  const runInContext = async (work, run) => {
    run.waking(true);
    seen.push(publicView(store.get(run.id), true));
    await new Promise(resolve => setTimeout(resolve, 20));
    run.waking(false);
    return work();
  };
  const orchestrator = createOrchestrator({ store, gateway, profile: {}, autoSubmit: true, captureEveryMs: 10000, runInContext, log: () => {} });
  try {
    assert.equal(orchestrator.resumePendingSubmissions(), 1);
    const deadline = Date.now() + 2000;
    while (orchestrator.isBusy() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(seen[0].machineReveil, 'le dossier indique le réveil en cours');
    assert.ok(item.events.some(e => /machine se réveille/.test(e.text)));
    assert.equal(publicView(item).machineReveil, null);
    assert.ok(item.events.some(e => /Machine prête/.test(e.text)));
    assert.equal(item.status, 'confirmed');
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});
