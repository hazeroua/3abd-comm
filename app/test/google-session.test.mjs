import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFiles } from '../lib/browser-files.mjs';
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

test('l’agent connaît l’état de préparation et garde les étapes sensibles humaines', () => {
  const prompt = fillPrompt({ url: 'https://offre.test' }, { email: 'etudiant@test.fr' }, true);
  assert.match(prompt, /Session Google préparée.*oui/);
  assert.match(prompt, /déjà connecté au site de candidature/);
  assert.match(prompt, /essaie « Continuer avec Google »/);
  assert.match(fillPrompt({ url: 'https://offre.test' }, {}, false), /non confirmée/);
});

test('la connexion Google apparaît dans la configuration quand la machine est ouverte', () => {
  const me = { user: { agentEnabled: true }, setup: { profile: true, cv: true, letter: true, google: false } };
  assert.match(renderSetup(me), /Connecter Google à ta machine/);
  assert.match(renderSetup(me), /3\/4 étapes/);
  me.setup.google = true;
  assert.equal(renderSetup(me), '');
  me.user.agentEnabled = false;
  me.setup.google = false;
  assert.equal(renderSetup(me), '');
});
