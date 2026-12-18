import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGateway } from '../lib/gateway.mjs';
import { createStore } from '../lib/store.mjs';
import { createCredits } from '../lib/credits.mjs';
import { createOrchestrator } from '../lib/orchestrator.mjs';

const settle = async orchestrator => {
  const end = Date.now() + 3000;
  await new Promise(resolve => setTimeout(resolve, 20));
  while (orchestrator.isBusy() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 10));
};

test('une erreur interne du fournisseur est identifiable sans exposer son message brut', async () => {
  const failure = { type: 'response.failed', response: { error: { code: 'api_error', message: 'internal error' } } };
  const gateway = createGateway({ url: 'https://gateway.test', token: 'test', fetchImpl: async () => new Response(`data: ${JSON.stringify(failure)}\n\n`, { status: 200 }) });
  await assert.rejects(() => gateway.runTurn({ user: 'student', instructions: '', input: 'Continue', tools: [] }), error => {
    assert.equal(error.code, 'MODEL_PROVIDER');
    assert.doesNotMatch(error.message, /internal error/);
    return true;
  });
});

test('une panne du modèle garde le dossier et la réservation pour une reprise sur la page courante', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-provider-'));
  const store = createStore(dir);
  const credits = createCredits(store, { welcomeCredits: 1000 });
  const inputs = [];
  const gateway = {
    async runTurn(request) {
      inputs.push(request);
      if (inputs.length === 1) { const error = new Error('Modèle indisponible'); error.code = 'MODEL_PROVIDER'; throw error; }
      return { text: 'Page observée', responseId: 'resumed', calls: [] };
    },
    screenshot: async () => null,
  };
  const orchestrator = createOrchestrator({ store, gateway, profile: {}, credits, captureEveryMs: 10000, log: () => {} });
  try {
    const { item } = orchestrator.create('https://portail.test/offre-panne');
    await settle(orchestrator);
    assert.equal(item.status, 'paused');
    assert.equal(item.pauseReason, 'provider');
    assert.ok(item.creditNavigationKey, 'la réservation est gardée');
    const reserved = credits.snapshot().reserved;
    assert.ok(orchestrator.resume(item.id).item);
    await settle(orchestrator);
    assert.equal(credits.snapshot().reserved, reserved, 'aucune nouvelle réservation');
    assert.match(inputs[1].input, /Observe d'abord la page actuelle/);
    assert.equal(inputs[1].previousResponseId, null);
    assert.equal(item.status, 'action');
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});

test('un dossier ancien interrompu par api_error reste reprenable sans perdre sa page', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-provider-old-'));
  const store = createStore(dir);
  const item = { id: 'old', url: 'https://portail.test/offre-ancienne', status: 'interrupted', events: [
    { kind: 'error', text: 'L’agent s’est arrêté sur une erreur : Agent en échec : {"code":"api_error","message":"internal error"}' },
  ], submitAttempted: false, creditNavigationKey: null, creditExtras: [] };
  store.add(item);
  const credits = createCredits(store, { welcomeCredits: 1000 });
  const gateway = { runTurn: async () => ({ text: '', responseId: 'r1', calls: [] }), screenshot: async () => null };
  const orchestrator = createOrchestrator({ store, gateway, profile: {}, credits, captureEveryMs: 10000, log: () => {} });
  try {
    assert.equal(item.status, 'paused');
    assert.equal(item.pauseReason, 'provider');
    assert.ok(orchestrator.resume(item.id).item);
    await settle(orchestrator);
    assert.equal(item.status, 'action');
    assert.ok(item.creditNavigationKey, 'le prix d’une nouvelle réservation est annoncé avant reprise');
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});
