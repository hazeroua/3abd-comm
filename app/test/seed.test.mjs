import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, client } from './helpers.mjs';

let app;
after(() => app?.child.kill());

test('comptes de test : connexion par identifiant court, admin réinitialisable', async () => {
  app = await startApp(4397, { SEED_ACCOUNTS: 'etudiant1:password,etudiant2:password', ADMIN_EMAIL: 'admin', ADMIN_BOOTSTRAP_PASSWORD: 'admin', WEAK_TEST_PASSWORDS: '1', ADMIN_PASSWORD_RESET: '1' });
  const s = client(app.base);
  const login = await s.call('/api/auth/login', { email: 'etudiant1', password: 'password' });
  assert.equal(login.status, 200);
  assert.equal(login.json.user.email, 'etudiant1@3abd.app');
  assert.equal(login.json.user.verified, true);
  assert.equal(login.json.user.agentEnabled, false);
  assert.equal((await s.call('/api/credits')).json.balance, 250);
  assert.equal((await client(app.base).call('/api/auth/login', { email: 'etudiant2@3abd.app', password: 'password' })).status, 200);
  const a = client(app.base);
  const admin = await a.call('/api/admin/login', { email: 'admin', password: 'admin' });
  assert.equal(admin.status, 200);
  assert.equal(admin.json.mfa, 'setup', 'la double authentification reste obligatoire');
  // L'inscription publique garde la règle des 15 caractères.
  // Phase de test : double authentification désactivable.
  app.child.kill();
  app = await startApp(4398, { SEED_ACCOUNTS: 'etudiant1:password', ADMIN_EMAIL: 'admin', ADMIN_BOOTSTRAP_PASSWORD: 'admin', WEAK_TEST_PASSWORDS: '1', ADMIN_MFA: 'off' });
  const b = client(app.base);
  const direct = await b.call('/api/admin/login', { email: 'admin', password: 'admin' });
  assert.equal(direct.json.mfa, 'none');
  // Sans jeton Railway, ouvrir l'agent garde la demande visible au lieu de l'oublier.
  const seeded = client(app.base);
  const users = (await b.call('/api/admin/users')).json;
  const target = users.find(u => !u.demo);
  if (target) {
    const opened = await b.call(`/api/admin/users/${target.id}/action`, { action: 'agent_on', reason: 'Essai sans jeton' });
    assert.match(opened.json.warning, /RAILWAY_API_TOKEN/);
    const after = (await b.call('/api/admin/users')).json.find(u => u.id === target.id);
    assert.equal(after.machine.status, 'error');
    assert.match(after.machine.error, /automatiquement/);
  }
  void seeded;
  const overview = await b.call('/api/admin/overview');
  assert.equal(overview.status, 200);
  assert.equal(overview.json.mfaRequired, false);
  assert.equal((await client(app.base).call('/api/auth/signup', { email: 'x@3abd.test', password: 'password', consent: true })).status, 400);
});
