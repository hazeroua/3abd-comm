import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.mjs';
import { createCredits } from '../lib/credits.mjs';

test('réserver, débiter et libérer des crédits sans doublon', () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-credit-'));
  try {
    const store = createStore(dir);
    const credits = createCredits(store);
    assert.equal(credits.snapshot().available, 250);
    credits.reserve('job:a', 190, 'Navigation', 'navigation');
    assert.equal(credits.snapshot().available, 60);
    assert.equal(credits.snapshot().reserved, 190);
    credits.reserve('job:a', 190, 'Navigation', 'navigation');
    assert.equal(credits.snapshot().reserved, 190);
    assert.throws(() => credits.reserve('job:b', 100, 'CV', 'cv'), error => error.code === 'INSUFFICIENT_CREDITS' && error.missing === 40);
    credits.capture('job:a'); credits.capture('job:a');
    assert.equal(credits.snapshot().balance, 60);
    assert.equal(credits.snapshot().entries.filter(e => e.key === 'debit:job:a').length, 1);
    credits.reserve('job:c', 20, 'CV', 'cv'); credits.release('job:c');
    assert.equal(credits.snapshot().available, 60);
    assert.equal(credits.snapshot().entries.filter(e => e.kind === 'debit').length, 1);
    const reopened = createCredits(createStore(dir));
    assert.equal(reopened.snapshot().available, 60);
    assert.equal(reopened.snapshot().entries.filter(e => e.key === 'welcome:v1').length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('un redémarrage libère les appels directs interrompus et conserve la réservation du dossier', () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-credit-'));
  try {
    const store = createStore(dir); const credits = createCredits(store);
    store.add({ id: 'app-1', creditNavigationKey: 'navigation:app-1', creditExtras: [], status: 'cv' });
    credits.reserve('navigation:app-1', 190, 'Navigation', 'navigation');
    credits.reserve('letter:pending', 20, 'Lettre', 'lettre');
    const reopened = createCredits(createStore(dir));
    assert.equal(reopened.snapshot().reserved, 190);
    assert.equal(reopened.snapshot().available, 60);
    assert.equal(reopened.snapshot().reservations.length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('les coûts API sont attribués à une opération sans confondre usage absent et zéro', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-credit-'));
  try {
    const credits = createCredits(createStore(dir));
    await credits.run('navigation:a', async () => {
      credits.record({ id: 'call-1', model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 500 }, source: 'openclaw' });
      credits.record({ id: 'call-1', model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 500 }, source: 'openclaw' });
      credits.record({ id: 'call-2', model: 'claude-sonnet-5-5', usage: null, source: 'openclaw' });
    });
    assert.deepEqual(credits.operationUsage('navigation:a'), { microUsd: 7000, unknownCalls: 1, calls: 2 });
    assert.equal(credits.operationUsage('navigation:b').calls, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
