import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { startApp, loginDemo } from './helpers.mjs';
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
  assert.deepEqual(proposal.buttons.map(b => b.kind), ['message', 'lien']);
  assert.equal((await demo.call('/api/tools/offres_lister', { input: {} })).json[0].titre, 'Stage marketing');
  const click = await demo.call('/api/advisor/button', { messageId: proposal.id, buttonId: proposal.buttons[0].id });
  assert.equal(click.status, 201);
  assert.equal(click.json.text, 'Je postule à Stage marketing chez Nova');
  assert.equal((await demo.call('/api/advisor/button', { messageId: proposal.id, buttonId: proposal.buttons[0].id })).status, 409, 'un bouton ne sert qu’une fois');
});

test('photo envoyée dans la conversation : l’agent l’utilise comme photo de CV', async () => {
  const demo = await loginDemo(app);
  const png = await sharp({ create: { width: 400, height: 500, channels: 3, background: '#8a5a33' } }).png().toBuffer();
  assert.equal((await demo.call('/api/advisor/file', { name: 'moi.png', type: 'image/png', data: png.toString('base64') })).status, 201);
  assert.ok(await wait(async () => (await demo.call('/api/photo')).json.presente), 'photo définie par l’agent');
  assert.equal((await demo.call('/api/advisor/file', { name: 'x.exe', type: 'application/octet-stream', data: Buffer.from('MZ').toString('base64') })).status, 400);
});

test('dossier prêt : notification « À valider » avec bouton, seule voie de validation hors dashboard', async () => {
  const demo = await loginDemo(app);
  await demo.call('/api/advisor');
  const created = await demo.call('/api/applications', { url: 'https://portail.test/offre/agent' });
  assert.equal(created.status, 201);
  const id = created.json.id;
  const cvWait = await wait(async () => ['cv', 'review'].includes((await demo.call(`/api/applications/${id}`)).json.status) && (await demo.call(`/api/applications/${id}`)).json.status);
  if (cvWait === 'cv') await demo.call(`/api/applications/${id}/cv`, { action: 'skip' });
  const notice = await wait(async () => (await demo.call('/api/advisor')).json.messages.find(m => m.role === 'systeme' && /À valider/.test(m.text)), 8000);
  assert.ok(notice, 'notification reçue');
  const validate = notice.buttons.find(b => b.kind === 'valider');
  const done = await demo.call('/api/advisor/button', { messageId: notice.id, buttonId: validate.id });
  assert.equal(done.status, 200);
  assert.ok(await wait(async () => ['sending', 'confirmed'].includes((await demo.call(`/api/applications/${id}`)).json.status)), 'envoi lancé par le bouton de l’étudiant');
});
