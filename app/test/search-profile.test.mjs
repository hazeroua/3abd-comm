import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { applyChange, emptySearchProfile, toMarkdown, missingEssentials } from '../lib/search-profile.mjs';
import { createToolRegistry } from '../lib/tools/registry.mjs';
import { defineTools } from '../lib/tools/catalog.mjs';
import { startApp, loginDemo } from './helpers.mjs';
import { startFakeLlm } from './fake-llm.mjs';

test('profil de recherche : ajouts, retraits, remplacement, refus, rendu', () => {
  let p = applyChange(emptySearchProfile(), { postes: ['Assistant marketing', 'assistant marketing'], ajouter: { lieux: ['Paris'] } });
  assert.deepEqual(p.postes, ['Assistant marketing'], 'pas de doublon');
  p = applyChange(p, { ajouter: { lieux: ['Lyon'], criteres_bloquants: ['Pas de CDI'] }, retirer: { lieux: ['paris'] }, refus_ajouter: [{ offre: 'Stage BNP', raison: 'Trop grand groupe' }], debut: 'mars 2027' });
  assert.deepEqual(p.lieux, ['Lyon']);
  assert.equal(p.refus[0].raison, 'Trop grand groupe');
  const md = toMarkdown(p);
  assert.match(md, /Critères bloquants[\s\S]*Pas de CDI/);
  assert.match(md, /Trop grand groupe/);
  assert.deepEqual(missingEssentials(p), ['contrats']);
});

test('outils du profil de recherche ouverts à l’agent, qui met à jour de lui-même', () => {
  const registry = defineTools(createToolRegistry());
  const tools = registry.forClaude();
  for (const name of ['recherche_profil_lire', 'recherche_profil_modifier', 'recherche_profil_rediger', 'recherche_profil_historique', 'recherche_profil_restaurer']) assert.ok(tools.some(t => t.name === name), name);
  assert.match(tools.find(t => t.name === 'recherche_profil_modifier').description, /de toi-même/);
});

let app; let llm;
before(async () => { llm = await startFakeLlm(); app = await startApp(4400, { ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: llm.url, CREDIT_WELCOME_GRANT: '1000' }); });
after(() => { app.child.kill(); llm.server.close(); });

test('versions : auteur, raison, changements et retour arrière', async () => {
  const demo = await loginDemo(app);
  const call = (name, input) => demo.call(`/api/tools/${name}`, { input });
  assert.equal((await call('recherche_profil_lire', {})).json.version, 0);
  const v1 = await call('recherche_profil_modifier', { postes: ['Chef de projet marketing'], contrats: ['Stage'], lieux: ['Paris'], raison: 'Premier réglage' });
  assert.equal(v1.json.version, 1);
  assert.equal(v1.json.par, 'etudiant');
  const v2 = await call('recherche_profil_modifier', { ajouter: { lieux: ['Lyon'] }, retirer: { lieux: ['Paris'] }, raison: 'Préfère Lyon' });
  assert.deepEqual(v2.json.changements, [{ champ: 'lieux', ajoute: ['Lyon'], retire: ['Paris'] }]);
  const same = await call('recherche_profil_modifier', { ajouter: { lieux: ['lyon'] }, raison: 'Doublon' });
  assert.equal(same.json.nouvelleVersion, false, 'aucune version vide');
  assert.equal((await call('recherche_profil_modifier', { ajouter: { lieux: ['Nice'] } })).status, 400, 'raison obligatoire');
  const back = await call('recherche_profil_restaurer', { version: 1 });
  assert.deepEqual(back.json.profil.lieux, ['Paris']);
  const history = (await call('recherche_profil_historique', {})).json;
  assert.deepEqual(history.map(h => h.v), [3, 2, 1]);
  assert.match(history[0].reason, /Retour à la version 1/);
  assert.match((await call('recherche_profil_lire', {})).json.prompt, /# Ce que je cherche/);
});

test('rédaction par le modèle : questions sur ce qui manque, refus appris gardés, crédits débités', async () => {
  const demo = await loginDemo(app);
  const call = (name, input) => demo.call(`/api/tools/${name}`, { input });
  await call('recherche_profil_modifier', { refus_ajouter: [{ offre: 'Stage X', raison: 'Trop loin' }], raison: 'Refus' });
  const before = (await demo.call('/api/credits')).json.balance;
  const drafted = await call('recherche_profil_rediger', { consignes: 'Je veux travailler à Lyon' });
  assert.equal(drafted.status, 200);
  assert.deepEqual(drafted.json.profil.lieux, ['Lyon']);
  assert.deepEqual(drafted.json.questions, ['À partir de quand es-tu disponible ?']);
  assert.equal(drafted.json.profil.refus.at(-1).raison, 'Trop loin', 'refus gardés');
  assert.ok((await demo.call('/api/credits')).json.balance < before, 'rédaction payée en crédits');
});
