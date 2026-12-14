// Aides des tests : démarrer le serveur avec une boîte d'envoi sur fichier, créer des comptes, parler à l'API
// avec un cookie de session et le jeton CSRF comme le ferait le navigateur.
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEMO = { email: 'demo@3abd.test', password: 'phrase de passe démo pour les tests' };
export const ADMIN = { email: 'admin@3abd.test', password: 'phrase de passe admin pour les tests' };

export async function startApp(port, extraEnv = {}) {
  const dataDir = extraEnv.DATA_DIR || mkdtempSync(join(tmpdir(), '3abd-'));
  const env = {
    ...process.env, PORT: String(port), DATA_DIR: dataDir, NODE_ENV: 'test', EMAIL_TRANSPORT: 'file', PASSWORD_BREACH_CHECK: 'off', RATE_LIMIT_SCALE: '50', AUTO_SUBMIT: '0',
    DEMO_ACCOUNT_EMAIL: DEMO.email, DEMO_ACCOUNT_PASSWORD: DEMO.password, ADMIN_EMAIL: ADMIN.email, ADMIN_BOOTSTRAP_PASSWORD: ADMIN.password,
    SESSION_SECRET: 'secret-de-test', OPENCLAW_GATEWAY_URL: 'http://127.0.0.1:1', OPENCLAW_GATEWAY_TOKEN: 'x', ...extraEnv,
  };
  // TEST_DATABASE_URL : rejoue un fichier de tests contre un vrai PostgreSQL (base vidée avant).
  delete env.DATABASE_URL;
  if (extraEnv.DATABASE_URL || process.env.TEST_DATABASE_URL) env.DATABASE_URL = extraEnv.DATABASE_URL || process.env.TEST_DATABASE_URL;
  const child = spawn(process.execPath, ['server.mjs'], { cwd: appDir, env, stdio: process.env.TEST_LOGS ? 'inherit' : 'ignore' });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) { try { const r = await fetch(`${base}/healthz`); if (r.ok) return { child, base, dataDir }; } catch {} await new Promise(r => setTimeout(r, 100)); }
  child.kill();
  throw new Error('Le serveur de test ne démarre pas.');
}

export function client(base) {
  let cookie = ''; let csrf = '';
  async function call(path, body, { method } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (cookie) headers.cookie = cookie;
    if (csrf) headers['x-csrf-token'] = csrf;
    const r = await fetch(base + path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const set = r.headers.get('set-cookie');
    if (set) { const pair = set.split(';')[0]; cookie = pair.endsWith('=') ? '' : pair; }
    const type = r.headers.get('content-type') || '';
    const json = type.includes('json') ? await r.json().catch(() => null) : null;
    if (json?.csrf) csrf = json.csrf;
    return { status: r.status, json, headers: r.headers };
  }
  return { call, get cookie() { return cookie; }, get csrf() { return csrf; }, setCsrf(value) { csrf = value; } };
}

export function lastLink(dataDir, purpose) {
  const dir = join(dataDir, 'outbox');
  const files = readdirSync(dir).filter(f => f.includes(`-${purpose}-`)).sort();
  if (!files.length) return null;
  const mail = JSON.parse(readFileSync(join(dir, files.at(-1)), 'utf8'));
  return { to: mail.to, token: mail.text.match(/jeton=([\w-]+)/)?.[1] };
}

export async function signupVerified(app, email, password = 'une phrase de passe assez longue') {
  const c = client(app.base);
  const signup = await c.call('/api/auth/signup', { email, password, consent: true });
  if (signup.status !== 200) throw new Error(`inscription : ${signup.status} ${JSON.stringify(signup.json)}`);
  const { token } = lastLink(app.dataDir, 'verify');
  const verify = await c.call('/api/auth/verify', { token });
  if (verify.status !== 200) throw new Error('vérification impossible');
  const login = await c.call('/api/auth/login', { email, password });
  if (login.status !== 200) throw new Error('connexion impossible');
  return c;
}

export async function loginDemo(app) {
  const c = client(app.base);
  const r = await c.call('/api/auth/login', DEMO);
  if (r.status !== 200) throw new Error(`connexion démo : ${r.status}`);
  return c;
}
