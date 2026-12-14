import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFiles, googleInterventionFromPage, isBasicGoogleConsent } from '../lib/browser-files.mjs';
import { fillPrompt } from '../lib/agent-contract.mjs';
import { renderSetup } from '../public/account.js';

function browserWithUrl(url) {
  const methods = [];
  const requests = [];
  class FakeSocket {
    constructor() { queueMicrotask(() => this.onopen?.()); }
    send(raw) {
      const request = JSON.parse(raw);
      methods.push(request.method);
      requests.push(request);
      const result = request.method === 'Target.createTarget' ? { targetId: 'google-tab' }
        : request.method === 'Target.getTargets' ? { targetInfos: [{ targetId: 'google-tab', url }] }
        : { success: true };
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id: request.id, result }) }));
    }
    close() {}
  }
  const browser = createBrowserFiles({ filesUrl: 'http://browser/files', token: 'test', cdpUrl: 'http://browser/cdp', WebSocketImpl: FakeSocket,
    fetchImpl: async () => ({ ok: true, json: async () => ({ webSocketDebuggerUrl: 'ws://browser/devtools/browser' }) }) });
  return { browser, methods, requests };
}

test('la vérification Google ne lit aucun cookie et ferme son onglet', async () => {
  const { browser, methods } = browserWithUrl('https://myaccount.google.com/');
  assert.deepEqual(await browser.checkGoogle(), { ready: true });
  assert.deepEqual(methods, ['Target.createTarget', 'Target.getTargets', 'Target.getTargets', 'Target.getTargets', 'Target.closeTarget']);
});

test('la page de connexion Google ne marque pas la configuration comme prête', async () => {
  const { browser } = browserWithUrl('https://accounts.google.com/v3/signin/identifier');
  assert.deepEqual(await browser.checkGoogle(), { ready: false });
});

test('Google est ouvert dans le navigateur persistant de la machine', async () => {
  const { browser, methods, requests } = browserWithUrl('https://accounts.google.com/');
  await browser.openGoogle();
  assert.deepEqual(methods, ['Target.createTarget', 'Target.activateTarget']);
  assert.equal(requests[0].params.url, 'https://accounts.google.com/ServiceLogin');
});

test('la validation Google indique le nombre exact sans exposer le compte', () => {
  const action = googleInterventionFromPage('https://accounts.google.com/v3/signin/challenge/dp', 'Confirmez qu’il s’agit bien de vous. Vérifiez votre Google Pixel 9a. Appuyez sur 70 sur votre téléphone. compte@exemple.fr');
  assert.equal(action.type, 'prise_de_main');
  assert.match(action.message, /70/);
  assert.doesNotMatch(action.message, /compte@/);
  assert.equal(googleInterventionFromPage('https://accounts.google.com/ServiceLogin', 'Connexion'), null);
  assert.equal(googleInterventionFromPage('https://portail.test/challenge', 'Appuyez sur 70'), null);
});

test('l’autorisation Google du portail est une décision de l’étudiant', () => {
  const action = googleInterventionFromPage('https://accounts.google.com/signin/oauth/id?client=hellowork', 'Google autorisera Hellowork à accéder à ces informations sur vous. Continuer');
  assert.equal(action.type, 'prise_de_main');
  assert.match(action.message, /clique sur « Continuer » si tu es d’accord/);
});

test('nom, photo et e-mail seulement : OpenClaw peut confirmer la connexion', () => {
  const url = 'https://accounts.google.com/signin/oauth/id?client=hellowork';
  const basic = 'Google autorisera Hellowork à accéder à ces informations sur vous\nHamza Azer\nNom et photo de profil\ncompte@exemple.fr\nAdresse e-mail\nConsultez les Règles de confidentialité';
  assert.equal(isBasicGoogleConsent(url, basic), true);
  assert.equal(googleInterventionFromPage(url, basic), null);
  assert.equal(isBasicGoogleConsent(url, basic.replace('Adresse e-mail\n', 'Adresse e-mail\nAccès à vos contacts\n')), false);
  assert.equal(googleInterventionFromPage(url, basic.replace('Adresse e-mail\n', 'Adresse e-mail\nAccès à vos contacts\n')).type, 'prise_de_main');
});

test('l’agent connaît le Gmail autorisé et garde les étapes sensibles humaines', () => {
  const prompt = fillPrompt({ url: 'https://offre.test' }, { email: 'etudiant@test.fr' }, { gmailEmail: 'etudiant@gmail.com' });
  assert.match(prompt, /Gmail reliée à 3abd.*etudiant@gmail.com/);
  assert.match(prompt, /déjà connecté au site de candidature/);
  assert.match(prompt, /connexion est nécessaire.*compte e-mail du portail/);
  assert.match(fillPrompt({ url: 'https://offre.test' }, {}), /connecter son e-mail dans le dashboard/);
  assert.match(fillPrompt({ url: 'https://offre.test' }, {}, { googleReady: true }), /Continuer avec Google »\) : oui/);
});

test('la connexion Gmail apparaît dans la configuration quand l’agent est ouvert', () => {
  const me = { user: { agentEnabled: true }, setup: { profile: true, cv: true, letter: true, google: false } };
  assert.match(renderSetup(me), /Connecter ton e-mail/);
  assert.match(renderSetup(me), /3\/4 étapes/);
  me.setup.google = true;
  assert.equal(renderSetup(me), '');
  me.user.agentEnabled = false;
  me.setup.google = false;
  assert.equal(renderSetup(me), '');
});
