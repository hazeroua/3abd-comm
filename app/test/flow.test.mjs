import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFakeGateway } from './fake-gateway.mjs';
import { startFakeLlm } from './fake-llm.mjs';
import { renderCvPdf } from '../lib/cv.mjs';
import sharp from 'sharp';
import { startApp, loginDemo } from './helpers.mjs';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
let gateway; let server; let base; let llm; let demo; const dataDir = mkdtempSync(join(tmpdir(), '3abd-'));
const PORT = 4391;

async function startServer() {
  const app = await startApp(PORT, { DATA_DIR: dataDir, OPENCLAW_GATEWAY_URL: gateway.url, OPENCLAW_GATEWAY_TOKEN: gateway.token, CAPTURE_EVERY_MS: '200', ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: llm.url, CREDIT_WELCOME_GRANT: '100000' });
  demo = await loginDemo(app);
  return app.child;
}
// Le compte de démonstration : adresse confirmée et agent ouvert.
const api = (path, body) => demo.call(path, body);
const raw = path => fetch(base + path, { headers: { cookie: demo.cookie } });
async function waitFor(id, statuses, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const { json } = await api(`/api/applications/${id}`);
    if (statuses.includes(json.status)) return json;
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error(`statut attendu ${statuses} non atteint`);
}

let PDF;
before(async () => {
  PDF = (await renderCvPdf({ nom: 'Camille Durand', titre: 'Stage marketing', contact: { email: 'camille@example.com', ville: 'Paris' }, profil: 'Étudiante en école de commerce.', experiences: [{ poste: 'Assistante marketing', organisation: 'Studio', dates: '2025', puces: ['Campagnes et analyses'] }], formations: [{ intitule: 'Programme Grande École', etablissement: 'École', dates: '2024-2027', details: ['Commerce'] }], competences: ['Excel', 'Canva'] })).toString('base64');
  gateway = await startFakeGateway({ delayMs: 20 }); llm = await startFakeLlm(); server = await startServer(); base = `http://127.0.0.1:${PORT}`;
});
after(() => { server.kill(); gateway.server.close(); llm.server.close(); });

test('santé : agent connecté', async () => {
  const { json } = await api('/api/health');
  assert.equal(json.gateway.ok, true);
  const credit = await api('/api/credits');
  assert.equal(credit.json.available, 100000);
  assert.equal(credit.json.paymentsAvailable, false);
});

test('choix du modèle : prix recalculé et préférence conservée pour le compte', async () => {
  const first = await api('/api/models');
  assert.equal(first.status, 200);
  assert.equal(first.json.choices.browser.model, 'anthropic/claude-sonnet-5-5');
  assert.equal(first.json.available.cv_read['deepseek/deepseek-flash'], false);
  assert.equal((await api('/api/models', { stage: 'cv_read', model: 'deepseek/deepseek-flash', effort: 'auto' })).status, 400);
  const chosen = await api('/api/models', { stage: 'browser', model: 'anthropic/claude-opus-5', effort: 'high' });
  assert.equal(chosen.status, 200);
  const quote = (await api('/api/credits')).json.prices.navigation;
  assert.ok(quote > 190);
  assert.equal((await api('/api/models')).json.choices.browser.effort, 'high');
  await api('/api/models', { stage: 'browser', model: 'anthropic/claude-sonnet-5-5', effort: 'auto' });
  assert.equal((await api('/api/credits')).json.prices.navigation, 190);
});

test('bibliothèque vide : CV à revoir, puis continuer sans CV', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/vide/0' });
  const cv = await waitFor(created.json.id, ['cv']);
  assert.match(cv.cv.verdict.raisons[0], /vide/);
  assert.equal((await api(`/api/applications/${cv.id}/cv`, { action: 'skip' })).status, 200);
  await waitFor(cv.id, ['review']);
});

test('bibliothèque : dépôt d’un PDF, fiche générée puis corrigée', async () => {
  const before = (await api('/api/credits')).json.balance;
  const bad = await api('/api/cvs', { nom: 'Pas un PDF', data: Buffer.from('bonjour').toString('base64') });
  assert.equal(bad.status, 400);
  assert.equal((await api('/api/credits')).json.balance, before, 'PDF invalide : pas de débit');
  const added = await api('/api/cvs', { nom: 'CV marketing', data: PDF });
  assert.equal(added.status, 201);
  assert.equal((await api('/api/credits')).json.balance, before - 10);
  assert.equal(added.json.fiche.titre, 'CV marketing');
  assert.ok(added.json.fiche.faits.length >= 2);
  assert.equal(added.json.fiche.identite, undefined, 'l’identité n’est pas renvoyée au navigateur');
  const edited = await api(`/api/cvs/${added.json.id}`, { fiche: { titre: 'CV marketing digital', competences: 'Excel, Canva, Google Analytics', langue: 'fr' } });
  assert.deepEqual(edited.json.fiche.competences, ['Excel', 'Canva', 'Google Analytics']);
  assert.equal(edited.json.ficheValidee, true);
  const pdf = await raw(`/api/cvs/${added.json.id}/pdf`);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
});

test('lettre : prix annoncé, débit unique, retour et deux révisions incluses', async () => {
  const before = (await api('/api/credits')).json.balance;
  const letterRequest = { requestId: 'letter-idempotent-1', title: 'Stage marketing', company: 'Entreprise A', description: 'Campagnes', exampleIds: [] };
  const [first, repeated] = await Promise.all([api('/api/letters', letterRequest), api('/api/letters', letterRequest)]);
  assert.equal(first.status, 201);
  assert.equal(first.json.id, repeated.json.id, 'deux clics produisent une seule lettre');
  assert.equal((await api('/api/credits')).json.balance, before - 30);
  const feedbackRequest = { requestId: 'feedback-idempotent-1', text: 'Plus direct.', global: true };
  const feedback = await api(`/api/letters/${first.json.id}/feedback`, feedbackRequest);
  assert.equal(feedback.status, 201);
  const repeatedFeedback = await api(`/api/letters/${first.json.id}/feedback`, feedbackRequest);
  assert.equal(repeatedFeedback.json.letter.feedback.length, 1, 'le retour n’est pas appliqué deux fois');
  assert.equal((await api('/api/credits')).json.balance, before - 30, 'premier retour inclus');
  const revision = await api('/api/letters', { parentId: first.json.id, title: 'Stage marketing', company: 'Entreprise A' });
  assert.equal(revision.status, 201);
  assert.equal((await api('/api/credits')).json.balance, before - 30, 'première révision incluse');
  const revision2 = await api('/api/letters', { parentId: revision.json.id, title: 'Stage marketing', company: 'Entreprise A' });
  assert.equal(revision2.status, 201);
  assert.equal((await api('/api/credits')).json.balance, before - 30, 'deuxième révision incluse');
  const revision3 = await api('/api/letters', { requestId: 'revision-extra-1', parentId: revision2.json.id, title: 'Stage marketing', company: 'Entreprise A' });
  assert.equal(revision3.status, 201);
  assert.equal((await api('/api/credits')).json.balance, before - 40, 'troisième révision à 10 crédits');
  assert.equal((await api('/api/letters', { requestId: 'revision-extra-1', parentId: revision2.json.id, title: 'Stage marketing', company: 'Entreprise A' })).json.id, revision3.json.id);
  assert.equal((await api('/api/credits')).json.balance, before - 40, 'nouvel essai sans second débit');
  assert.equal((await api('/api/letters')).json.letters.length >= 2, true);
});

test('parcours complet : remplissage, validation unique, confirmation', async () => {
  const before = (await api('/api/credits')).json.balance;
  const created = await api('/api/applications', { url: 'https://portail.test/offre/1' });
  assert.equal(created.status, 201);
  assert.equal((await api('/api/credits')).json.reserved, 190, 'navigation réservée avant le travail');
  const review = await waitFor(created.json.id, ['review']);
  assert.equal((await api('/api/credits')).json.balance, before - 190, 'débit unique quand le dossier est prêt');
  assert.equal(review.report.bouton_envoi, 'Envoyer ma candidature');
  assert.ok(review.events.some(e => e.kind === 'step' && /Nom/.test(e.text)), 'les étapes de l’agent sont visibles');
  assert.ok(review.captures.length >= 1, 'capture conservée au moment de la revue');
  const bad = await api(`/api/applications/${review.id}/approve`, { reportHash: 'faux' });
  assert.equal(bad.status, 409, 'une validation sur un dossier différent est refusée');
  const submitsBefore = gateway.stats.submits;
  const [a, b] = await Promise.all([
    api(`/api/applications/${review.id}/approve`, { reportHash: review.reportHash }),
    api(`/api/applications/${review.id}/approve`, { reportHash: review.reportHash }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409], 'un double clic ne valide qu’une fois');
  const done = await waitFor(review.id, ['confirmed', 'uncertain']);
  assert.equal(done.status, 'confirmed');
  assert.equal(done.result.reference, 'NC-2027-001');
  assert.equal(gateway.stats.submits - submitsBefore, 1, 'un seul ordre d’envoi transmis à l’agent');
  const again = await api(`/api/applications/${review.id}/approve`, { reportHash: review.reportHash });
  assert.equal(again.status, 409);
});

test('doublon : la même offre rouvre le dossier existant', async () => {
  const first = await api('/api/applications', { url: 'https://portail.test/offre/2?utm_source=x' });
  const second = await api('/api/applications', { url: 'https://portail.test/offre/2/' });
  assert.equal(second.status, 200);
  assert.equal(second.json.existed, true);
  assert.equal(second.json.id, first.json.id);
  await waitFor(first.json.id, ['review']);
});

test('action requise : réponse de l’étudiant puis reprise', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/compte/3' });
  const action = await waitFor(created.json.id, ['action']);
  assert.match(action.action.question, /disponibilité/);
  const empty = await api(`/api/applications/${action.id}/answer`, { text: '  ' });
  assert.equal(empty.status, 409);
  await api(`/api/applications/${action.id}/answer`, { text: 'Septembre 2027' });
  await waitFor(action.id, ['review']);
});

test('sans confirmation claire : envoi incertain, pas de relance', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/incertain/4' });
  const review = await waitFor(created.json.id, ['review']);
  await api(`/api/applications/${review.id}/approve`, { reportHash: review.reportHash });
  const done = await waitFor(review.id, ['confirmed', 'uncertain']);
  assert.equal(done.status, 'uncertain');
  const relaunch = await api(`/api/applications/${review.id}/relaunch`, {});
  assert.equal(relaunch.status, 409, 'un dossier déjà envoyé ne peut pas être relancé');
});

test('redémarrage : les dossiers survivent', async () => {
  const before = (await api('/api/applications')).json.length;
  const stopped = new Promise(resolve => server.once('exit', resolve)); server.kill(); await stopped; server = await startServer();
  const afterList = (await api('/api/applications')).json;
  assert.equal(afterList.length, before);
});

test('arrêter puis reprendre l’agent', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/lent/5' });
  await waitFor(created.json.id, ['running']);
  await new Promise(r => setTimeout(r, 500));
  const abortedBefore = gateway.stats.aborted;
  const stop = await api(`/api/applications/${created.json.id}/stop`, {});
  assert.equal(stop.status, 200);
  const paused = await waitFor(created.json.id, ['paused']);
  assert.ok(paused.events.some(e => /arrêté à ta demande/.test(e.text)));
  assert.equal((await api(`/api/applications/${created.json.id}/stop`, {})).status, 200, 'un second arrêt reste sans effet');
  await new Promise(r => setTimeout(r, 300));
  assert.ok(gateway.stats.aborted > abortedBefore, 'la connexion vers l’agent est coupée');
  const stepsAtStop = paused.events.filter(e => e.kind === 'step').length;
  await new Promise(r => setTimeout(r, 800));
  const still = (await api(`/api/applications/${created.json.id}`)).json;
  assert.equal(still.events.filter(e => e.kind === 'step').length, stepsAtStop, 'plus aucune étape après l’arrêt');
  const resume = await api(`/api/applications/${created.json.id}/resume`, {});
  assert.equal(resume.status, 200);
  await waitFor(created.json.id, ['review']);
});

test('arrêter un dossier qui ne tourne plus ne change rien et renvoie son état réel', async () => {
  const list = (await api('/api/applications')).json;
  const done = list.find(i => i.status === 'confirmed');
  const r = await api(`/api/applications/${done.id}/stop`, {});
  assert.equal(r.status, 200);
  assert.equal(r.json.status, 'confirmed');
});

test('coupe-circuit : une capture analysée par un modèle désactive les captures', async () => {
  const { createGateway } = await import('../lib/gateway.mjs');
  let calls = 0;
  const fakeFetch = async () => { calls++; return new Response(JSON.stringify({ ok: true, result: { content: [{ type: 'text', text: '[analyzed by anthropic/claude-opus-5-5] une page' }] } }), { status: 200 }); };
  const g = createGateway({ url: 'http://x', token: 't', fetchImpl: fakeFetch });
  assert.equal(await g.screenshot(), null);
  assert.equal(await g.screenshot(), null);
  assert.equal(calls, 1, 'aucun nouvel appel après la première analyse détectée');
  assert.match(g.screenshotError(), /analyser par un modèle/);
});

test('prise de main demandée par l’agent : gestes directs, mot de passe jamais transmis à l’agent', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/main/6' });
  const action = await waitFor(created.json.id, ['action']);
  assert.equal(action.action.type, 'prise_de_main');
  const take = await api(`/api/applications/${action.id}/control`, { op: 'take' });
  assert.equal(take.status, 200);
  await waitFor(action.id, ['control']);
  const before = gateway.stats.actions.length;
  assert.equal((await api(`/api/applications/${action.id}/control`, { op: 'click', fx: 0.5, fy: 0.25 })).status, 200);
  assert.equal((await api(`/api/applications/${action.id}/control`, { op: 'text', text: 'MotDePasse-Secret-42' })).status, 200);
  assert.equal((await api(`/api/applications/${action.id}/control`, { op: 'key', key: 'Enter' })).status, 200);
  assert.equal((await api(`/api/applications/${action.id}/control`, { op: 'key', key: 'F12' })).status, 409, 'touches hors liste refusées');
  assert.equal((await api(`/api/applications/${action.id}/control`, { op: 'click', fx: 2, fy: 0 })).status, 409);
  const sent = gateway.stats.actions.slice(before);
  assert.deepEqual(sent.find(a => a.request?.kind === 'clickCoords').request, { kind: 'clickCoords', x: 640, y: 200 }, 'clic converti en coordonnées 1280×800');
  assert.equal(sent.find(a => a.request?.kind === 'type').request.ref, 'e9', 'texte tapé dans le champ actif');
  const release = await api(`/api/applications/${action.id}/control`, { op: 'release', note: 'Je suis connecté' });
  assert.equal(release.status, 200);
  const review = await waitFor(action.id, ['review']);
  assert.ok(!gateway.stats.inputs.some(i => i.includes('MotDePasse-Secret-42')), 'le mot de passe ne part jamais vers l’agent');
  assert.ok(!JSON.stringify(review.events).includes('MotDePasse-Secret-42'), 'ni dans le journal');
  assert.ok(gateway.stats.inputs.some(i => i.includes('Je suis connecté')), 'le message de l’étudiant est transmis');
});

test('prise de main pendant que l’agent travaille, puis restitution', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/lent/7' });
  await waitFor(created.json.id, ['running']);
  await new Promise(r => setTimeout(r, 400));
  assert.equal((await api(`/api/applications/${created.json.id}/control`, { op: 'take' })).status, 200);
  await waitFor(created.json.id, ['control']);
  const other = await api('/api/applications', { url: 'https://portail.test/offre/8' });
  await new Promise(r => setTimeout(r, 600));
  assert.equal((await api(`/api/applications/${other.json.id}`)).json.status, 'queued', 'les autres dossiers attendent pendant la prise de main');
  await api(`/api/applications/${created.json.id}/control`, { op: 'release' });
  await waitFor(created.json.id, ['review']);
  await waitFor(other.json.id, ['review']);
});

test('CV bon : choisi, figé, dépôt demandé par l’agent', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/offre/cv-bon' });
  const review = await waitFor(created.json.id, ['review']);
  assert.equal(review.cv.verdict.statut, 'bon');
  assert.equal(review.cv.fige, true);
  const frozen = await raw(`/api/applications/${review.id}/cv.pdf`);
  assert.equal(frozen.status, 200, 'le CV figé du dossier est disponible');
  assert.ok(review.events.some(e => /CV retenu/.test(e.text)));
});

test('CV à revoir : raisons, génération sans invention, utilisation', async () => {
  const image = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#448877' } }).png().toBuffer();
  assert.equal((await api('/api/photo', { data: image.toString('base64') })).status, 200);
  const created = await api('/api/applications', { url: 'https://portail.test/anglais/cv' });
  const step = await waitFor(created.json.id, ['cv']);
  assert.equal(step.cv.verdict.statut, 'a_revoir');
  assert.match(step.cv.verdict.raisons[0], /anglais/);
  const beforeGeneration = (await api('/api/credits')).json.balance;
  assert.equal((await api(`/api/applications/${step.id}/cv`, { action: 'generate', instructions: 'Mets en avant le marketing', avecPhoto: true })).status, 200);
  let withProposal;
  for (let i = 0; i < 50 && !(withProposal?.cv?.proposition); i++) { await new Promise(r => setTimeout(r, 100)); withProposal = (await api(`/api/applications/${step.id}`)).json; }
  assert.ok(withProposal.cv.proposition.cvId, 'une proposition de CV est disponible');
  assert.equal((await api('/api/credits')).json.balance, beforeGeneration - 20, 'CV adapté débité une seule fois après création');
  assert.deepEqual(withProposal.cv.proposition.nonInclus, ['Salesforce'], 'les éléments absents sont signalés, pas ajoutés');
  const proposed = await raw(`/api/cvs/${withProposal.cv.proposition.cvId}/pdf`);
  assert.equal(proposed.status, 200);
  assert.ok(Buffer.from(await proposed.arrayBuffer()).includes(Buffer.from('/Subtype /Image')), 'le CV proposé contient la photo');
  assert.equal((await api(`/api/applications/${step.id}/cv`, { action: 'use', cvId: withProposal.cv.proposition.cvId })).status, 200);
  const review = await waitFor(step.id, ['review']);
  assert.equal(review.cv.cvId, withProposal.cv.proposition.cvId);
  assert.equal(review.cv.choix, 'choisi');
});

test('CV à revoir : envoyer quand même', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/anglais/quand-meme-' + Date.now() });
  const step = await waitFor(created.json.id, ['cv', 'review']);
  assert.equal(step.status, 'cv');
  await api(`/api/applications/${step.id}/cv`, { action: 'use', cvId: step.cv.cvId });
  const review = await waitFor(step.id, ['review']);
  assert.equal(review.cv.choix, 'envoyer_quand_meme');
});

test('CV à revoir : déposer un CV fait ailleurs puis réévaluer', async () => {
  const created = await api('/api/applications', { url: 'https://portail.test/anglais/ailleurs' });
  const step = await waitFor(created.json.id, ['cv']);
  await api('/api/cvs', { nom: 'CV anglais', data: PDF });
  assert.equal((await api(`/api/applications/${step.id}/cv`, { action: 'reevaluate' })).status, 200);
  const review = await waitFor(step.id, ['review']);
  assert.equal(review.cv.nom, 'CV anglais');
});

