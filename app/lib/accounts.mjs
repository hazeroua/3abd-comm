// Comptes étudiants : inscription, vérification de l'adresse, connexion, sessions, mot de passe oublié,
// export et suppression. Les réponses restent neutres pour ne pas révéler quelles adresses ont un compte.
import { send, readJson, clientIp, crossSite } from './http.mjs';
import {
  hashPassword, verifyPassword, verifyAgainstDummy, normalizeEmail, normalizeLogin, checkPassword, randomToken, tokenHash,
  createRateLimiter as makeLimiter, parseCookies, safeEqual,
} from './auth.mjs';
import { cleanProfile, profileComplete } from './tenants.mjs';

const MIN = 60_000; const HOUR = 60 * MIN; const DAY = 24 * HOUR;
const plus = ms => new Date(Date.now() + ms).toISOString();

export function createAccounts({ db, mailer, tenants, cells = null, env, welcomeCredits = 250, welcomeCap = 500, log = console.log }) {
  // Vérification des fuites connues : désactivable uniquement hors production (tests sans réseau).
  const breachFetch = env.PASSWORD_BREACH_CHECK === 'off' && env.NODE_ENV !== 'production' ? async () => ({ ok: false }) : fetch;
  const checkPw = (password, options = {}) => checkPassword(password, { fetchImpl: breachFetch, ...options });
  const production = env.NODE_ENV === 'production';
  const secure = production || env.COOKIE_SECURE === '1';
  const cookieName = { user: secure ? '__Host-3abd' : '3abd', admin: secure ? '__Host-3abd-admin' : '3abd-admin' };
  const lifetime = { user: { idle: 7 * DAY, absolute: 30 * DAY, sameSite: 'Lax' }, admin: { idle: 30 * MIN, absolute: 8 * HOUR, sameSite: 'Strict' } };
  const publicBase = env.PUBLIC_URL || (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : null);
  if (production && !publicBase) throw new Error('PUBLIC_URL (ou RAILWAY_PUBLIC_DOMAIN) est requis pour les liens envoyés par e-mail.');
  const linkBase = request => publicBase || `http://${request.headers.host}`;

  // Tests : plusieurs dizaines de comptes depuis la même adresse ; jamais assoupli en production.
  const scale = !production && Number(env.RATE_LIMIT_SCALE) > 1 ? Number(env.RATE_LIMIT_SCALE) : 1;
  const createRateLimiter = ({ limit, windowMs }) => makeLimiter({ limit: limit * scale, windowMs });
  const limits = {
    loginIp: createRateLimiter({ limit: 20, windowMs: 15 * MIN }),
    loginEmail: createRateLimiter({ limit: 8, windowMs: 15 * MIN }),
    signupIp: createRateLimiter({ limit: 10, windowMs: HOUR }),
    forgotIp: createRateLimiter({ limit: 10, windowMs: HOUR }),
    tokenIp: createRateLimiter({ limit: 30, windowMs: 15 * MIN }),
    resend: createRateLimiter({ limit: 3, windowMs: HOUR }),
  };
  const tooMany = (response, check) => send(response, 429, { error: `Trop de tentatives. Réessaie dans ${Math.max(1, Math.ceil(check.retryAfterMs / MIN))} minute(s).` }, { 'retry-after': String(Math.ceil(check.retryAfterMs / 1000)) });

  // ——— Sessions opaques côté serveur ———
  function cookie(kind, value, maxAgeMs) {
    const { sameSite } = lifetime[kind];
    return `${cookieName[kind]}=${value}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure ? '; Secure' : ''}`;
  }
  const clearCookie = kind => cookie(kind, '', 0);
  async function openSession(kind, subjectId, request, { mfaOk = false } = {}) {
    const token = randomToken();
    const csrf = randomToken(18);
    await db.createSession({ tokenHash: tokenHash(token), kind, subjectId, csrf, mfaOk, idleExpiresAt: plus(lifetime[kind].idle), absoluteExpiresAt: plus(lifetime[kind].absolute), userAgent: String(request.headers['user-agent'] || '').slice(0, 200) });
    return { token, csrf, setCookie: cookie(kind, token, lifetime[kind].absolute) };
  }
  async function readSession(request, kind) {
    const token = parseCookies(request.headers.cookie)[cookieName[kind]];
    if (!token) return null;
    const hash = tokenHash(token);
    const session = await db.getSession(hash);
    const nowIso = new Date().toISOString();
    if (!session || session.kind !== kind) return null;
    if (session.idleExpiresAt < nowIso || session.absoluteExpiresAt < nowIso) { await db.deleteSession(hash); return null; }
    if (Date.now() - Date.parse(session.lastSeenAt) > MIN) {
      const idle = new Date(Math.min(Date.now() + lifetime[kind].idle, Date.parse(session.absoluteExpiresAt))).toISOString();
      await db.touchSession(hash, nowIso, idle);
    }
    return { ...session, hash };
  }
  // Toute action qui modifie quelque chose exige le jeton CSRF de la session et une origine identique.
  const csrfOk = (request, session) => !crossSite(request) && safeEqual(String(request.headers['x-csrf-token'] || ''), session.csrf);

  async function currentUser(request) {
    const session = await readSession(request, 'user');
    if (!session) return null;
    const user = await db.userById(session.subjectId);
    if (!user || user.status !== 'active' || user.deletedAt) { await db.deleteSession(session.hash); return null; }
    if (!user.lastSeenAt || Date.now() - Date.parse(user.lastSeenAt) > HOUR) {
      await db.updateUser(user.id, { lastSeenAt: new Date().toISOString() });
      await db.event(user.id, 'active');
    }
    return { session, user };
  }

  // ——— Vérification de l'adresse et bonus de bienvenue ———
  async function sendVerification(request, user) {
    const token = randomToken();
    await db.expireUserTokens(user.id, 'verify');
    await db.createToken({ tokenHash: tokenHash(token), userId: user.id, purpose: 'verify', expiresAt: plus(DAY) });
    return mailer.sendVerification(user.email, `${linkBase(request)}/verifier#jeton=${token}`, user.id);
  }
  async function grantWelcome(userId) {
    if (!welcomeCredits) return false;
    if (!(await db.claimWelcome(userId, welcomeCap))) {
      const user = await db.userById(userId);
      if (user && !user.welcomeGranted) await db.event(userId, 'welcome_cap_reached');
      return false;
    }
    tenants.open(userId).credits.grant('welcome:v1', welcomeCredits, 'Crédits de bienvenue');
    await db.event(userId, 'welcome_granted', { units: welcomeCredits });
    return true;
  }
  async function markVerified(userId, by) {
    const user = await db.userById(userId);
    if (!user) return null;
    if (!user.emailVerifiedAt) {
      await db.updateUser(userId, { emailVerifiedAt: new Date().toISOString(), verifiedBy: by });
      await db.event(userId, 'verified', { by });
    }
    await grantWelcome(userId);
    return db.userById(userId);
  }

  function me(user, session) {
    const tenant = user.emailVerifiedAt ? tenants.open(user.id) : null;
    const profile = tenant?.profile();
    return {
      ok: true, csrf: session.csrf,
      user: { email: user.email, verified: Boolean(user.emailVerifiedAt), agentEnabled: user.agentEnabled, createdAt: user.createdAt, demo: user.isDemo },
      setup: tenant ? { profile: profileComplete(profile), cv: tenant.store.cvs().length > 0, letter: tenant.store.letterExamples().length > 0 || tenant.store.letters().length > 0, google: tenant.mailbox.status().connected || tenant.googleSession().ready } : null,
      emailService: mailer.configured,
    };
  }

  // ——— Routes publiques et de compte ———
  async function handle(request, response, path) {
    const ip = clientIp(request);
    const method = request.method;
    if (method === 'POST' && crossSite(request)) return send(response, 403, { error: 'Requête refusée (origine différente).' });

    if (path === '/api/auth/signup' && method === 'POST') {
      const check = limits.signupIp.check(ip); if (!check.allowed) return tooMany(response, check);
      limits.signupIp.hit(ip);
      const body = await readJson(request, 5000);
      const email = normalizeEmail(body.email);
      if (!email) return send(response, 400, { error: 'Entre une adresse e-mail valide.' });
      if (!body.consent) return send(response, 400, { error: 'Accepte les conditions d’utilisation et la politique de confidentialité pour continuer.' });
      const problem = await checkPw(body.password, { email });
      if (problem) return send(response, 400, { error: problem });
      const passwordHash = await hashPassword(String(body.password));
      const user = await db.createUser({ email, passwordHash });
      const neutral = { ok: true, message: mailer.configured
        ? 'Si cette adresse peut être utilisée, un e-mail de confirmation vient d’y être envoyé. Ouvre le lien pour activer ton compte.'
        : 'Compte créé si l’adresse était libre. L’e-mail de confirmation n’est pas encore activé : l’équipe 3abd validera ton adresse. Tu peux déjà te connecter.' };
      if (!user) { await db.event(null, 'signup_duplicate'); return send(response, 200, neutral); }
      await db.event(user.id, 'signup');
      if (mailer.configured) await sendVerification(request, user);
      return send(response, 200, neutral);
    }

    if (path === '/api/auth/login' && method === 'POST') {
      const body = await readJson(request, 5000);
      const email = normalizeLogin(body.email, env.LOGIN_DOMAIN) || '';
      for (const [limiter, key] of [[limits.loginIp, ip], [limits.loginEmail, email]]) { const check = limiter.check(key); if (!check.allowed) return tooMany(response, check); }
      const user = email ? await db.userByEmail(email) : null;
      const ok = user && !user.deletedAt ? await verifyPassword(user.passwordHash, String(body.password || '')) : await verifyAgainstDummy(String(body.password || ''));
      if (!ok) {
        limits.loginIp.hit(ip); limits.loginEmail.hit(email);
        if (user) await db.event(user.id, 'login_failed');
        return send(response, 401, { error: 'Adresse e-mail ou mot de passe incorrect.' });
      }
      if (user.status !== 'active') return send(response, 403, { error: 'Ce compte est suspendu. Écris à l’équipe 3abd pour en savoir plus.' });
      limits.loginEmail.reset(email);
      const session = await openSession('user', user.id, request);
      await db.event(user.id, 'login');
      return send(response, 200, me(user, { csrf: session.csrf }), { 'set-cookie': session.setCookie });
    }

    if (path === '/api/auth/verify' && method === 'POST') {
      const check = limits.tokenIp.check(ip); if (!check.allowed) return tooMany(response, check);
      limits.tokenIp.hit(ip);
      const { token } = await readJson(request, 2000);
      const userId = token ? await db.useToken(tokenHash(String(token)), 'verify') : null;
      if (!userId) return send(response, 400, { error: 'Ce lien n’est plus valable (déjà utilisé ou expiré). Connecte-toi pour en recevoir un nouveau.' });
      await markVerified(userId, 'email');
      return send(response, 200, { ok: true, message: 'Adresse confirmée. Tes crédits de bienvenue sont prêts.' });
    }

    if (path === '/api/auth/forgot' && method === 'POST') {
      const check = limits.forgotIp.check(ip); if (!check.allowed) return tooMany(response, check);
      limits.forgotIp.hit(ip);
      const email = normalizeEmail((await readJson(request, 2000)).email);
      const neutral = { ok: true, message: mailer.configured ? 'Si un compte existe pour cette adresse, un lien de réinitialisation vient d’y être envoyé (valable 1 heure).' : 'L’envoi d’e-mails n’est pas encore activé. Écris à l’équipe 3abd pour réinitialiser ton mot de passe.' };
      const user = email ? await db.userByEmail(email) : null;
      if (user && !user.deletedAt && user.status === 'active' && mailer.configured && await db.countRecentTokens(user.id, 'reset', new Date(Date.now() - HOUR).toISOString()) < 3) {
        const token = randomToken();
        await db.expireUserTokens(user.id, 'reset');
        await db.createToken({ tokenHash: tokenHash(token), userId: user.id, purpose: 'reset', expiresAt: plus(HOUR) });
        await mailer.sendReset(user.email, `${linkBase(request)}/reinitialiser#jeton=${token}`, user.id);
        await db.event(user.id, 'reset_requested');
      }
      return send(response, 200, neutral);
    }

    if (path === '/api/auth/reset' && method === 'POST') {
      const check = limits.tokenIp.check(ip); if (!check.allowed) return tooMany(response, check);
      limits.tokenIp.hit(ip);
      const body = await readJson(request, 5000);
      const hash = tokenHash(String(body.token || ''));
      const problem = await checkPw(body.password);
      if (problem) return send(response, 400, { error: problem });
      const userId = body.token ? await db.useToken(hash, 'reset') : null;
      if (!userId) return send(response, 400, { error: 'Ce lien n’est plus valable (déjà utilisé ou expiré). Demande un nouveau lien.' });
      const user = await db.userById(userId);
      const emailProblem = await checkPassword(body.password, { email: user.email, fetchImpl: async () => ({ ok: false }) });
      if (emailProblem) return send(response, 400, { error: `${emailProblem} Redemande un lien pour réessayer.` });
      await db.updateUser(userId, { passwordHash: await hashPassword(String(body.password)) });
      await db.deleteSubjectSessions(userId, 'user');
      await markVerified(userId, 'reset'); // le lien reçu prouve aussi la possession de l'adresse
      await db.event(userId, 'password_reset');
      return send(response, 200, { ok: true, message: 'Mot de passe changé. Toutes tes sessions ont été fermées : reconnecte-toi.' });
    }

    // ——— Routes qui exigent une session ———
    const current = await currentUser(request);
    if (path === '/api/auth/me') return current ? send(response, 200, me(current.user, current.session)) : send(response, 401, { error: 'Connexion requise.' });
    if (!current) return send(response, 401, { error: 'Connexion requise.' });
    const { user, session } = current;
    if (method !== 'GET' && !csrfOk(request, session)) return send(response, 403, { error: 'Session expirée ou requête non autorisée. Recharge la page.' });

    if (path === '/api/auth/logout' && method === 'POST') { await db.deleteSession(session.hash); return send(response, 200, { ok: true }, { 'set-cookie': clearCookie('user') }); }
    if (path === '/api/auth/logout-all' && method === 'POST') { await db.deleteSubjectSessions(user.id, 'user'); return send(response, 200, { ok: true }, { 'set-cookie': clearCookie('user') }); }
    if (path === '/api/auth/resend' && method === 'POST') {
      if (user.emailVerifiedAt) return send(response, 200, { ok: true, message: 'Ton adresse est déjà confirmée.' });
      if (!mailer.configured) return send(response, 503, { error: 'L’envoi d’e-mails n’est pas encore activé. L’équipe 3abd validera ton adresse.' });
      const check = limits.resend.check(user.id); if (!check.allowed) return tooMany(response, check);
      limits.resend.hit(user.id);
      const sent = await sendVerification(request, user);
      return sent.ok ? send(response, 200, { ok: true, message: 'Nouvel e-mail envoyé. Pense à regarder dans les indésirables.' }) : send(response, 502, { error: 'L’e-mail n’a pas pu partir. Réessaie plus tard.' });
    }
    if (path === '/api/auth/password' && method === 'POST') {
      const body = await readJson(request, 5000);
      if (!(await verifyPassword(user.passwordHash, String(body.current || '')))) return send(response, 401, { error: 'Mot de passe actuel incorrect.' });
      const problem = await checkPw(body.password, { email: user.email });
      if (problem) return send(response, 400, { error: problem });
      await db.updateUser(user.id, { passwordHash: await hashPassword(String(body.password)) });
      await db.deleteSubjectSessions(user.id, 'user');
      const fresh = await openSession('user', user.id, request);
      return send(response, 200, { ok: true, csrf: fresh.csrf, message: 'Mot de passe changé. Tes autres sessions ont été fermées.' }, { 'set-cookie': fresh.setCookie });
    }
    if (!user.emailVerifiedAt) return send(response, 403, { error: 'Confirme d’abord ton adresse e-mail.', code: 'EMAIL_NOT_VERIFIED' });

    const tenant = tenants.open(user.id);
    if (path === '/api/account/profile' && method === 'GET') return send(response, 200, { profile: tenant.profile(), complete: profileComplete(tenant.profile()) });
    if (path === '/api/account/profile' && method === 'POST') {
      const profile = tenant.saveProfile((await readJson(request, 30_000)).profile || {});
      if (profileComplete(profile)) await db.event(user.id, 'profile_complete');
      return send(response, 200, { profile, complete: profileComplete(profile) });
    }
    if (path === '/api/account/export' && method === 'GET') {
      const data = {
        exportLe: new Date().toISOString(),
        compte: { email: user.email, creeLe: user.createdAt, adresseConfirmeeLe: user.emailVerifiedAt, agentAutorise: user.agentEnabled },
        profil: tenant.profile(),
        dossiers: tenant.store.all().map(({ captures, ...item }) => item),
        cvs: tenant.store.cvs().map(({ fiche, nom, ajouteLe, origine }) => ({ nom, ajouteLe, origine, fiche })),
        lettres: tenant.store.letters(), exemplesDeLettres: tenant.store.letterExamples(),
        credits: tenant.credits.snapshot(),
      };
      await db.event(user.id, 'export');
      return send(response, 200, JSON.stringify(data, null, 2), { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="mes-donnees-3abd.json"' });
    }
    if (path === '/api/account/delete' && method === 'POST') {
      const body = await readJson(request, 5000);
      if (body.confirm !== 'SUPPRIMER') return send(response, 400, { error: 'Écris SUPPRIMER pour confirmer.' });
      if (!(await verifyPassword(user.passwordHash, String(body.password || '')))) return send(response, 401, { error: 'Mot de passe incorrect.' });
      if (user.isDemo) return send(response, 409, { error: 'Le compte de démonstration ne peut pas être supprimé ici.' });
      tenants.remove(user.id);
      await cells?.destroy(user.id); // la machine et ses disques (session Google comprise) sont effacés
      await db.deleteSubjectSessions(user.id, 'user');
      // On garde une ligne anonyme pour les statistiques ; l'adresse et le mot de passe disparaissent.
      await db.updateUser(user.id, { email: `supprime-${user.id}@3abd.invalid`, passwordHash: '!', status: 'deleted', deletedAt: new Date().toISOString(), agentEnabled: false });
      await db.event(user.id, 'account_deleted');
      return send(response, 200, { ok: true }, { 'set-cookie': clearCookie('user') });
    }
    return { user, session, tenant }; // route de l'espace étudiant : le serveur continue avec ce contexte
  }

  return { handle, currentUser, readSession, openSession, clearCookie, csrfOk, markVerified, grantWelcome, sendVerification, cookieName };
}
