import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSealer } from '../lib/auth.mjs';
import { createMailbox } from '../lib/mailbox.mjs';
import { createPortalAccounts } from '../lib/portal-accounts.mjs';

test('OAuth Gmail, compte portail chiffré et e-mail de confirmation du même domaine', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-mailbox-'));
  const sealer = createSealer('clé de test stable');
  const requests = [];
  const fetchImpl = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    const path = new URL(url).pathname;
    const data = path === '/token' ? options.body.get('grant_type') === 'authorization_code'
      ? { access_token: 'access', refresh_token: 'refresh-secret', scope: 'https://www.googleapis.com/auth/gmail.readonly' }
      : { access_token: 'access-refreshed' }
      : path.endsWith('/profile') ? { emailAddress: 'Etudiant@Gmail.com' }
      : path.endsWith('/messages') ? { messages: [{ id: 'm1' }, { id: 'm2' }] }
      : path.endsWith('/m1') ? { internalDate: String(Date.now()), payload: { headers: [{ name: 'To', value: 'etudiant@gmail.com' }, { name: 'From', value: 'arnaque@evil.co.uk' }], body: { data: Buffer.from('https://evil.co.uk/verify/123').toString('base64url') } } }
      : { internalDate: String(Date.now()), payload: { headers: [{ name: 'To', value: 'etudiant@gmail.com' }, { name: 'From', value: 'contact@example.co.uk' }, { name: 'Subject', value: 'Confirme ton compte' }], body: { data: Buffer.from('Confirmer : https://www.example.co.uk/verify?token=abc').toString('base64url') } } };
    return { ok: true, json: async () => data };
  };
  const options = { dir, sealer, clientId: 'client', clientSecret: 'client-secret', redirectUri: 'https://3abd.test/api/mailbox/callback', authUrl: 'https://google.test/authorize', tokenUrl: 'https://google.test/token', apiUrl: 'https://google.test/gmail', fetchImpl };
  const mailbox = createMailbox(options);
  try {
    const start = new URL(mailbox.begin());
    assert.equal(start.searchParams.get('access_type'), 'offline');
    assert.equal(start.searchParams.get('code_challenge_method'), 'S256');
    await mailbox.complete(start.searchParams.get('state'), 'code-test');
    assert.equal(mailbox.status().email, 'etudiant@gmail.com');
    const vault = createPortalAccounts({ dir, sealer });
    const account = vault.prepare('https://auth.example.co.uk/signup', mailbox.status().email);
    assert.equal(vault.forPage('https://jobs.example.co.uk/login', mailbox.status().email).id, account.id);
    assert.equal(vault.forPage('https://jobs.example.co.uk/login', 'autre@gmail.com'), null);
    const otherAccount = vault.prepare('https://jobs.example.co.uk/login', 'autre@gmail.com');
    assert.notEqual(otherAccount.id, account.id);
    assert.equal(vault.forPage('https://jobs.example.co.uk/login', 'autre@gmail.com').id, otherAccount.id);
    assert.equal(vault.prepare('https://www.example.co.uk/', mailbox.status().email).id, account.id);
    assert.equal(vault.password(account.id).length, 20);
    assert.doesNotMatch(readFileSync(join(dir, 'portal-accounts.json'), 'utf8'), new RegExp(vault.password(account.id)));
    assert.doesNotMatch(readFileSync(join(dir, 'gmail-connection.json'), 'utf8'), /refresh-secret/);
    const restartedMailbox = createMailbox(options);
    const found = await restartedMailbox.findVerification({ portalHost: account.host, since: account.createdAt });
    assert.equal(found.link, 'https://www.example.co.uk/verify?token=abc');
    assert.equal(found.subject, 'Confirme ton compte');
    assert.equal(requests.filter(x => x.url.endsWith('/token')).length, 2);
    restartedMailbox.disconnect();
    assert.equal(restartedMailbox.status().connected, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('accès Gmail expiré ou révoqué : signalé clairement, à reconnecter', async () => {
  const dir = mkdtempSync(join(tmpdir(), '3abd-mailbox-exp-'));
  const sealer = createSealer('clé de test stable');
  let refuse = false;
  const fetchImpl = async (url, options = {}) => {
    const path = new URL(url).pathname;
    if (path === '/token' && options.body.get('grant_type') === 'refresh_token' && refuse) return { ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) };
    const data = path === '/token' ? { access_token: 'access', refresh_token: 'refresh', expires_in: 0, scope: 'https://www.googleapis.com/auth/gmail.readonly' }
      : path.endsWith('/profile') ? { emailAddress: 'etudiant@gmail.com' } : { messages: [] };
    return { ok: true, json: async () => data };
  };
  const options = { dir, sealer, clientId: 'c', clientSecret: 's', redirectUri: 'https://3abd.test/cb', authUrl: 'https://google.test/a', tokenUrl: 'https://google.test/token', apiUrl: 'https://google.test/gmail', fetchImpl };
  try {
    let mailbox = createMailbox(options);
    await mailbox.complete(new URL(mailbox.begin()).searchParams.get('state'), 'code');
    refuse = true;
    mailbox = createMailbox(options); // nouveau démarrage : plus de jeton d'accès en mémoire
    await assert.rejects(mailbox.findVerification({ portalHost: 'example.com', since: new Date().toISOString() }), /expiré/);
    assert.equal(mailbox.status().connected, false);
    assert.equal(mailbox.status().expired, true);
    refuse = false;
    await mailbox.complete(new URL(mailbox.begin()).searchParams.get('state'), 'code');
    assert.equal(mailbox.status().connected, true, 'une nouvelle connexion efface l’expiration');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
