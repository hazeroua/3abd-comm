import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.mjs';
import { createLetterService } from '../lib/letters.mjs';

test('exemples, lettres, retours et prompt global restent versionnés après redémarrage', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-letters-'));
  const calls = [];
  const llm = { enabled: true, async json(input) {
    calls.push(input);
    if (input.schema.required.includes('texte')) return { result: { texte: `Lettre ${calls.filter(c => c.schema.required.includes('texte')).length}` } };
    return { result: { consignes: 'Ton direct et concret.', analyse: 'Le retour confirme une préférence pour des phrases courtes ; le reste reste à tester.', raison: 'Phrases plus courtes' } };
  } };
  try {
    const store = createStore(dir);
    const service = createLetterService({ store, llm });
    assert.equal(service.snapshot().prompt.version, 1);
    const example = service.addExample({ title: 'Stage commercial', context: 'Exemple approuvé', text: 'Madame, je souhaite rejoindre votre équipe.' });
    store.cvs().push({ id: 'cv-1', ficheValidee: true, fiche: { faits: ['Stage de vente en 2025', 'Maîtrise Excel'] } }); store.save();
    const letter = await service.generate({ title: 'Assistant commercial', company: 'Entreprise A', description: 'Prospection', exampleIds: [example.id] });
    assert.equal(letter.promptVersion, 1);
    assert.equal(letter.examplesUsed[0].text, example.text);
    assert.match(calls[0].content, /Stage de vente en 2025/);
    const local = await service.addFeedback(letter.id, { text: 'Parle davantage de cette entreprise.', global: false });
    assert.equal(local.prompt, null);
    assert.equal(service.snapshot().prompt.version, 1);
    const global = await service.addFeedback(letter.id, { text: 'Utilise toujours des phrases plus courtes.', global: true });
    assert.equal(global.prompt.version, 2);
    assert.match(global.prompt.markdown, /Analyse de l’évolution[\s\S]*préférence pour des phrases courtes/);
    assert.match(global.prompt.markdown, /\| 1 \|/);
    assert.match(global.prompt.markdown, /\| 2 \|/);
    const revised = await service.generate({ parentId: letter.id, title: letter.offer.title, company: letter.offer.company, exampleIds: [example.id] });
    assert.equal(revised.parentId, letter.id);
    assert.equal(revised.promptVersion, 2);
    assert.match(calls.at(-1).content, /Parle davantage de cette entreprise/);
    assert.match(calls.at(-1).content, /Utilise toujours des phrases plus courtes/);
    assert.equal(letter.text, 'Lettre 1');
    assert.throws(() => service.editPrompt({ markdown: '# Ancien', baseVersion: 1 }), /changé/);
    const edited = service.editPrompt({ markdown: '# Mes préférences\n\n## Consignes actuelles\n\nUne page maximum.', reason: 'Limite de longueur', baseVersion: 2 });
    assert.equal(edited.version, 3);
    const restored = service.restorePrompt(1, 3);
    assert.equal(restored.version, 4);
    assert.match(restored.markdown, /\| 4 \|/);
    service.removeExample(example.id);
    const reopened = createLetterService({ store: createStore(dir), llm });
    assert.equal(reopened.snapshot().examples.length, 0);
    assert.equal(reopened.snapshot().letters.length, 2);
    assert.equal(reopened.snapshot().promptVersions.length, 4);
    assert.equal(reopened.getLetter(letter.id).examplesUsed[0].text, example.text);
    assert.equal(reopened.getPrompt(1).markdown, service.getPrompt(1).markdown);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('la génération refuse les faits non confirmés', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-letters-'));
  try {
    const store = createStore(dir);
    store.cvs().push({ id: 'cv-1', ficheValidee: false, fiche: { faits: ['Fait non validé'] } }); store.save();
    const service = createLetterService({ store, llm: { enabled: true, json: async () => { throw new Error('Modèle appelé à tort'); } } });
    await assert.rejects(service.generate({ title: 'Stage', company: 'Entreprise' }), /Confirme d’abord/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
