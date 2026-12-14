// Cockpit admin : session séparée, double authentification obligatoire, chaque consultation et
// chaque modification inscrite au journal d'audit. L'admin ne voit jamais un mot de passe et ne lance
// jamais de candidature à la place d'un étudiant.
import QRCode from 'qrcode';
import { send, readJson, clientIp, crossSite, maskEmail } from './http.mjs';
import { hashPassword, verifyPassword, verifyAgainstDummy, normalizeEmail, normalizeLogin, createRateLimiter, newTotpSecret, verifyTotp, otpauthUri, createSealer } from './auth.mjs';

const DAY = 86_400_000;
const STUCK = new Set(['action', 'cv', 'review', 'uncertain', 'failed', 'interrupted', 'paused', 'control']);
const SENT = new Set(['confirmed']);

export function createAdmin({ db, accounts, tenants, cells, mailer, env, welcomeCredits, welcomeCap, log = console.log }) {
  const keyMaterial = env.SECRETS_KEY || env.SESSION_SECRET;
  if (!keyMaterial && env.NODE_ENV === 'production') throw new Error('SESSION_SECRET (ou SECRETS_KEY) est requis pour chiffrer la double authentification.');
  const sealer = createSealer(keyMaterial || 'dev-local-uniquement');
  // ADMIN_MFA=off : double authentification désactivée (phase de test uniquement, signalé dans le cockpit).
  const mfaRequired = env.ADMIN_MFA !== 'off';
  if (!mfaRequired) log('3abd admin : ATTENTION, double authentification admin désactivée (ADMIN_MFA=off).');
  const loginLimit = createRateLimiter({ limit: 10, windowMs: 15 * 60_000 });
  const totpLimit = createRateLimiter({ limit: 6, windowMs: 5 * 60_000 });

  async function bootstrap() {
    const email = normalizeLogin(env.ADMIN_EMAIL, env.LOGIN_DOMAIN);
    const weakAllowed = env.WEAK_TEST_PASSWORDS === '1';
    if (!email || !env.ADMIN_BOOTSTRAP_PASSWORD) { if (!(await db.countAdmins())) log('3abd admin : aucun compte admin (ADMIN_EMAIL et ADMIN_BOOTSTRAP_PASSWORD absents).'); return; }
    if (String(env.ADMIN_BOOTSTRAP_PASSWORD).length < 15 && !weakAllowed) throw new Error('ADMIN_BOOTSTRAP_PASSWORD doit faire au moins 15 caractères (ou WEAK_TEST_PASSWORDS=1 pour un environnement de test).');
    if (weakAllowed) log('3abd admin : ATTENTION, mots de passe de test faibles autorisés (WEAK_TEST_PASSWORDS=1). La double authentification reste obligatoire.');
    const existing = await db.adminByEmail(email);
    if (existing) {
      // Remise à zéro demandée : le mot de passe reprend ADMIN_BOOTSTRAP_PASSWORD (la double authentification est conservée).
      if (env.ADMIN_PASSWORD_RESET === '1' && !(await verifyPassword(existing.passwordHash, String(env.ADMIN_BOOTSTRAP_PASSWORD)))) {
        await db.updateAdmin(existing.id, { passwordHash: await hashPassword(String(env.ADMIN_BOOTSTRAP_PASSWORD)) });
        await db.audit({ adminId: existing.id, action: 'admin_password_reset', details: { by: 'bootstrap' } });
        log('3abd admin : mot de passe admin remis à la valeur de démarrage.');
      }
      return;
    }
    await db.createAdmin({ email, passwordHash: await hashPassword(String(env.ADMIN_BOOTSTRAP_PASSWORD)) });
    await db.audit({ action: 'admin_created', details: { by: 'bootstrap' } });
    log('3abd admin : compte admin créé au démarrage (double authentification à configurer à la première connexion).');
  }

  const audit = (admin, action, extra = {}) => db.audit({ adminId: admin.id, action, ...extra });
  const reasonOf = body => { const reason = String(body.reason || '').trim(); return reason.length >= 5 ? reason.slice(0, 500) : null; };

  async function collect() {
    const users = (await db.listUsers()).filter(u => !u.deletedAt);
    const rows = await Promise.all(users.map(async user => ({ user, machine: user.agentEnabled || user.isDemo ? await cells.state(user) : await cells.state(user).catch(() => ({ status: 'none' })), data: user.emailVerifiedAt ? tenants.summary(user.id) : { applications: [], credits: null, cvs: 0, letters: 0, profileComplete: false } })));
    return { users, rows };
  }
  const userView = ({ user, data, machine }) => ({
    machine: { status: machine.status, awake: Boolean(machine.awake), error: machine.error || null, shared: Boolean(machine.shared) },
    id: user.id, email: maskEmail(user.email), status: user.status, verified: Boolean(user.emailVerifiedAt), verifiedBy: user.verifiedBy,
    agentEnabled: user.agentEnabled, demo: user.isDemo, welcome: user.welcomeGranted, createdAt: user.createdAt, lastSeenAt: user.lastSeenAt,
    profileComplete: data.profileComplete, cvs: data.cvs, letters: data.letters, applications: data.applications.length,
    sent: data.applications.filter(a => SENT.has(a.status)).length,
    balance: data.credits?.balance ?? 0, available: data.credits?.available ?? 0,
  });

  async function overview() {
    const { users, rows } = await collect();
    const since7 = new Date(Date.now() - 7 * DAY).toISOString();
    const apps = rows.flatMap(({ user, data }) => data.applications.map(a => ({ a, user })));
    const todo = [];
    for (const { a, user } of apps) if (STUCK.has(a.status) && Date.parse(a.updatedAt) < Date.now() - 2 * 3_600_000) todo.push({ kind: 'dossier', label: `Dossier bloqué (${a.status}) depuis ${Math.round((Date.now() - Date.parse(a.updatedAt)) / 3_600_000)} h`, user: maskEmail(user.email), userId: user.id, at: a.updatedAt });
    for (const user of users) if (!user.emailVerifiedAt && Date.parse(user.createdAt) < Date.now() - DAY) todo.push({ kind: 'compte', label: 'Adresse non confirmée depuis plus de 24 h', user: maskEmail(user.email), userId: user.id, at: user.createdAt });
    const emails = await db.listEmailLog(since7);
    const failedEmails = emails.filter(e => !e.ok);
    if (failedEmails.length) todo.push({ kind: 'e-mail', label: `${failedEmails.length} e-mail(s) non envoyé(s) sur 7 jours`, at: failedEmails[0].at });
    const welcomeUsed = users.filter(u => u.welcomeGranted).length;
    if (welcomeUsed >= welcomeCap * 0.9) todo.push({ kind: 'crédits', label: `Plafond des bonus de bienvenue presque atteint (${welcomeUsed}/${welcomeCap})` });
    const verified = users.filter(u => u.emailVerifiedAt);
    const active7 = users.filter(u => u.lastSeenAt && u.lastSeenAt >= since7);
    const sent = apps.filter(({ a }) => SENT.has(a.status));
    const usage = rows.flatMap(({ user, data }) => data.credits ? tenants.open(user.id).store.credit().usage : []);
    const costMicro = usage.reduce((sum, u) => sum + (u.microUsd || 0), 0);
    const consumed = rows.reduce((sum, { data }) => sum + (data.credits?.entries || []).filter(e => e.units < 0).reduce((s, e) => s - e.units, 0), 0);
    return {
      todo: todo.sort((x, y) => String(x.at || '').localeCompare(String(y.at || ''))).slice(0, 50),
      kpis: [
        { label: 'Adresses confirmées', value: verified.length, of: users.length },
        { label: 'Actifs sur 7 jours', value: active7.length, of: verified.length },
        { label: 'Agent autorisé', value: users.filter(u => u.agentEnabled).length, of: verified.length },
        { label: 'Dossiers envoyés', value: sent.length, of: apps.length },
        { label: 'Dossiers bloqués', value: apps.filter(({ a }) => STUCK.has(a.status)).length, of: apps.length },
        { label: 'Bonus de bienvenue', value: welcomeUsed, of: welcomeCap },
      ],
      money: { creditsConsumed: consumed, modelCostUsd: Math.round(costMicro / 10_000) / 100, unmeasured: usage.filter(u => !u.measured).length },
      emailService: mailer.configured,
      mfaRequired,
    };
  }

  async function funnel(days) {
    const since = new Date(Date.now() - days * DAY).toISOString();
    const { users, rows } = await collect();
    const cohort = users.filter(u => u.createdAt >= since);
    const ids = new Set(cohort.map(u => u.id));
    const byId = new Map(rows.map(r => [r.user.id, r.data]));
    const steps = [
      ['Inscrits', u => true],
      ['Adresse confirmée', u => Boolean(u.emailVerifiedAt)],
      ['Profil complété', u => byId.get(u.id)?.profileComplete],
      ['Premier CV ajouté', u => byId.get(u.id)?.cvs > 0],
      ['Premier dossier créé', u => byId.get(u.id)?.applications.length > 0],
      ['Candidature envoyée', u => byId.get(u.id)?.applications.some(a => SENT.has(a.status))],
    ];
    let previous = cohort.length;
    const out = steps.map(([label, test]) => { const value = cohort.filter(test).length; const step = { label, value, of: previous, total: cohort.length }; previous = value; return step; });
    const blockers = {};
    for (const { user, data } of rows) if (ids.has(user.id)) for (const a of data.applications) if (STUCK.has(a.status)) blockers[a.status] = (blockers[a.status] || 0) + 1;
    return { days, steps: out, blockers };
  }

  async function applications() {
    const { rows } = await collect();
    return rows.flatMap(({ user, data }) => data.applications.map(a => ({
      id: a.id, userId: user.id, user: maskEmail(user.email), status: a.status, site: (() => { try { return new URL(a.url).hostname; } catch { return '?'; } })(),
      intitule: a.offre?.intitule || null, entreprise: a.offre?.entreprise || null, createdAt: a.createdAt, updatedAt: a.updatedAt,
      cv: a.cv?.verdict || null, budgetReached: Boolean(a.creditBudgetReached),
    }))).sort((x, y) => String(y.updatedAt).localeCompare(String(x.updatedAt)));
  }

  async function creditsView() {
    const { users, rows } = await collect();
    const perUser = rows.filter(r => r.data.credits).map(({ user, data }) => {
      const usage = tenants.open(user.id).store.credit().usage;
      return { userId: user.id, user: maskEmail(user.email), balance: data.credits.balance, reserved: data.credits.reserved,
        granted: data.credits.entries.filter(e => e.units > 0).reduce((s, e) => s + e.units, 0),
        consumed: data.credits.entries.filter(e => e.units < 0).reduce((s, e) => s - e.units, 0),
        modelCostUsd: Math.round(usage.reduce((s, u) => s + (u.microUsd || 0), 0) / 10_000) / 100, calls: usage.length };
    });
    const bySource = {};
    for (const { user, data } of rows) if (data.credits) for (const u of tenants.open(user.id).store.credit().usage) {
      const key = `${u.source || 'autre'} · ${u.model}`;
      bySource[key] = bySource[key] || { calls: 0, microUsd: 0 };
      bySource[key].calls += 1; bySource[key].microUsd += u.microUsd || 0;
    }
    return { perUser, bySource: Object.entries(bySource).map(([key, v]) => ({ key, calls: v.calls, costUsd: Math.round(v.microUsd / 10_000) / 100 })), welcome: { units: welcomeCredits, used: users.filter(u => u.welcomeGranted).length, cap: welcomeCap } };
  }

  async function userAction(admin, userId, body) {
    const reason = reasonOf(body);
    if (!reason) return [400, { error: 'Indique un motif (5 caractères minimum) : il est inscrit au journal.' }];
    const user = await db.userById(userId);
    if (!user || user.deletedAt) return [404, { error: 'Compte introuvable.' }];
    const action = String(body.action || '');
    const units = Number(body.units);
    switch (action) {
      case 'reveal':
        await audit(admin, 'reveal_email', { targetUserId: userId, reason });
        return [200, { email: user.email }];
      case 'grant': case 'refund': {
        if (!Number.isSafeInteger(units) || units <= 0 || units > 10_000) return [400, { error: 'Montant entre 1 et 10 000 crédits.' }];
        if (!user.emailVerifiedAt) return [409, { error: 'Le compte doit d’abord avoir une adresse confirmée.' }];
        const entry = tenants.open(userId).credits.grant(`admin:${action}:${Date.now()}`, units, action === 'refund' ? `Remboursement : ${reason}` : `Crédits offerts : ${reason}`);
        await audit(admin, `credits_${action}`, { targetUserId: userId, reason, details: { units, entryId: entry.id } });
        return [200, { ok: true }];
      }
      case 'agent_on': case 'agent_off': {
        if (action === 'agent_on' && !user.emailVerifiedAt) return [409, { error: 'Le compte doit d’abord avoir une adresse confirmée.' }];
        await db.updateUser(userId, { agentEnabled: action === 'agent_on' });
        await audit(admin, action, { targetUserId: userId, reason });
        if (user.isDemo) return [200, { ok: true }];
        // Ouvrir l'agent crée la machine de l'étudiant (quelques minutes) ; le fermer l'arrête sans l'effacer.
        try {
          if (action === 'agent_on') await cells.provision(user);
          else await cells.stop(userId);
        } catch (error) { return [200, { ok: true, warning: error.message }]; }
        return [200, { ok: true }];
      }
      case 'cell_retry':
        try { await cells.provision(user); } catch (error) { return [409, { error: error.message }]; }
        await audit(admin, 'cell_retry', { targetUserId: userId, reason });
        return [200, { ok: true }];
      case 'cell_stop':
        await cells.stop(userId);
        await audit(admin, 'cell_stop', { targetUserId: userId, reason });
        return [200, { ok: true }];
      case 'cell_delete':
        if (user.isDemo) return [409, { error: 'La machine de démonstration est la machine d’origine : elle ne se supprime pas ici.' }];
        await db.updateUser(userId, { agentEnabled: false });
        await cells.destroy(userId);
        tenants.open(userId).saveGoogleSession({ ready: false });
        await audit(admin, 'cell_delete', { targetUserId: userId, reason });
        return [200, { ok: true }];
      case 'suspend': case 'reactivate':
        await db.updateUser(userId, { status: action === 'suspend' ? 'suspended' : 'active' });
        if (action === 'suspend') await db.deleteSubjectSessions(userId, 'user');
        await audit(admin, action, { targetUserId: userId, reason });
        return [200, { ok: true }];
      case 'verify':
        if (user.emailVerifiedAt) return [409, { error: 'Adresse déjà confirmée.' }];
        await accounts.markVerified(userId, 'admin');
        await audit(admin, 'manual_verify', { targetUserId: userId, reason });
        return [200, { ok: true }];
      case 'resend':
        if (!mailer.configured) return [503, { error: 'Service d’e-mail non configuré (RESEND_API_KEY).' }];
        await audit(admin, 'resend_verification', { targetUserId: userId, reason });
        return [200, { ok: (await accounts.sendVerification({ headers: {} }, user)).ok }];
      default: return [400, { error: 'Action inconnue.' }];
    }
  }

  async function handle(request, response, path) {
    const method = request.method;
    const ip = clientIp(request);
    if (method === 'POST' && crossSite(request)) return send(response, 403, { error: 'Requête refusée (origine différente).' });

    if (path === '/api/admin/login' && method === 'POST') {
      const check = loginLimit.check(ip);
      if (!check.allowed) return send(response, 429, { error: 'Trop de tentatives. Réessaie plus tard.' });
      const body = await readJson(request, 3000);
      const admin = await db.adminByEmail(normalizeLogin(body.email, env.LOGIN_DOMAIN) || '');
      const ok = admin ? await verifyPassword(admin.passwordHash, String(body.password || '')) : await verifyAgainstDummy(String(body.password || ''));
      if (!ok) { loginLimit.hit(ip); await db.audit({ action: 'admin_login_failed', details: { ip } }); return send(response, 401, { error: 'Identifiants incorrects.' }); }
      if (!mfaRequired) {
        const session = await accounts.openSession('admin', admin.id, request, { mfaOk: true });
        await db.updateAdmin(admin.id, { lastLoginAt: new Date().toISOString() });
        await audit(admin, 'admin_login', { details: { doubleAuthentification: false } });
        return send(response, 200, { ok: true, csrf: session.csrf, mfa: 'none' }, { 'set-cookie': session.setCookie });
      }
      const session = await accounts.openSession('admin', admin.id, request);
      await audit(admin, 'admin_login_password');
      return send(response, 200, { ok: true, csrf: session.csrf, mfa: admin.totpEnabled ? 'code' : 'setup' }, { 'set-cookie': session.setCookie });
    }

    const session = await accounts.readSession(request, 'admin');
    const admin = session ? await db.adminById(session.subjectId) : null;
    if (!session || !admin) return send(response, 401, { error: 'Connexion admin requise.' });
    if (method !== 'GET' && !accounts.csrfOk(request, session)) return send(response, 403, { error: 'Session expirée. Recharge la page.' });

    if (path === '/api/admin/logout' && method === 'POST') { await db.deleteSession(session.hash); return send(response, 200, { ok: true }, { 'set-cookie': accounts.clearCookie('admin') }); }
    if (path === '/api/admin/me') return send(response, 200, { email: admin.email, csrf: session.csrf, mfaOk: session.mfaOk, mfa: admin.totpEnabled ? 'code' : 'setup' });

    if (path === '/api/admin/totp/setup' && method === 'POST') {
      if (admin.totpEnabled) return send(response, 409, { error: 'Double authentification déjà configurée.' });
      const secret = newTotpSecret();
      await db.updateAdmin(admin.id, { totpSecretEnc: sealer.seal(secret) });
      const uri = otpauthUri(secret, admin.email);
      return send(response, 200, { secret, qr: await QRCode.toString(uri, { type: 'svg', margin: 1 }) });
    }
    if (path === '/api/admin/totp' && method === 'POST') {
      const check = totpLimit.check(session.hash);
      if (!check.allowed) return send(response, 429, { error: 'Trop de codes faux. Attends quelques minutes.' });
      const { code } = await readJson(request, 500);
      if (!admin.totpSecretEnc) return send(response, 409, { error: 'Configure d’abord la double authentification.' });
      if (!verifyTotp(sealer.open(admin.totpSecretEnc), code, admin.id)) { totpLimit.hit(session.hash); await audit(admin, 'admin_totp_failed'); return send(response, 401, { error: 'Code incorrect.' }); }
      if (!admin.totpEnabled) { await db.updateAdmin(admin.id, { totpEnabled: true }); await audit(admin, 'admin_totp_enabled'); }
      // Nouvelle session après la double authentification (évite la fixation de session).
      await db.deleteSession(session.hash);
      const fresh = await accounts.openSession('admin', admin.id, request, { mfaOk: true });
      await db.updateAdmin(admin.id, { lastLoginAt: new Date().toISOString() });
      await audit(admin, 'admin_login');
      return send(response, 200, { ok: true, csrf: fresh.csrf }, { 'set-cookie': fresh.setCookie });
    }
    if (!session.mfaOk) return send(response, 401, { error: 'Double authentification requise.', mfa: admin.totpEnabled ? 'code' : 'setup' });

    if (path === '/api/admin/overview') { await audit(admin, 'view_overview'); return send(response, 200, await overview()); }
    if (path === '/api/admin/funnel') {
      const days = [7, 30, 90].includes(Number(new URL(request.url, 'http://x').searchParams.get('days'))) ? Number(new URL(request.url, 'http://x').searchParams.get('days')) : 30;
      await audit(admin, 'view_funnel'); return send(response, 200, await funnel(days));
    }
    if (path === '/api/admin/applications') { await audit(admin, 'view_applications'); return send(response, 200, await applications()); }
    if (path === '/api/admin/credits') { await audit(admin, 'view_credits'); return send(response, 200, await creditsView()); }
    if (path === '/api/admin/users') { await audit(admin, 'view_users'); const { rows } = await collect(); return send(response, 200, rows.map(userView)); }
    if (path === '/api/admin/audit') {
      const rows = await db.listAudit(300);
      const users = new Map((await db.listUsers()).map(u => [u.id, maskEmail(u.email)]));
      return send(response, 200, rows.map(r => ({ ...r, target: r.targetUserId ? users.get(r.targetUserId) || '?' : null })));
    }
    if (path === '/api/admin/health') {
      let database = false; try { database = await db.ping(); } catch { database = false; }
      const lanes = tenants.lanes();
      const machines = await cells.list();
      return send(response, 200, { database, databaseKind: db.kind, emailService: mailer.transport, railway: Boolean(env.RAILWAY_API_TOKEN || env.RAILWAY_PROJECT_TOKEN),
        machines: { total: machines.length, ready: machines.filter(m => ['ready', 'stopped'].includes(m.status)).length, awake: machines.filter(m => cells.isAwake(m.userId)).length, errors: machines.filter(m => m.status === 'error').length, maxAwake: cells.settings.maxAwake },
        agentsBusy: lanes.filter(l => l.busy).length, queue: lanes.reduce((n, l) => n + l.queue.length, 0) });
    }
    const match = path.match(/^\/api\/admin\/users\/([0-9a-f-]{36})\/action$/);
    if (match && method === 'POST') {
      const [status, body] = await userAction(admin, match[1], await readJson(request, 3000));
      return send(response, status, body);
    }
    return send(response, 404, { error: 'Introuvable.' });
  }

  return { bootstrap, handle };
}
