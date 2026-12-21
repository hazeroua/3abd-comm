import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { startApp, loginDemo, signupVerified } from './helpers.mjs';
import { startFakeLlm } from './fake-llm.mjs';
import { startFakeGateway } from './fake-gateway.mjs';

let app; let llm; let gateway;
before(async () => {
  llm = await startFakeLlm(); gateway = await startFakeGateway({ delayMs: 10, token: null });
  app = await startApp(4402, { ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: llm.url, CREDIT_WELCOME_GRANT: '2000', OPENCLAW_GATEWAY_URL: gateway.url, OPENCLAW_GATEWAY_TOKEN: 'x', CAPTURE_EVERY_MS: '200' });
});
after(() => { app.child.kill(); llm.server.close(); gateway.server.close(); });
const wait = async (check, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await check(); if (v) return v; await new Promise(r => setTimeout(r, 60)); } return null; };

test('conversation : l’agent agit de lui-même (profil mis à jour) et répond court', async () => {
  const demo = await loginDemo(app);
  await demo.call('/api/advisor/message', { text: 'En fait je préfère travailler à Lyon' });
  const reply = await wait(async () => (await demo.call('/api/advisor')).json.messages.find(m => m.role === 'agent'));
  assert.match(reply.text, /Lyon/);
  const sp = (await demo.call('/api/tools/recherche_profil_lire', { input: {} })).json;
  assert.deepEqual(sp.profil.lieux, ['Lyon']);
  assert.equal(sp.par, 'agent', 'modifié par l’agent, avec sa raison');
  assert.ok(!llm.stats.agentTools.includes('dossier_valider_envoi'), 'la validation n’est jamais offerte à l’agent');
  const journal = (await demo.call('/api/tools/journal_outils', { input: {} })).json;
  assert.ok(journal.some(e => e.outil === 'recherche_profil_modifier' && e.origine === 'agent'));
});

test('veille : offres enregistrées, un seul message avec boutons ; bouton = réponse de l’étudiant', async () => {
  const demo = await loginDemo(app);
  await demo.call('/api/advisor/message', { text: '/veille' });
  const proposal = await wait(async () => (await demo.call('/api/advisor')).json.messages.find(m => m.role === 'agent' && /1 offre pour toi/.test(m.text)));
  assert.ok(proposal);
  assert.deepEqual(proposal.buttons.map(b => b.kind), ['postuler', 'message', 'lien']);
  assert.equal((await demo.call('/api/tools/offres_lister', { input: {} })).json[0].titre, 'Stage marketing');
  const click = await demo.call('/api/advisor/button', { messageId: proposal.id, buttonId: proposal.buttons[0].id });
  assert.equal(click.status, 201);
  assert.match(click.json.text, /Je postule : Stage marketing/);
  const dossier = (await demo.call(`/api/applications/${click.json.dossierId}`)).json;
  assert.equal(dossier.url, 'https://portail.test/offre/veille', 'le clic de l’étudiant lance le dossier');
  assert.equal((await demo.call('/api/tools/offres_lister', { input: {} })).json[0].statut, 'postulee');
  assert.equal((await demo.call('/api/advisor/button', { messageId: proposal.id, buttonId: proposal.buttons[0].id })).status, 409, 'un bouton ne sert qu’une fois');
});

test('veille automatique : désactivée par défaut, activée explicitement pour un seul étudiant', async () => {
  const demo = await loginDemo(app);
  const other = await signupVerified(app, 'veille-autre@3abd.test');
  assert.equal((await demo.call('/api/advisor/veille')).json.enabled, false);
  assert.equal((await other.call('/api/advisor/veille')).json.enabled, false);
  assert.equal((await other.call('/api/advisor/veille', { enabled: true })).status, 400, 'profil de recherche requis');
  assert.equal((await demo.call('/api/advisor/veille', { enabled: 'true' })).status, 400, 'un booléen est requis');
  await demo.call('/api/tools/recherche_profil_modifier', { input: { postes: ['Stage marketing'], raison: 'Test de la veille automatique' } });
  const enabled = await demo.call('/api/advisor/veille', { enabled: true });
  assert.equal(enabled.status, 200);
  assert.equal(enabled.json.creditsPerRun, 25);
  assert.equal((await demo.call('/api/advisor/veille')).json.enabled, true);
  assert.equal((await other.call('/api/advisor/veille')).json.enabled, false, 'réglage propre au compte');
  assert.equal((await demo.call('/api/advisor/veille', { enabled: false })).json.enabled, false);
});

test('photo envoyée dans la conversation : l’agent l’utilise comme photo de CV', async () => {
  const demo = await loginDemo(app);
  const png = await sharp({ create: { width: 400, height: 500, channels: 3, background: '#8a5a33' } }).png().toBuffer();
  assert.equal((await demo.call('/api/advisor/file', { name: 'moi.png', type: 'image/png', data: png.toString('base64') })).status, 201);
  assert.ok(await wait(async () => (await demo.call('/api/photo')).json.presente), 'photo définie par l’agent');
  assert.equal((await demo.call('/api/advisor/file', { name: 'x.exe', type: 'application/octet-stream', data: Buffer.from('MZ').toString('base64') })).status, 400);
});

test('dossier lancé par l’agent de lui-même : jamais envoyé sans le bouton « Valider l’envoi »', async () => {
  const demo = await loginDemo(app);
  await demo.call('/api/advisor/message', { text: 'Tu peux te débrouiller, lance le dossier' });
  const id = await wait(async () => (await demo.call('/api/applications')).json.find(a => a.url === 'https://portail.test/offre/par-agent')?.id);
  assert.ok(id, 'dossier créé par l’agent');
  const status = await wait(async () => { const s = (await demo.call(`/api/applications/${id}`)).json.status; return ['cv', 'review'].includes(s) && s; }, 8000);
  if (status === 'cv') await demo.call(`/api/applications/${id}/cv`, { action: 'skip' });
  const notice = await wait(async () => (await demo.call('/api/advisor')).json.messages.find(m => m.role === 'systeme' && /À valider/.test(m.text)), 8000);
  assert.ok(notice, 'arrêt avant l’envoi et notification');
  assert.equal((await demo.call(`/api/applications/${id}`)).json.status, 'review', 'pas d’envoi automatique');
  const validate = notice.buttons.find(b => b.kind === 'valider');
  assert.equal((await demo.call('/api/advisor/button', { messageId: notice.id, buttonId: validate.id })).status, 200);
  assert.ok(await wait(async () => ['sending', 'confirmed'].includes((await demo.call(`/api/applications/${id}`)).json.status)), 'envoi après le clic de l’étudiant');
  const closed = await wait(async () => (await demo.call('/api/advisor')).json.messages.find(m => m.id === notice.id && m.done));
  assert.ok(closed, 'la demande réglée est fermée dans la conversation');
  assert.ok(closed.buttons.every(b => b.kind === 'nav' || b.used), 'plus de bouton d’action ouvert');
});

test('étapes visibles (pensée, outils, réponse) et historique des conversations', async () => {
  const demo = await loginDemo(app);
  const fresh = await demo.call('/api/advisor/conversation', {});
  assert.equal(fresh.status, 201);
  await demo.call('/api/advisor/message', { text: 'Finalement plutôt Lyon aussi' });
  const reply = await wait(async () => (await demo.call(`/api/advisor?conversation=${fresh.json.id}`)).json.messages.find(m => m.role === 'agent'));
  assert.ok(reply.runId, 'la réponse est liée à ses étapes');
  const run = (await demo.call(`/api/advisor/run/${reply.runId}`)).json;
  assert.deepEqual(run.etapes.map(e => e.type), ['pensee', 'outil', 'reponse']);
  assert.equal(run.etapes[1].outil, 'recherche_profil_modifier');
  assert.equal(run.etapes[1].ok, true);
  const state = (await demo.call('/api/advisor')).json;
  assert.equal(state.conversation, fresh.json.id);
  assert.ok(state.conversations.length >= 2, 'les anciennes conversations restent');
  assert.equal(state.conversations[0].titre, 'Finalement plutôt Lyon aussi');
  const old = state.conversations.at(-1);
  assert.equal((await demo.call('/api/advisor/conversation', { id: old.id })).status, 200);
  assert.ok((await demo.call('/api/advisor')).json.messages.some(m => /préfère travailler à Lyon/.test(m.text)), 'retour à une ancienne conversation');
});
