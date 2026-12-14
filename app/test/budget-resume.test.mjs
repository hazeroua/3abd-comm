import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.mjs';
import { createCredits } from '../lib/credits.mjs';
import { createOrchestrator } from '../lib/orchestrator.mjs';

const settle = async orchestrator => { const end = Date.now() + 3000; await new Promise(r => setTimeout(r, 20)); while (orchestrator.isBusy() && Date.now() < end) await new Promise(r => setTimeout(r, 10)); };

test('« Poursuivre » après le budget atteint reprend vraiment, même si le dernier tour a dépassé le budget', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-budget-'));
  const store = createStore(dir);
  const credits = createCredits(store, { welcomeCredits: 1000 });
  let turns = 0;
  const gateway = {
    // Un seul tour très coûteux (bien au-delà du budget), puis l'agent continue normalement.
    runTurn: async () => {
      turns++;
      credits.record({ id: `t${turns}`, model: 'anthropic/claude-sonnet-5-5', usage: { input_tokens: turns === 1 ? 1_000_000 : 1000, output_tokens: 0 } });
      return { text: '', responseId: `r${turns}`, calls: turns === 1 ? [{ name: 'deposer_cv', callId: 'c1', args: {} }] : [] };
    },
    screenshot: async () => null,
  };
  const orchestrator = createOrchestrator({ store, gateway, profile: {}, credits, captureEveryMs: 10000, log: () => {} });
  try {
    const { item } = orchestrator.create('https://portail.test/offre-budget');
    await settle(orchestrator);
    assert.equal(item.status, 'paused');
    assert.equal(item.creditBudgetReached, true);
    const before = turns;
    assert.ok(!orchestrator.resume(item.id).error);
    await settle(orchestrator);
    assert.ok(turns > before, 'l’agent a refait au moins un tour après « Poursuivre »');
    assert.notEqual(item.events.at(-1).text, 'Budget de navigation atteint. Aucun crédit supplémentaire ne sera utilisé sans ton choix.');
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});

test('un supplément réservé sans reprise (ancien défaut) est libéré au clic suivant', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-budget2-'));
  const store = createStore(dir);
  const credits = createCredits(store, { welcomeCredits: 1000 });
  let turns = 0;
  const gateway = {
    runTurn: async () => {
      turns++;
      credits.record({ id: `t${turns}`, model: 'anthropic/claude-sonnet-5-5', usage: { input_tokens: turns === 1 ? 1_000_000 : 1000, output_tokens: 0 } });
      return { text: '', responseId: `r${turns}`, calls: turns === 1 ? [{ name: 'deposer_cv', callId: 'c1', args: {} }] : [] };
    },
    screenshot: async () => null,
  };
  const orchestrator = createOrchestrator({ store, gateway, profile: {}, credits, captureEveryMs: 10000, log: () => {} });
  try {
    const { item } = orchestrator.create('https://portail.test/offre-budget-2');
    await settle(orchestrator);
    assert.equal(item.status, 'paused');
    // État laissé par l'ancien défaut : un supplément réservé, sans trace de dépense.
    credits.reserve('navigation-extra:ancien', 100, 'Poursuite', 'navigation-extra');
    item.creditExtras.push('navigation-extra:ancien'); store.save();
    const reservedBefore = credits.snapshot().reserved;
    assert.ok(!orchestrator.resume(item.id).error);
    assert.equal(credits.snapshot().reserved, reservedBefore, 'l’ancien supplément est remplacé, pas cumulé');
    assert.ok(!item.creditExtras.includes('navigation-extra:ancien'));
    await settle(orchestrator);
  } finally { orchestrator.dispose(); rmSync(dir, { recursive: true, force: true }); }
});
