import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp, client, lastLink, signupVerified, loginDemo, DEMO, ADMIN } from './helpers.mjs';
import { totpCode } from '../lib/auth.mjs';
import { startFakeGateway } from './fake-gateway.mjs';
import { startFakeRailway } from './fake-railway.mjs';

const PORT = 4395;
let app; let gateway; let railway;
const PW = 'une phrase de passe assez longue';

before(async () => {
  gateway = await startFakeGateway({ delayMs: 20, token: null });
  railway = await startFakeRailway();
  const gw = new URL(gateway.url).host;
  // Données du prototype mono-utilisateur : elles doivent arriver dans le compte de démonstration.
  const dataDir = mkdtempSync(join(tmpdir(), '3abd-comptes-'));
  mkdirSync(join(dataDir, 'captures'), { recursive: true });
  writeFileSync(join(dataDir, 'dossiers.json'), JSON.stringify({ applications: [{ id: '11111111-1111-4111-8111-111111111111', url: 'https://ancien.test/offre', canonicalUrl: 'https://ancien.test/offre', status: 'review', events: [], createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z' }], credit: { entries: [{ id: 'x', key: 'welcome:v1', units: 250, label: 'Crédits de bienvenue', kind: 'bonus', at: '2026-11-01T10:00:00.000Z' }], reservations: [], usage: [] } }));
  app = await startApp(PORT, { DATA_DIR: dataDir, CREDIT_WELCOME_GRANT: '250', CREDIT_WELCOME_GLOBAL_CAP: '3', OPENCLAW_GATEWAY_URL: gateway.url, OPENCLAW_GATEWAY_TOKEN: 'jeton-demo',
    RAILWAY_API_TOKEN: 'jeton-railway-test', RAILWAY_API_URL: railway.url, RAILWAY_PROJECT_ID: 'projet', RAILWAY_ENVIRONMENT_ID: 'prod', RAILWAY_PRIVATE_DOMAIN: '3abd-dashboard.railway.internal',
    CELL_DEV_HOSTS: `agent=${gw},files=${gw},cdp=${gw},vnc=${gw}`, CELL_POLL_MS: '50' });
});
after(() => { app.child.kill(); gateway.server.close(); railway.server.close(); });

test('migration : les données du prototype vont au compte de démonstration, avec sauvegarde', async () => {
  const demo = await loginDemo(app);
  const list = await demo.call('/api/applications');
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.map(a => a.url), ['https://ancien.test/offre']);
  assert.equal((await demo.call('/api/credits')).json.balance, 250, 'le bonus du prototype n’est pas accordé une seconde fois');
  assert.ok(existsSync(join(app.dataDir, 'backups')), 'sauvegarde créée avant la migration');
  assert.ok(!existsSync(join(app.dataDir, 'dossiers.json')), 'plus de données partagées à la racine');
  const me = await demo.call('/api/auth/me');
  assert.equal(me.json.user.agentEnabled, true);
});

test('inscription : mot de passe, réponses neutres, adresse à confirmer', async () => {
  const c = client(app.base);
  assert.equal((await c.call('/api/auth/signup', { email: 'lea@3abd.test', password: 'court', consent: true })).status, 400);
  assert.match((await c.call('/api/auth/signup', { email: 'lea@3abd.test', password: 'passwordpassword', consent: true })).json.error, /courant/);
  assert.equal((await c.call('/api/auth/signup', { email: 'lea@3abd.test', password: PW })).status, 400, 'consentement requis');
  const first = await c.call('/api/auth/signup', { email: 'Lea@3abd.test ', password: PW, consent: true });
  const duplicate = await c.call('/api/auth/signup', { email: 'lea@3abd.test', password: PW, consent: true });
  assert.equal(first.status, 200);
  assert.deepEqual(duplicate.json, first.json, 'même réponse pour une adresse déjà utilisée');
  const login = await c.call('/api/auth/login', { email: 'lea@3abd.test', password: PW });
  assert.equal(login.status, 200);
  assert.equal(login.json.user.verified, false);
  const blocked = await c.call('/api/cvs');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json.code, 'EMAIL_NOT_VERIFIED');
  const { token, to } = lastLink(app.dataDir, 'verify');
  assert.equal(to, 'lea@3abd.test');
  assert.equal((await c.call('/api/auth/verify', { token })).status, 200);
  assert.equal((await c.call('/api/auth/verify', { token })).status, 400, 'lien à usage unique');
  const credits = await c.call('/api/credits');
  assert.equal(credits.json.balance, 250, 'bonus de bienvenue après confirmation');
  const wrong = await client(app.base).call('/api/auth/login', { email: 'lea@3abd.test', password: 'mauvaise phrase de passe' });
  const unknown = await client(app.base).call('/api/auth/login', { email: 'personne@3abd.test', password: 'mauvaise phrase de passe' });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.json, unknown.json, 'même message pour un compte inconnu');
});

test('sécurité des requêtes : CSRF, autre origine, cookies', async () => {
  const c = await signupVerified(app, 'csrf@3abd.test');
  const noToken = await fetch(`${app.base}/api/letter-examples`, { method: 'POST', headers: { cookie: c.cookie, 'content-type': 'application/json' }, body: '{"title":"x","text":"y"}' });
  assert.equal(noToken.status, 403, 'jeton CSRF obligatoire');
  const otherOrigin = await fetch(`${app.base}/api/letter-examples`, { method: 'POST', headers: { cookie: c.cookie, 'x-csrf-token': c.csrf, origin: 'https://pirate.test', 'content-type': 'application/json' }, body: '{"title":"x","text":"y"}' });
  assert.equal(otherOrigin.status, 403, 'requête venant d’un autre site refusée');
  const login = await fetch(`${app.base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'csrf@3abd.test', password: PW }) });
  assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
});

test('Google dans la machine : état privé et connexion réservée aux comptes avec agent', async () => {
  const student = await signupVerified(app, 'google@3abd.test');
  const state = await student.call('/api/machine');
  assert.equal(state.status, 200);
  assert.equal(state.json.google.ready, false);
  assert.equal((await student.call('/api/machine/google/open', {})).status, 403);
  assert.equal((await student.call('/api/machine/google/check', {})).status, 403);
  assert.equal((await client(app.base).call('/api/machine')).status, 401);
});

test('isolation : un étudiant ne voit jamais les données d’un autre', async () => {
  const a = await signupVerified(app, 'alice@3abd.test');
  const b = await signupVerified(app, 'bob@3abd.test');
  const example = await a.call('/api/letter-examples', { title: 'Lettre Alice', text: 'Texte privé d’Alice.' });
  assert.equal(example.status, 201);
  assert.equal((await b.call('/api/letters')).json.examples.length, 0);
  assert.equal((await b.call(`/api/letter-examples/${example.json.id}`, undefined, { method: 'DELETE' })).status, 404);
  assert.equal((await a.call('/api/letters')).json.examples.length, 1);
  const demo = await loginDemo(app);
  const demoApp = (await demo.call('/api/applications')).json[0];
  assert.equal((await a.call(`/api/applications/${demoApp.id}`)).status, 404, 'dossier d’un autre compte introuvable');
  assert.equal((await a.call('/api/applications')).json.length, 0);
  const locked = await a.call('/api/applications', { url: 'https://portail.test/offre/alice' });
  assert.equal(locked.status, 403, 'agent fermé tant que l’admin ne l’a pas ouvert');
  assert.equal(locked.json.code, 'AGENT_LOCKED');
});

test('plafond global du bonus de bienvenue', async () => {
  // Démo + Léa + csrf ont déjà consommé les 3 bonus du plafond de test.
  const late = await signupVerified(app, 'tard@3abd.test');
  assert.equal((await late.call('/api/credits')).json.balance, 0);
});

test('mot de passe oublié : lien unique, sessions fermées', async () => {
  const c = await signupVerified(app, 'oubli@3abd.test');
  const anonymous = client(app.base);
  const unknown = await anonymous.call('/api/auth/forgot', { email: 'inconnu@3abd.test' });
  const known = await anonymous.call('/api/auth/forgot', { email: 'oubli@3abd.test' });
  assert.deepEqual(unknown.json, known.json, 'réponse neutre');
  const { token } = lastLink(app.dataDir, 'reset');
  const fresh = 'nouvelle phrase de passe bien choisie';
  assert.equal((await anonymous.call('/api/auth/reset', { token, password: fresh })).status, 200);
  assert.equal((await anonymous.call('/api/auth/reset', { token, password: fresh })).status, 400, 'lien à usage unique');
  assert.equal((await c.call('/api/credits')).status, 401, 'l’ancienne session est fermée');
  assert.equal((await client(app.base).call('/api/auth/login', { email: 'oubli@3abd.test', password: fresh })).status, 200);
});

test('compte : profil, export, déconnexion partout, suppression', async () => {
  const c = await signupVerified(app, 'zoe@3abd.test');
  const saved = await c.call('/api/account/profile', { profile: { prenom: 'Zoé', nom: 'Martin', email: 'zoe@3abd.test', formation: 'PGE', recherche: 'Stage marketing', langues: 'Français\nAnglais' } });
  assert.equal(saved.json.complete, true);
  assert.deepEqual(saved.json.profile.langues, ['Français', 'Anglais']);
  assert.equal((await c.call('/api/auth/me')).json.setup.profile, true);
  const exported = await fetch(`${app.base}/api/account/export`, { headers: { cookie: c.cookie } });
  assert.match(exported.headers.get('content-disposition'), /attachment/);
  assert.equal((await exported.json()).profil.prenom, 'Zoé');
  const second = client(app.base); await second.call('/api/auth/login', { email: 'zoe@3abd.test', password: PW });
  assert.equal((await c.call('/api/auth/logout-all', {})).status, 200);
  assert.equal((await second.call('/api/credits')).status, 401, 'toutes les sessions sont fermées');
  const again = client(app.base); await again.call('/api/auth/login', { email: 'zoe@3abd.test', password: PW });
  assert.equal((await again.call('/api/account/delete', { password: PW, confirm: 'non' })).status, 400);
  assert.equal((await again.call('/api/account/delete', { password: PW, confirm: 'SUPPRIMER' })).status, 200);
  assert.equal((await client(app.base).call('/api/auth/login', { email: 'zoe@3abd.test', password: PW })).status, 401, 'compte effacé');
});

test('admin : double authentification obligatoire, actions motivées et tracées', async () => {
  const student = await signupVerified(app, 'admin-cible@3abd.test');
  assert.equal((await student.call('/api/admin/overview')).status, 401, 'une session étudiante n’ouvre pas le cockpit');
  const admin = client(app.base);
  assert.equal((await admin.call('/api/admin/login', { email: ADMIN.email, password: 'mauvais mot de passe admin' })).status, 401);
  const login = await admin.call('/api/admin/login', ADMIN);
  assert.equal(login.status, 200);
  assert.equal(login.json.mfa, 'setup');
  assert.match(login.headers.get('set-cookie'), /SameSite=Strict/);
  assert.equal((await admin.call('/api/admin/overview')).status, 401, 'rien sans le second facteur');
  const setup = await admin.call('/api/admin/totp/setup', {});
  assert.match(setup.json.qr, /<svg/);
  assert.equal((await admin.call('/api/admin/totp', { code: '000000' })).status, 401);
  assert.equal((await admin.call('/api/admin/totp', { code: totpCode(setup.json.secret, Math.floor(Date.now() / 30000)) })).status, 200);
  const overview = await admin.call('/api/admin/overview');
  assert.equal(overview.status, 200);
  assert.ok(overview.json.kpis.every(k => typeof k.of === 'number'), 'chaque indicateur a son dénominateur');
  const users = (await admin.call('/api/admin/users')).json;
  const target = users.find(u => u.email.startsWith('ad') && u.email.endsWith('@3abd.test') && !u.demo && u.verified && !u.agentEnabled);
  assert.ok(target);
  assert.ok(!users.some(u => u.email === 'admin-cible@3abd.test'), 'adresses masquées');
  assert.equal((await admin.call(`/api/admin/users/${target.id}/action`, { action: 'agent_on' })).status, 400, 'motif obligatoire');
  assert.equal((await admin.call(`/api/admin/users/${target.id}/action`, { action: 'agent_on', reason: 'Pilote groupe 1' })).status, 200);
  assert.equal((await admin.call(`/api/admin/users/${target.id}/action`, { action: 'grant', units: 200, reason: 'Geste commercial' })).status, 200);
  assert.equal((await admin.call(`/api/admin/users/${target.id}/action`, { action: 'reveal', reason: 'Support demandé' })).json.email, 'admin-cible@3abd.test');
  assert.equal((await student.call('/api/credits')).json.balance, 200);
  // Ouvrir l'agent crée la machine personnelle de l'étudiant : un navigateur et un agent, chacun avec son disque.
  let machine;
  for (let i = 0; i < 100; i++) { machine = (await student.call('/api/machine')).json; if (machine.status === 'ready') break; await new Promise(r => setTimeout(r, 50)); }
  assert.equal(machine.status, 'ready');
  const creates = railway.calls.filter(c => c.op === 'serviceCreate').map(c => c.variables.input);
  assert.equal(creates.length, 2);
  const browserService = creates.find(c => c.name.endsWith('-browser'));
  const agentService = creates.find(c => c.name.endsWith('-agent'));
  assert.ok(browserService && agentService);
  assert.equal(browserService.source.repo, 'hazeroua/3abd-comm');
  assert.match(browserService.variables.ALLOWED_HOSTS, new RegExp(`^${agentService.name}\\.railway\\.internal,3abd-dashboard\\.railway\\.internal$`), 'le navigateur n’accepte que son agent et le dashboard');
  assert.ok(agentService.variables.OPENCLAW_GATEWAY_TOKEN.length >= 32, 'jeton propre à la machine');
  assert.equal(railway.calls.filter(c => c.op === 'volumeCreate').length, 2, 'un disque pour le navigateur, un pour l’agent');
  const startCommand = railway.calls.find(c => c.op === 'serviceInstanceUpdate' && c.variables.input.startCommand).variables.input.startCommand;
  assert.match(startCommand, new RegExp(`${browserService.name}\\.railway\\.internal:9223`), 'l’agent pilote le navigateur de sa propre machine');
  const created = await student.call('/api/applications', { url: 'https://portail.test/offre/admin' });
  assert.equal(created.status, 201, 'agent ouvert par l’admin');
  const usersAfter = await admin.call('/api/admin/users');
  assert.ok(!JSON.stringify(usersAfter.json).includes(agentService.variables.OPENCLAW_GATEWAY_TOKEN), 'aucun jeton de machine dans le cockpit');
  const other = await signupVerified(app, 'voisin@3abd.test');
  assert.equal((await other.call('/api/machine')).json.status, 'none', 'un autre étudiant n’a pas accès à cette machine');
  const audit = (await admin.call('/api/admin/audit')).json;
  for (const action of ['agent_on', 'credits_grant', 'reveal_email', 'admin_totp_enabled']) assert.ok(audit.some(r => r.action === action), `${action} au journal`);
  assert.ok(audit.find(r => r.action === 'credits_grant').reason === 'Geste commercial');
  assert.ok(!JSON.stringify(audit).includes(PW), 'aucun mot de passe au journal');
  // Validation manuelle quand l'e-mail n'arrive pas.
  const pending = client(app.base);
  await pending.call('/api/auth/signup', { email: 'manuel@3abd.test', password: PW, consent: true });
  const manual = (await admin.call('/api/admin/users')).json.find(u => !u.verified);
  assert.equal((await admin.call(`/api/admin/users/${manual.id}/action`, { action: 'verify', reason: 'E-mail non reçu, vérifié par téléphone' })).status, 200);
  await pending.call('/api/auth/login', { email: 'manuel@3abd.test', password: PW });
  assert.equal((await pending.call('/api/auth/me')).json.user.verified, true);
  // Suspension : les sessions de l'étudiant sont fermées.
  assert.equal((await admin.call(`/api/admin/users/${target.id}/action`, { action: 'suspend', reason: 'Test de suspension' })).status, 200);
  assert.equal((await student.call('/api/credits')).status, 401);
  assert.equal((await admin.call('/api/admin/funnel?days=30')).json.steps[0].label, 'Inscrits');
  // Effacer la machine supprime ses deux services et ses deux disques.
  assert.equal((await admin.call(`/api/admin/users/${target.id}/action`, { action: 'cell_delete', reason: 'Fin du pilote' })).status, 200);
  assert.equal(railway.calls.filter(c => c.op === 'serviceDelete').length, 2);
  assert.equal(railway.calls.filter(c => c.op === 'volumeDelete').length, 2);
});
