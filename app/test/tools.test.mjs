import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createToolRegistry, ToolError } from '../lib/tools/registry.mjs';
import { defineTools } from '../lib/tools/catalog.mjs';
import { startApp, loginDemo } from './helpers.mjs';
import { startFakeGateway } from './fake-gateway.mjs';

function fakeCtx(origin, log = []) {
  return { origin, user: { id: 'u1', agentEnabled: true }, tenant: { store: { logTool: e => log.push(e) } } };
}

test('registre : validation, niveaux, origines, idempotence et journal', async () => {
  const registry = createToolRegistry();
  let runs = 0;
  registry.define({ name: 'compter', level: 'ecriture', description: 'test', input: { type: 'object', properties: { n: { type: 'integer' }, secret: { type: 'string', sensitive: true } }, required: ['n'], additionalProperties: false }, run: async (ctx, { n }) => { runs++; return n * 2; } });
  registry.define({ name: 'valider', level: 'decision', description: 'test', run: () => 'ok' });
  const log = [];
  assert.equal(await registry.call('compter', { n: 2, secret: 'abc' }, fakeCtx('agent', log)), 4);
  assert.equal(log[0].entree.secret, '•••', 'donnée sensible masquée au journal');
  assert.equal(log[0].origine, 'agent');
  await assert.rejects(registry.call('compter', { n: 'x' }, fakeCtx('agent')), /entier/);
  await assert.rejects(registry.call('compter', { n: 1, autre: 1 }, fakeCtx('agent')), /inconnu/);
  await assert.rejects(registry.call('compter', {}, fakeCtx('agent')), /manquant/);
  await assert.rejects(registry.call('valider', {}, fakeCtx('agent')), err => err instanceof ToolError && err.code === 'FORBIDDEN', 'une décision n’est jamais prise par l’agent');
  assert.equal(await registry.call('valider', {}, fakeCtx('telegram')), 'ok');
  await assert.rejects(registry.call('inexistant', {}, fakeCtx('agent')), /inconnu/);
  runs = 0;
  const [a, b] = await Promise.all([registry.call('compter', { n: 3 }, { ...fakeCtx('agent'), callId: 'appel-12345' }), registry.call('compter', { n: 3 }, { ...fakeCtx('agent'), callId: 'appel-12345' })]);
  assert.equal(a, 6); assert.equal(b, 6); assert.equal(runs, 1, 'même clé d’appel : exécuté une seule fois');
  assert.ok(!registry.forClaude().some(t => t.name === 'valider'));
});

test('catalogue : ce que l’agent peut et ne peut pas faire', () => {
  const registry = defineTools(createToolRegistry());
  const forAgent = registry.forClaude().map(t => t.name);
  for (const name of ['offres_rechercher', 'dossier_valider_envoi', 'photo_definir', 'cv_importer_pdf']) assert.ok(!forAgent.includes(name), `${name} absent pour l’agent`);
  for (const name of ['profil_lire', 'cv_lister', 'cv_importer_texte', 'lettre_generer', 'dossier_creer', 'dossier_repondre', 'dossier_decision_cv', 'machine_reveiller', 'credits_solde']) assert.ok(forAgent.includes(name), `${name} présent pour l’agent`);
  assert.ok(!JSON.stringify(registry.forClaude()).includes('sensitive'), 'schémas propres pour le modèle');
  for (const t of registry.forClaude()) assert.match(t.name, /^[a-zA-Z0-9_-]{1,64}$/);
});

let app; let gateway;
before(async () => {
  gateway = await startFakeGateway({ delayMs: 20, token: null });
  app = await startApp(4399, { OPENCLAW_GATEWAY_URL: gateway.url, OPENCLAW_GATEWAY_TOKEN: 'x', CREDIT_WELCOME_GRANT: '1000' });
});
after(() => { app.child.kill(); gateway.server.close(); });

test('dashboard : les actions passent par le registre et sont journalisées', async () => {
  const demo = await loginDemo(app);
  const list = await demo.call('/api/tools');
  assert.ok(list.json.some(t => t.name === 'dossier_valider_envoi' && t.level === 'decision'));
  const saved = await demo.call('/api/tools/profil_modifier', { input: { prenom: 'Camille', ville: 'Lyon' } });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.profil.ville, 'Lyon');
  assert.equal((await demo.call('/api/tools/profil_modifier', { input: { inconnu: 1 } })).status, 400);
  await demo.call('/api/letter-examples', { title: 'Exemple', text: 'Madame, Monsieur…' });
  const journal = await demo.call('/api/tools/journal_outils', { input: { limite: 5 } });
  assert.deepEqual(journal.json.slice(0, 3).map(e => e.outil), ['exemple_lettre_ajouter', 'profil_modifier', 'profil_modifier']);
  assert.ok(journal.json.every(e => e.origine === 'dashboard'));
  assert.equal(journal.json[1].ok, false, 'les refus sont aussi journalisés');
});
