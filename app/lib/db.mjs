// Base des comptes : utilisateurs, administrateurs, sessions, jetons d'e-mail, audit et événements.
// PostgreSQL en production (DATABASE_URL) ; implémentation en mémoire pour les tests et le local.
// Aucune donnée secrète en clair : mots de passe hachés (Argon2id), jetons hachés (SHA-256).
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  email_verified_at timestamptz,
  verified_by text,
  status text NOT NULL DEFAULT 'active',
  agent_enabled boolean NOT NULL DEFAULT false,
  welcome_granted boolean NOT NULL DEFAULT false,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz,
  deleted_at timestamptz
);
CREATE TABLE IF NOT EXISTS admins (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  totp_secret_enc text,
  totp_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  kind text NOT NULL,
  subject_id uuid NOT NULL,
  csrf text NOT NULL,
  mfa_ok boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  idle_expires_at timestamptz NOT NULL,
  absolute_expires_at timestamptz NOT NULL,
  user_agent text
);
CREATE INDEX IF NOT EXISTS sessions_subject ON sessions(subject_id);
CREATE TABLE IF NOT EXISTS email_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL,
  purpose text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_tokens_user ON email_tokens(user_id, purpose);
CREATE TABLE IF NOT EXISTS admin_audit (
  id uuid PRIMARY KEY,
  admin_id uuid,
  action text NOT NULL,
  target_user_id uuid,
  reason text,
  details jsonb,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS events (
  id bigserial PRIMARY KEY,
  user_id uuid,
  type text NOT NULL,
  data jsonb,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_type_at ON events(type, at);
CREATE TABLE IF NOT EXISTS cells (
  user_id uuid PRIMARY KEY,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS email_log (
  id uuid PRIMARY KEY,
  user_id uuid,
  purpose text NOT NULL,
  ok boolean NOT NULL,
  error text,
  at timestamptz NOT NULL DEFAULT now()
);
`;

const iso = value => (value instanceof Date ? value.toISOString() : value ?? null);
const userRow = r => r && ({ id: r.id, email: r.email, passwordHash: r.password_hash, emailVerifiedAt: iso(r.email_verified_at), verifiedBy: r.verified_by, status: r.status, agentEnabled: r.agent_enabled, welcomeGranted: r.welcome_granted, isDemo: r.is_demo, createdAt: iso(r.created_at), lastSeenAt: iso(r.last_seen_at), deletedAt: iso(r.deleted_at) });
const adminRow = r => r && ({ id: r.id, email: r.email, passwordHash: r.password_hash, totpSecretEnc: r.totp_secret_enc, totpEnabled: r.totp_enabled, createdAt: iso(r.created_at), lastLoginAt: iso(r.last_login_at) });
const sessionRow = r => r && ({ tokenHash: r.token_hash, kind: r.kind, subjectId: r.subject_id, csrf: r.csrf, mfaOk: r.mfa_ok, createdAt: iso(r.created_at), lastSeenAt: iso(r.last_seen_at), idleExpiresAt: iso(r.idle_expires_at), absoluteExpiresAt: iso(r.absolute_expires_at), userAgent: r.user_agent });
const USER_COLUMNS = { emailVerifiedAt: 'email_verified_at', verifiedBy: 'verified_by', status: 'status', agentEnabled: 'agent_enabled', welcomeGranted: 'welcome_granted', lastSeenAt: 'last_seen_at', deletedAt: 'deleted_at', passwordHash: 'password_hash', email: 'email', isDemo: 'is_demo' };
const ADMIN_COLUMNS = { totpSecretEnc: 'totp_secret_enc', totpEnabled: 'totp_enabled', lastLoginAt: 'last_login_at', passwordHash: 'password_hash' };

export async function createDb({ url, file = null, log = console.log } = {}) {
  const db = url ? await createPgDb(url) : createMemoryDb(file);
  await db.init();
  log(`3abd comptes : base ${url ? 'PostgreSQL' : `locale ${file ? 'sur fichier' : 'en mémoire'} (tests et développement uniquement)`}`);
  return db;
}

async function createPgDb(url) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 8, ssl: /sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined });
  const q = (text, params) => pool.query(text, params);
  const one = async (text, params) => (await q(text, params)).rows[0] || null;
  const patch = async (table, columns, id, values) => {
    const keys = Object.keys(values).filter(k => columns[k]);
    if (!keys.length) return;
    await q(`UPDATE ${table} SET ${keys.map((k, i) => `${columns[k]} = $${i + 2}`).join(', ')} WHERE id = $1`, [id, ...keys.map(k => values[k])]);
  };
  return {
    kind: 'postgres',
    async init() { await q(SCHEMA); },
    async ping() { await q('SELECT 1'); return true; },
    async createUser({ email, passwordHash, isDemo = false }) {
      const r = await one('INSERT INTO users (id, email, password_hash, is_demo) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING *', [randomUUID(), email, passwordHash, isDemo]);
      return userRow(r);
    },
    userByEmail: async email => userRow(await one('SELECT * FROM users WHERE email = $1', [email])),
    userById: async id => userRow(await one('SELECT * FROM users WHERE id = $1', [id])),
    updateUser: (id, values) => patch('users', USER_COLUMNS, id, values),
    listUsers: async () => (await q('SELECT * FROM users ORDER BY created_at DESC')).rows.map(userRow),
    // Bonus de bienvenue unique : un seul gagnant même en cas de requêtes simultanées, avec plafond global.
    async claimWelcome(id, cap) {
      const r = await one(`UPDATE users SET welcome_granted = true WHERE id = $1 AND welcome_granted = false
        AND (SELECT count(*) FROM users WHERE welcome_granted) < $2 RETURNING id`, [id, cap]);
      return Boolean(r);
    },
    async createAdmin({ email, passwordHash }) {
      return adminRow(await one('INSERT INTO admins (id, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING *', [randomUUID(), email, passwordHash]));
    },
    adminByEmail: async email => adminRow(await one('SELECT * FROM admins WHERE email = $1', [email])),
    adminById: async id => adminRow(await one('SELECT * FROM admins WHERE id = $1', [id])),
    updateAdmin: (id, values) => patch('admins', ADMIN_COLUMNS, id, values),
    countAdmins: async () => Number((await one('SELECT count(*) AS n FROM admins')).n),
    async createSession(s) {
      await q('INSERT INTO sessions (token_hash, kind, subject_id, csrf, mfa_ok, idle_expires_at, absolute_expires_at, user_agent) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [s.tokenHash, s.kind, s.subjectId, s.csrf, Boolean(s.mfaOk), s.idleExpiresAt, s.absoluteExpiresAt, s.userAgent || null]);
    },
    getSession: async tokenHash => sessionRow(await one('SELECT * FROM sessions WHERE token_hash = $1', [tokenHash])),
    touchSession: (tokenHash, lastSeenAt, idleExpiresAt) => q('UPDATE sessions SET last_seen_at = $2, idle_expires_at = $3 WHERE token_hash = $1', [tokenHash, lastSeenAt, idleExpiresAt]),
    setSessionMfa: (tokenHash, mfaOk) => q('UPDATE sessions SET mfa_ok = $2 WHERE token_hash = $1', [tokenHash, mfaOk]),
    deleteSession: tokenHash => q('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]),
    deleteSubjectSessions: (subjectId, kind) => q('DELETE FROM sessions WHERE subject_id = $1 AND kind = $2', [subjectId, kind]),
    countSubjectSessions: async (subjectId, kind) => Number((await one('SELECT count(*) AS n FROM sessions WHERE subject_id = $1 AND kind = $2 AND absolute_expires_at > now()', [subjectId, kind])).n),
    purgeExpiredSessions: () => q('DELETE FROM sessions WHERE idle_expires_at < now() OR absolute_expires_at < now()'),
    async createToken({ tokenHash, userId, purpose, expiresAt }) {
      await q('INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1,$2,$3,$4)', [tokenHash, userId, purpose, expiresAt]);
    },
    // Usage unique, atomique : le premier qui consomme le jeton l'emporte.
    async useToken(tokenHash, purpose) {
      const r = await one('UPDATE email_tokens SET used_at = now() WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now() RETURNING user_id', [tokenHash, purpose]);
      return r ? r.user_id : null;
    },
    expireUserTokens: (userId, purpose) => q('UPDATE email_tokens SET used_at = now() WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL', [userId, purpose]),
    countRecentTokens: async (userId, purpose, sinceIso) => Number((await one('SELECT count(*) AS n FROM email_tokens WHERE user_id = $1 AND purpose = $2 AND created_at > $3', [userId, purpose, sinceIso])).n),
    audit: e => q('INSERT INTO admin_audit (id, admin_id, action, target_user_id, reason, details) VALUES ($1,$2,$3,$4,$5,$6)', [randomUUID(), e.adminId || null, e.action, e.targetUserId || null, e.reason || null, e.details ? JSON.stringify(e.details) : null]),
    listAudit: async (limit = 200) => (await q('SELECT * FROM admin_audit ORDER BY at DESC LIMIT $1', [limit])).rows.map(r => ({ id: r.id, adminId: r.admin_id, action: r.action, targetUserId: r.target_user_id, reason: r.reason, details: r.details, at: iso(r.at) })),
    event: (userId, type, data = null) => q('INSERT INTO events (user_id, type, data) VALUES ($1,$2,$3)', [userId || null, type, data ? JSON.stringify(data) : null]),
    listEvents: async sinceIso => (await q('SELECT user_id, type, data, at FROM events WHERE at >= $1 ORDER BY at', [sinceIso])).rows.map(r => ({ userId: r.user_id, type: r.type, data: r.data, at: iso(r.at) })),
    // Machines des étudiants : un document par compte (identifiants Railway, état, jetons chiffrés).
    getCell: async userId => (await one('SELECT data FROM cells WHERE user_id = $1', [userId]))?.data || null,
    listCells: async () => (await q('SELECT data FROM cells')).rows.map(r => r.data),
    saveCell: (userId, data) => q('INSERT INTO cells (user_id, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (user_id) DO UPDATE SET data = $2, updated_at = now()', [userId, JSON.stringify(data)]),
    deleteCell: userId => q('DELETE FROM cells WHERE user_id = $1', [userId]),
    emailLog: e => q('INSERT INTO email_log (id, user_id, purpose, ok, error) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), e.userId || null, e.purpose, e.ok, e.error || null]),
    listEmailLog: async sinceIso => (await q('SELECT user_id, purpose, ok, error, at FROM email_log WHERE at >= $1 ORDER BY at DESC', [sinceIso])).rows.map(r => ({ userId: r.user_id, purpose: r.purpose, ok: r.ok, error: r.error, at: iso(r.at) })),
    close: () => pool.end(),
  };
}

function createMemoryDb(file) {
  const users = new Map(); const admins = new Map(); const sessions = new Map(); const tokens = new Map();
  const auditRows = []; const events = []; const emails = []; const cells = new Map();
  const nowIso = () => new Date().toISOString();
  const clone = x => (x ? { ...x } : null);
  // Développement local : la base est recopiée dans un fichier pour survivre aux redémarrages.
  if (file && existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    for (const [map, list, key] of [[users, saved.users, 'id'], [admins, saved.admins, 'id'], [sessions, saved.sessions, 'tokenHash'], [tokens, saved.tokens, 'tokenHash']]) for (const row of list || []) map.set(row[key], row);
    for (const cell of saved.cells || []) cells.set(cell.userId, cell);
    auditRows.push(...(saved.audit || [])); events.push(...(saved.events || [])); emails.push(...(saved.emails || []));
  }
  let pending = null;
  const persist = () => {
    if (!file || pending) return;
    pending = setImmediate(() => {
      pending = null;
      writeFileSync(`${file}.tmp`, JSON.stringify({ users: [...users.values()], admins: [...admins.values()], sessions: [...sessions.values()], tokens: [...tokens.values()], cells: [...cells.values()], audit: auditRows, events, emails }));
      renameSync(`${file}.tmp`, file);
    });
  };
  const db = {
    kind: file ? 'fichier local' : 'mémoire',
    async init() {}, async ping() { return true; },
    async createUser({ email, passwordHash, isDemo = false }) {
      if ([...users.values()].some(u => u.email === email)) return null;
      const u = { id: randomUUID(), email, passwordHash, emailVerifiedAt: null, verifiedBy: null, status: 'active', agentEnabled: false, welcomeGranted: false, isDemo, createdAt: nowIso(), lastSeenAt: null, deletedAt: null };
      users.set(u.id, u); return clone(u);
    },
    userByEmail: async email => clone([...users.values()].find(u => u.email === email)),
    userById: async id => clone(users.get(id)),
    async updateUser(id, values) { const u = users.get(id); if (u) Object.assign(u, Object.fromEntries(Object.entries(values).filter(([k]) => USER_COLUMNS[k]))); },
    listUsers: async () => [...users.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(clone),
    async claimWelcome(id, cap) {
      const u = users.get(id);
      if (!u || u.welcomeGranted || [...users.values()].filter(x => x.welcomeGranted).length >= cap) return false;
      u.welcomeGranted = true; return true;
    },
    async createAdmin({ email, passwordHash }) {
      if ([...admins.values()].some(a => a.email === email)) return null;
      const a = { id: randomUUID(), email, passwordHash, totpSecretEnc: null, totpEnabled: false, createdAt: nowIso(), lastLoginAt: null };
      admins.set(a.id, a); return clone(a);
    },
    adminByEmail: async email => clone([...admins.values()].find(a => a.email === email)),
    adminById: async id => clone(admins.get(id)),
    async updateAdmin(id, values) { const a = admins.get(id); if (a) Object.assign(a, Object.fromEntries(Object.entries(values).filter(([k]) => ADMIN_COLUMNS[k]))); },
    countAdmins: async () => admins.size,
    async createSession(s) { sessions.set(s.tokenHash, { ...s, mfaOk: Boolean(s.mfaOk), createdAt: nowIso(), lastSeenAt: nowIso() }); },
    getSession: async tokenHash => clone(sessions.get(tokenHash)),
    async touchSession(tokenHash, lastSeenAt, idleExpiresAt) { const s = sessions.get(tokenHash); if (s) Object.assign(s, { lastSeenAt, idleExpiresAt }); },
    async setSessionMfa(tokenHash, mfaOk) { const s = sessions.get(tokenHash); if (s) s.mfaOk = mfaOk; },
    async deleteSession(tokenHash) { sessions.delete(tokenHash); },
    async deleteSubjectSessions(subjectId, kind) { for (const [k, s] of sessions) if (s.subjectId === subjectId && s.kind === kind) sessions.delete(k); },
    countSubjectSessions: async (subjectId, kind) => [...sessions.values()].filter(s => s.subjectId === subjectId && s.kind === kind && s.absoluteExpiresAt > nowIso()).length,
    async purgeExpiredSessions() { const n = nowIso(); for (const [k, s] of sessions) if (s.idleExpiresAt < n || s.absoluteExpiresAt < n) sessions.delete(k); },
    async createToken(t) { tokens.set(t.tokenHash, { ...t, usedAt: null, createdAt: nowIso() }); },
    async useToken(tokenHash, purpose) {
      const t = tokens.get(tokenHash);
      if (!t || t.purpose !== purpose || t.usedAt || t.expiresAt <= nowIso()) return null;
      t.usedAt = nowIso(); return t.userId;
    },
    async expireUserTokens(userId, purpose) { for (const t of tokens.values()) if (t.userId === userId && t.purpose === purpose && !t.usedAt) t.usedAt = nowIso(); },
    countRecentTokens: async (userId, purpose, sinceIso) => [...tokens.values()].filter(t => t.userId === userId && t.purpose === purpose && t.createdAt > sinceIso).length,
    async audit(e) { auditRows.push({ id: randomUUID(), adminId: e.adminId || null, action: e.action, targetUserId: e.targetUserId || null, reason: e.reason || null, details: e.details || null, at: nowIso() }); },
    listAudit: async (limit = 200) => [...auditRows].reverse().slice(0, limit),
    async event(userId, type, data = null) { events.push({ userId: userId || null, type, data, at: nowIso() }); },
    listEvents: async sinceIso => events.filter(e => e.at >= sinceIso),
    getCell: async userId => (cells.has(userId) ? structuredClone(cells.get(userId)) : null),
    listCells: async () => [...cells.values()].map(c => structuredClone(c)),
    async saveCell(userId, data) { cells.set(userId, structuredClone({ ...data, userId })); },
    async deleteCell(userId) { cells.delete(userId); },
    async emailLog(e) { emails.push({ ...e, at: nowIso() }); },
    listEmailLog: async sinceIso => emails.filter(e => e.at >= sinceIso).reverse(),
    async close() {},
  };
  // Chaque écriture est recopiée sur le fichier local.
  for (const name of ['createUser', 'updateUser', 'claimWelcome', 'createAdmin', 'updateAdmin', 'createSession', 'touchSession', 'setSessionMfa', 'deleteSession', 'deleteSubjectSessions', 'purgeExpiredSessions', 'createToken', 'useToken', 'expireUserTokens', 'audit', 'event', 'emailLog', 'saveCell', 'deleteCell']) {
    const original = db[name];
    db[name] = async (...args) => { const result = await original(...args); persist(); return result; };
  }
  return db;
}
