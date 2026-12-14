// Serveur du dashboard 3abd : comptes étudiants, cockpit admin, API par étudiant et lien avec l'agent OpenClaw.
import http from 'node:http';
import net from 'node:net';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createGateway } from './lib/gateway.mjs';
import { createLlm } from './lib/llm.mjs';
import { createCvService } from './lib/cv.mjs';
import { createBrowserFiles } from './lib/browser-files.mjs';
import { CREDIT_PRICE } from './lib/credits.mjs';
import { MODELS, STAGES, EFFORTS, quote, modelById } from './lib/models.mjs';
import { createDb } from './lib/db.mjs';
import { createMailer } from './lib/mailer.mjs';
import { createTenants, tenantContext, currentTenant } from './lib/tenants.mjs';
import { createAccounts } from './lib/accounts.mjs';
import { createAdmin } from './lib/admin.mjs';
import { send, readJson, security } from './lib/http.mjs';
import { hashPassword, normalizeEmail, normalizeLogin, createSealer } from './lib/auth.mjs';
import { createRailway } from './lib/railway.mjs';
import { createCells } from './lib/cells.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const env = process.env;
const production = env.NODE_ENV === 'production';
const port = Number(env.PORT || 4180);
const dataDir = env.DATA_DIR || join(here, '..', '.data');
const profilePath = env.PROFILE_PATH || join(here, 'config', 'profil-fictif.json');
const AGENT_LOCKED = 'L’agent de candidature n’est pas encore ouvert pour ton compte. Tu peux déjà préparer ton profil, tes CV et tes lettres : on te prévient dès qu’il est disponible.';

const intEnv = (name, fallback, max) => {
  const value = Number(env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new Error(`${name} doit être un entier de 0 à ${max}.`);
  return value;
};
const welcomeCredits = intEnv('CREDIT_WELCOME_GRANT', 250, 100_000);
const welcomeCap = intEnv('CREDIT_WELCOME_GLOBAL_CAP', 500, 1_000_000);

if (production && !env.DATABASE_URL && env.ALLOW_MEMORY_DB !== '1') throw new Error('DATABASE_URL est requis en production (comptes et sessions).');
const db = await createDb({ url: env.DATABASE_URL, file: env.DATABASE_URL ? null : join(dataDir, 'comptes-local.json') });
const mailer = createMailer({ env, dataDir, db });
// Les coûts de modèle sont imputés à l'espace étudiant en cours (contexte asynchrone).
const record = info => currentTenant()?.credits.record(info);
// Chaque étudiant a sa machine (agent + navigateur) : ces fabriques créent les clients vers une machine.
const makeGateway = options => createGateway({ ...options, modelForPricing: env.OPENCLAW_BILLING_MODEL || 'claude-sonnet-5-5', onUsage: record });
const makeBrowserFiles = options => createBrowserFiles(options);
const llm = createLlm({ apiKey: env.ANTHROPIC_API_KEY, providerKeys: { openai: env.OPENAI_API_KEY, deepseek: env.DEEPSEEK_API_KEY, qwen: env.QWEN_API_KEY }, select: stage => currentTenant()?.modelSettings.forStage(stage), model: env.CV_MODEL || 'claude-sonnet-5-5', baseUrl: env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com', onUsage: record });
const cvService = env.ANTHROPIC_API_KEY ? createCvService({ llm }) : null;
const railway = createRailway({ token: env.RAILWAY_API_TOKEN, projectToken: env.RAILWAY_PROJECT_TOKEN, projectId: env.RAILWAY_PROJECT_ID, environmentId: env.RAILWAY_ENVIRONMENT_ID, endpoint: env.RAILWAY_API_URL });
const vncSockets = new Set();
// Une machine est « au repos » si son agent ne travaille pas, que personne n'a la main et que son bureau est fermé.
function machineIdle(userId) {
  const tenant = tenants.loaded(userId);
  if ([...vncSockets].some(entry => entry.user.id === userId)) return false;
  if (!tenant) return true;
  return !tenant.lane.busy && !tenant.lane.queue.length && !tenant.store.all().some(item => ['running', 'sending', 'control'].includes(item.status));
}
const cells = createCells({ db, railway, sealer: createSealer(env.SECRETS_KEY || env.SESSION_SECRET || 'dev-local-uniquement'), env, makeGateway, makeBrowserFiles, isIdle: machineIdle });
const providerKeys = { anthropic: env.ANTHROPIC_API_KEY, openai: env.OPENAI_API_KEY, deepseek: env.DEEPSEEK_API_KEY, qwen: env.QWEN_API_KEY };
const browserRefs = { anthropic: env.CELL_ANTHROPIC_KEY_REF || env.ANTHROPIC_API_KEY, openai: env.CELL_OPENAI_KEY_REF, deepseek: env.CELL_DEEPSEEK_KEY_REF, qwen: env.CELL_QWEN_KEY_REF };
const modelAvailable = (stage, id) => {
  const model = modelById(id);
  if (!model || (stage === 'cv_read' && !model.pdf)) return false;
  const provider = id.split('/')[0];
  return stage === 'browser' ? Boolean(browserRefs[provider]) : Boolean(providerKeys[provider]);
};
const tenants = createTenants({ dataDir, makeGateway, makeBrowserFiles, cells, llm, cvService, modelAvailable, autoSubmit: env.AUTO_SUBMIT !== '0', captureEveryMs: Number(env.CAPTURE_EVERY_MS || 1500), resizeOnControl: !env.BROWSER_VNC_URL && !railway.enabled });
const accounts = createAccounts({ db, mailer, tenants, cells, env, welcomeCredits, welcomeCap });
const admin = createAdmin({ db, accounts, tenants, cells, mailer, env, welcomeCredits, welcomeCap });
await admin.bootstrap();
await bootstrapDemo();
await bootstrapSeedAccounts();
cells.recover().then(async () => {
  const users = await db.listUsers();
  await cells.provisionPending(users);
  for (const user of users) {
    if (!user.agentEnabled || user.deletedAt || !tenants.has(user.id)) continue;
    const tenant = tenants.open(user.id);
    tenant.rt = await cells.runtime(user);
    if (await tenant.orchestrator.resumeBasicGoogleConsent()) console.log('3abd : reprise automatique d’une connexion Google basique.');
    const submissions = tenant.orchestrator.resumePendingSubmissions();
    if (submissions) console.log(`3abd : ${submissions} dossier(s) prêt(s) repris pour envoi automatique.`);
  }
}).catch(error => console.log(`3abd machines : reprise impossible — ${error.message}`));
setInterval(() => db.purgeExpiredSessions().catch(() => {}), 3_600_000).unref();

// Compte de démonstration : reprend les données du prototype mono-utilisateur, adresse confirmée, agent autorisé.
async function bootstrapDemo() {
  const email = normalizeEmail(env.DEMO_ACCOUNT_EMAIL);
  if (!email || !env.DEMO_ACCOUNT_PASSWORD) {
    if (existsSync(join(dataDir, 'dossiers.json'))) console.log('3abd comptes : données du prototype présentes mais DEMO_ACCOUNT_EMAIL absent : elles restent en place, non migrées.');
    return;
  }
  let user = await db.userByEmail(email);
  if (!user) {
    user = await db.createUser({ email, passwordHash: await hashPassword(String(env.DEMO_ACCOUNT_PASSWORD)), isDemo: true });
    await db.updateUser(user.id, { emailVerifiedAt: new Date().toISOString(), verifiedBy: 'bootstrap', agentEnabled: true });
    await db.audit({ action: 'demo_account_created', targetUserId: user.id, details: { by: 'bootstrap' } });
    console.log('3abd comptes : compte de démonstration créé.');
  }
  tenants.migrateLegacy(user.id, profilePath);
  const legacyWelcome = tenants.open(user.id).store.credit().entries.some(e => e.key === 'welcome:v1');
  if (legacyWelcome) { if (!user.welcomeGranted) await db.updateUser(user.id, { welcomeGranted: true }); }
  else await accounts.grantWelcome(user.id);
}

// Comptes de test créés au démarrage : SEED_ACCOUNTS="etudiant1:motdepasse,etudiant2:motdepasse".
// Adresse confirmée et bonus de bienvenue ; agent fermé (l'admin l'ouvre). Rien n'est modifié s'ils existent déjà.
async function bootstrapSeedAccounts() {
  for (const pair of String(env.SEED_ACCOUNTS || '').split(',').map(x => x.trim()).filter(Boolean)) {
    const index = pair.indexOf(':');
    const email = normalizeLogin(pair.slice(0, index), env.LOGIN_DOMAIN);
    const password = pair.slice(index + 1);
    if (index < 1 || !email || !password) { console.log('3abd comptes : entrée SEED_ACCOUNTS ignorée (format identifiant:motdepasse).'); continue; }
    if (await db.userByEmail(email)) continue;
    const user = await db.createUser({ email, passwordHash: await hashPassword(password) });
    await db.updateUser(user.id, { emailVerifiedAt: new Date().toISOString(), verifiedBy: 'bootstrap' });
    await accounts.grantWelcome(user.id);
    await db.audit({ action: 'seed_account_created', targetUserId: user.id, details: { by: 'bootstrap' } });
    console.log(`3abd comptes : compte de test ${email} créé.`);
  }
}

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const csp = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";

function publicView(item, full = false) {
  const view = {
    id: item.id, url: item.url, status: item.status, autoSubmit: Boolean(item.autoSubmit), offre: item.offre, createdAt: item.createdAt, updatedAt: item.updatedAt,
    action: item.action, result: item.result, submitAttempted: item.submitAttempted,
    cv: item.cv ? { cvId: item.cv.cvId, nom: item.cv.nom, verdict: item.cv.verdict, fige: item.cv.fige, choix: item.cv.choix, depose: item.cv.depose, generation: item.cv.generation, erreurGeneration: item.cv.erreurGeneration, proposition: item.cv.proposition } : null,
    creditBudgetReached: Boolean(item.creditBudgetReached),
    creditReserved: Boolean(item.creditNavigationKey),
    navigationExtraPrice: item.modelChoiceBrowser ? Math.ceil(100 * quote('browser', item.modelChoiceBrowser) / 190) : 100,
  };
  if (full) Object.assign(view, { events: item.events, report: item.report, reportHash: item.reportHash, captures: item.captures, approval: item.approval });
  return view;
}
function cvView(cv) {
  return { id: cv.id, nom: cv.nom, origine: cv.origine, ajouteLe: cv.ajouteLe, taille: cv.taille, fiche: cv.fiche ? { ...cv.fiche, identite: undefined } : null, ficheValidee: cv.ficheValidee, diagnostic: cv.diagnostic || null, avecPhoto: Boolean(cv.avecPhoto) };
}

// Bureau distant : seulement celui de la machine de l'étudiant connecté, et seulement quand elle tourne.
const vncAllowed = (user, tenant) => Boolean(user.agentEnabled && tenant.rt?.vncUrl && (tenant.rt.legacy || cells.isAwake(user.id)));
async function proxyVnc(request, response, upstreamPath, vncUrl) {
  if (request.method !== 'GET') return send(response, 405, 'Méthode non autorisée.');
  try {
    const upstream = await fetch(new URL(upstreamPath, vncUrl), { signal: AbortSignal.timeout(15000) });
    const type = upstream.headers.get('content-type') || 'application/octet-stream';
    response.writeHead(upstream.status, { 'content-type': type, 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'cache-control': upstreamPath.startsWith('/vnc_lite.html') ? 'no-store' : 'private, max-age=300', 'referrer-policy': 'no-referrer' });
    let body = Buffer.from(await upstream.arrayBuffer());
    if (upstreamPath.startsWith('/vnc_lite.html') && upstreamPath.includes('view_only=1')) {
      body = Buffer.from(body.toString('utf8').replace('</head>', '<style>#top_bar{display:none!important}#screen{top:0!important}html,body{background:#1b2b2f}</style></head>'));
    }
    response.end(body);
  } catch (error) {
    send(response, 502, `Bureau distant injoignable (${error.message}).`);
  }
}

// ——— API de l'espace étudiant : chaque variable ci-dessous appartient au compte connecté ———
async function handleTenantApi(request, response, url, path, { user, tenant }) {
  const { store, credits, orchestrator, letterService, photoService, pendingCharges } = tenant;
  const creditView = () => {
    const choice = stage => tenant.modelSettings.forStage(stage);
    const letter = quote('letter', choice('letter'));
    const snapshot = credits.snapshot();
    const spendingByModel = MODELS.map(model => ({ id: model.id, label: model.label, units: store.credit().entries.filter(entry => entry.units < 0 && entry.label.includes(model.id)).reduce((sum, entry) => sum - entry.units, 0) })).filter(row => row.units > 0);
    return { ...snapshot, spendingByModel, prices: { ...CREDIT_PRICE,
      cvFiche: quote('cv_read', choice('cv_read')), cvTexte: Math.max(quote('cv_write', choice('cv_write')), quote('cv_read', choice('cv_read'))),
      cvAdapte: quote('cv_write', choice('cv_write')), lettre: letter,
      lettreRevisionExtra: Math.ceil(CREDIT_PRICE.lettreRevisionExtra * letter / 30),
      navigation: quote('browser', choice('browser')) } };
  };
  async function charged(kind, units, label, work, requestId = null, previous = null) {
    if (requestId && !/^[\w-]{8,100}$/.test(requestId)) throw new Error('Identifiant de requête invalide.');
    const key = `${kind}:${requestId || randomBytes(16).toString('hex')}`;
    if (requestId && pendingCharges.has(key)) return pendingCharges.get(key);
    if (requestId && previous?.()) return previous();
    const task = (async () => {
      if (!units) return credits.run(key, work);
      credits.reserve(key, units, label, kind);
      try { const result = await credits.run(key, work); credits.capture(key); return result; }
      catch (error) { credits.release(key); throw error; }
    })();
    if (requestId) pendingCharges.set(key, task);
    try { return await task; } finally { if (requestId) pendingCharges.delete(key); }
  }
  function letterFamily(id) {
    const letters = store.letters(); let letter = letters.find(x => x.id === id);
    if (!letter) return [];
    while (letter.parentId) { const parent = letters.find(x => x.id === letter.parentId); if (!parent) break; letter = parent; }
    const rootId = letter.id;
    return letters.filter(x => { let candidate = x; while (candidate.parentId) { const parent = letters.find(y => y.id === candidate.parentId); if (!parent) break; candidate = parent; } return candidate.id === rootId; });
  }

  if (path === '/api/session') return send(response, 200, { ok: true, vnc: Boolean(tenant.rt?.vncUrl), cv: Boolean(cvService), depotAuto: Boolean(tenant.rt?.browserFiles.enabled), agentEnabled: user.agentEnabled });
  if (path === '/api/health') {
    // Ne réveille jamais la machine : une machine en veille est signalée comme telle.
    const machine = user.agentEnabled ? await cells.state(user) : { status: 'none' };
    const gatewayState = !user.agentEnabled ? { ok: false, reason: 'agent non ouvert pour ce compte' }
      : !tenant.rt ? { ok: false, reason: machine.status === 'error' ? 'machine pas encore créée (voir l’admin)' : 'machine en préparation' }
      : !tenant.rt.legacy && !cells.isAwake(user.id) ? { ok: false, sleeping: true, reason: 'machine en veille : elle démarre au lancement de l’agent' }
      : await tenant.rt.gateway.health();
    return send(response, 200, { gateway: gatewayState, machine, busy: orchestrator.isBusy(), queue: orchestrator.queueLength() });
  }
  if (path === '/api/machine' && request.method === 'GET') return send(response, 200, { ...await cells.state(user), google: tenant.googleSession() });
  if (path === '/api/machine/wake' && request.method === 'POST') {
    if (!user.agentEnabled) return send(response, 403, { error: AGENT_LOCKED, code: 'AGENT_LOCKED' });
    if (!tenant.rt) return send(response, 409, { error: 'Ta machine est en cours de préparation. Réessaie dans quelques minutes.' });
    if (!tenant.rt.legacy && !cells.isAwake(user.id)) cells.wake(user.id).catch(error => console.log(`3abd machines : réveil impossible — ${error.message}`));
    cells.touch(user.id);
    return send(response, 202, { ...await cells.state(user), google: tenant.googleSession() });
  }
  if (path === '/api/machine/google/open' || path === '/api/machine/google/check') {
    if (request.method !== 'POST') return send(response, 405, { error: 'Méthode non autorisée.' });
    if (!user.agentEnabled) return send(response, 403, { error: AGENT_LOCKED, code: 'AGENT_LOCKED' });
    if (!tenant.rt?.browserFiles?.enabled || (!tenant.rt.legacy && !cells.isAwake(user.id))) return send(response, 409, { error: 'Démarre ta machine avant de te connecter à Google.' });
    if (orchestrator.isBusy() || tenant.lane.controlActive()) return send(response, 409, { error: 'Un dossier utilise le navigateur. Termine ou mets en pause ce travail avant de configurer Google.' });
    try {
      if (path.endsWith('/open')) { await tenant.rt.browserFiles.openGoogle(); return send(response, 200, { ok: true }); }
      const state = tenant.saveGoogleSession(await tenant.rt.browserFiles.checkGoogle());
      return send(response, 200, state);
    } catch (error) { return send(response, 503, { error: `Vérification du navigateur impossible : ${error.message}` }); }
  }
  if (path === '/api/stream') {
    response.writeHead(200, { ...security, 'content-type': 'text/event-stream', connection: 'keep-alive' });
    response.write('retry: 3000\n\n');
    const unsubscribe = orchestrator.subscribe((id, kind = 'update') => response.write(`data: ${JSON.stringify({ id, kind })}\n\n`));
    const ping = setInterval(() => response.write(': ping\n\n'), 20000);
    request.on('close', () => { clearInterval(ping); unsubscribe(); });
    return;
  }
  if (path === '/api/credits' && request.method === 'GET') return send(response, 200, creditView());
  if (path === '/api/models' && request.method === 'GET') {
    const settings = tenant.modelSettings.snapshot();
    return send(response, 200, { models: MODELS, stages: STAGES, efforts: EFFORTS, ...settings,
      prices: Object.fromEntries(STAGES.map(stage => [stage.id, Object.fromEntries(MODELS.filter(model => stage.id !== 'cv_read' || model.pdf).map(model => [model.id, Object.fromEntries(EFFORTS.map(effort => [effort, quote(stage.id, { model: model.id, effort })]))]))])) });
  }
  if (path === '/api/models' && request.method === 'POST') {
    try { const body = await readJson(request, 3000); return send(response, 200, tenant.modelSettings.save(body.stage, { model: body.model, effort: body.effort })); }
    catch (error) { return send(response, 400, { error: error.message }); }
  }
  if (path === '/api/letters' && request.method === 'GET') return send(response, 200, letterService.snapshot());
  if (path === '/api/letters' && request.method === 'POST') {
    try {
      const body = await readJson(request, 30_000);
      const revisions = body.parentId ? letterFamily(body.parentId).filter(x => x.parentId).length : 0;
      const units = body.parentId ? (revisions < 2 ? 0 : Math.ceil(CREDIT_PRICE.lettreRevisionExtra * quote('letter', tenant.modelSettings.forStage('letter')) / 30)) : quote('letter', tenant.modelSettings.forStage('letter'));
      return send(response, 201, await charged('lettre', units, `${body.parentId ? 'Révision supplémentaire de lettre' : 'Lettre et deux révisions'} · ${tenant.modelSettings.forStage('letter').model}`, () => letterService.generate(body), body.requestId, () => store.letters().find(letter => letter.requestId === body.requestId)));
    } catch (error) { return send(response, error.code === 'INSUFFICIENT_CREDITS' ? 402 : 400, { error: error.message, missing: error.missing }); }
  }
  if (path === '/api/letter-examples' && request.method === 'POST') {
    try { return send(response, 201, letterService.addExample(await readJson(request, 20_000))); }
    catch (error) { return send(response, 400, { error: error.message }); }
  }
  const exampleMatch = path.match(/^\/api\/letter-examples\/([\w-]+)$/);
  if (exampleMatch && request.method === 'DELETE') {
    try { letterService.removeExample(exampleMatch[1]); return send(response, 200, { ok: true }); }
    catch (error) { return send(response, 404, { error: error.message }); }
  }
  if (path === '/api/letter-prompt' && request.method === 'POST') {
    try { return send(response, 201, letterService.editPrompt(await readJson(request, 40_000))); }
    catch (error) { return send(response, 409, { error: error.message }); }
  }
  if (path === '/api/letter-prompt/restore' && request.method === 'POST') {
    try { const body = await readJson(request); return send(response, 201, letterService.restorePrompt(body.version, body.baseVersion)); }
    catch (error) { return send(response, 409, { error: error.message }); }
  }
  const promptMatch = path.match(/^\/api\/letter-prompt\/(\d+)$/);
  if (promptMatch && request.method === 'GET') {
    const version = letterService.getPrompt(promptMatch[1]);
    return version ? send(response, 200, version) : send(response, 404, { error: 'Version introuvable.' });
  }
  const letterMatch = path.match(/^\/api\/letters\/([\w-]+)(?:\/(feedback))?$/);
  if (letterMatch) {
    if (letterMatch[2] === 'feedback' && request.method === 'POST') {
      try {
        const body = await readJson(request, 5000);
        const globalCount = letterFamily(letterMatch[1]).flatMap(x => x.feedback || []).filter(f => f.global).length;
        const units = body.global && globalCount >= 2 ? CREDIT_PRICE.retourGlobalExtra : 0;
        const previous = () => {
          const letter = letterService.getLetter(letterMatch[1]);
          const feedback = letter?.feedback.find(f => f.requestId === body.requestId);
          return feedback ? { letter, prompt: feedback.promptVersion ? letterService.getPrompt(feedback.promptVersion) : null } : null;
        };
        return send(response, 201, await charged('retour-global', units, 'Analyse supplémentaire du retour', () => letterService.addFeedback(letterMatch[1], body), body.requestId, previous));
      } catch (error) { return send(response, error.code === 'INSUFFICIENT_CREDITS' ? 402 : 400, { error: error.message, missing: error.missing }); }
    }
    if (!letterMatch[2] && request.method === 'GET') {
      const letter = letterService.getLetter(letterMatch[1]);
      return letter ? send(response, 200, letter) : send(response, 404, { error: 'Lettre introuvable.' });
    }
  }
  if (path === '/api/photo' && request.method === 'GET') return send(response, 200, photoService.state());
  if (path === '/api/photo' && request.method === 'POST') {
    const body = await readJson(request, 8_000_000);
    try {
      const state = body.action === 'delete' ? photoService.remove()
        : body.action === 'remove_background' ? await photoService.removeBackground()
        : await photoService.upload(Buffer.from(String(body.data || ''), 'base64'));
      return send(response, 200, state);
    } catch (error) { return send(response, 400, { error: error.message }); }
  }
  if (path === '/api/photo/original' || path === '/api/photo/processed') {
    const image = photoService.read(path.endsWith('processed') ? 'processed' : 'original');
    return image ? send(response, 200, image, { 'content-type': 'image/png' }) : send(response, 404, { error: 'Photo introuvable.' });
  }
  if (path === '/api/cvs' && request.method === 'GET') return send(response, 200, store.cvs().map(cvView));
  if (path === '/api/cvs' && request.method === 'POST') {
    const body = await readJson(request, 8_000_000);
    try {
      const cv = body.texte ? await charged('cv-texte', Math.max(quote('cv_write', tenant.modelSettings.forStage('cv_write')), quote('cv_read', tenant.modelSettings.forStage('cv_read'))), `CV mis en page et analysé · ${tenant.modelSettings.forStage('cv_write').model}`, () => orchestrator.addCvFromText(body.nom, String(body.texte).slice(0, 20000)))
        : await charged('cv-fiche', cvService ? quote('cv_read', tenant.modelSettings.forStage('cv_read')) : 0, `Fiche IA du CV · ${tenant.modelSettings.forStage('cv_read').model}`, () => orchestrator.addCvFromPdf(body.nom, Buffer.from(String(body.data || ''), 'base64')));
      orchestrator.notifyAll();
      return send(response, 201, cvView(cv));
    } catch (error) { return send(response, error.code === 'INSUFFICIENT_CREDITS' ? 402 : 400, { error: error.message, missing: error.missing }); }
  }
  const cvMatch = path.match(/^\/api\/cvs\/([\w-]+)(?:\/(pdf|delete))?$/);
  if (cvMatch) {
    const cv = store.cv(cvMatch[1]);
    if (!cv) return send(response, 404, { error: 'CV introuvable.' });
    if (cvMatch[2] === 'pdf') return send(response, 200, await readFile(store.cvPath(cv.id)), { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="cv.pdf"`, 'x-frame-options': 'SAMEORIGIN' });
    if (request.method !== 'POST') return send(response, 200, cvView(cv));
    if (cvMatch[2] === 'delete') { store.removeCv(cv.id); orchestrator.notifyAll(); return send(response, 200, { ok: true }); }
    const body = await readJson(request);
    if (body.nom) cv.nom = String(body.nom).slice(0, 80);
    if (body.fiche && typeof body.fiche === 'object') {
      const f = body.fiche; const lines = v => (Array.isArray(v) ? v : String(v || '').split(/[\n,]/)).map(x => String(x).trim()).filter(Boolean).slice(0, 60);
      const facts = v => (Array.isArray(v) ? v : String(v || '').split('\n')).map(x => String(x).trim()).filter(Boolean).slice(0, 100);
      cv.fiche = { ...(cv.fiche || {}), titre: String(f.titre ?? cv.fiche?.titre ?? ''), resume: String(f.resume ?? cv.fiche?.resume ?? ''), postes_vises: lines(f.postes_vises ?? cv.fiche?.postes_vises), competences: lines(f.competences ?? cv.fiche?.competences), faits: facts(f.faits ?? cv.fiche?.faits), langue: ['fr', 'en', 'autre'].includes(f.langue) ? f.langue : (cv.fiche?.langue || 'fr') };
      cv.ficheValidee = true;
    }
    store.save(); orchestrator.notifyAll();
    return send(response, 200, cvView(cv));
  }
  if (path === '/api/applications' && request.method === 'GET') {
    return send(response, 200, [...store.all()].reverse().map(item => publicView(item)));
  }
  if (path === '/api/applications' && request.method === 'POST') {
    if (!user.agentEnabled) return send(response, 403, { error: AGENT_LOCKED, code: 'AGENT_LOCKED' });
    if (!tenant.rt) return send(response, 409, { error: 'Ta machine est en cours de préparation. Réessaie dans quelques minutes.', code: 'MACHINE_NOT_READY' });
    const { url: offerUrl } = await readJson(request);
    try { const parsed = new URL(String(offerUrl || '')); if (!/^https?:$/.test(parsed.protocol)) throw new Error(); }
    catch { return send(response, 400, { error: 'Entre un lien http ou https valide.' }); }
    try { const { item, existed } = orchestrator.create(String(offerUrl)); return send(response, existed ? 200 : 201, { ...publicView(item, true), existed }); }
    catch (error) { return send(response, error.code === 'INSUFFICIENT_CREDITS' ? 402 : 400, { error: error.message, missing: error.missing }); }
  }
  const match = path.match(/^\/api\/applications\/([\w-]+)(?:\/(answer|approve|relaunch|capture|stop|cancel|resume|control|cv|cv\.pdf))?$/);
  if (match) {
    const [, id, verb] = match;
    const item = store.get(id);
    if (!item) return send(response, 404, { error: 'Dossier introuvable.' });
    if (!verb && request.method === 'GET') return send(response, 200, publicView(item, true));
    if (verb === 'cv.pdf') {
      if (!item.cv?.fige || !existsSync(store.frozenCvPath(id))) return send(response, 404, { error: 'Aucun CV figé pour ce dossier.' });
      return send(response, 200, await readFile(store.frozenCvPath(id)), { 'content-type': 'application/pdf', 'x-frame-options': 'SAMEORIGIN' });
    }
    if (verb === 'capture') {
      const working = ['running', 'sending', 'control'].includes(item.status);
      const shot = working ? orchestrator.capture(id) : await orchestrator.captureNow(id);
      if (!shot) return send(response, 404, { error: 'Aucune capture pour le moment.', raison: orchestrator.captureError() });
      return send(response, 200, Buffer.from(shot.data, 'base64'), { 'content-type': shot.mimeType });
    }
    if (request.method !== 'POST') return send(response, 405, { error: 'Méthode non autorisée.' });
    if (!user.agentEnabled && !['stop', 'cancel'].includes(verb)) return send(response, 403, { error: AGENT_LOCKED, code: 'AGENT_LOCKED' });
    const body = await readJson(request);
    const outcome = verb === 'answer' ? orchestrator.answer(id, body.text)
      : verb === 'approve' ? orchestrator.approve(id, body.reportHash)
      : verb === 'stop' ? orchestrator.stop(id)
      : verb === 'cancel' ? orchestrator.cancel(id)
      : verb === 'resume' ? orchestrator.resume(id)
      : verb === 'cv' ? await orchestrator.cvDecision(id, body)
      : verb === 'control' ? await (body.op === 'take' ? orchestrator.takeControl(id) : body.op === 'release' ? orchestrator.releaseControl(id, body.note) : orchestrator.controlAction(id, body))
      : orchestrator.relaunch(id);
    if (outcome.error) return send(response, 409, { error: outcome.error });
    return send(response, 200, publicView(outcome.item, true));
  }
  const captureMatch = path.match(/^\/api\/captures\/([\w.-]+\.png)$/);
  if (captureMatch) {
    const file = store.capturePath(captureMatch[1]);
    if (!existsSync(file)) return send(response, 404, { error: 'Capture introuvable.' });
    return send(response, 200, await readFile(file), { 'content-type': 'image/png' });
  }
  return send(response, 404, { error: 'Introuvable.' });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const path = url.pathname;
  try {
    if (path === '/healthz') return send(response, 200, 'ok');
    if (path.startsWith('/api/admin/')) return await admin.handle(request, response, path);
    if (path.startsWith('/vnc/')) {
      const current = await accounts.currentUser(request);
      if (!current || !current.user.emailVerifiedAt) return send(response, 401, 'Connexion requise.');
      const tenant = tenants.open(current.user.id);
      tenant.rt = await cells.runtime(current.user);
      if (!vncAllowed(current.user, tenant)) return send(response, 403, 'Ta machine est en veille ou pas encore prête. Ouvre « Ma machine » pour la démarrer.');
      cells.touch(current.user.id);
      return proxyVnc(request, response, path.slice('/vnc'.length) + url.search, tenant.rt.vncUrl);
    }
    if (path.startsWith('/api/')) {
      const context = await accounts.handle(request, response, path);
      if (!context) return;
      context.tenant.rt = await cells.runtime(context.user);
      context.tenant.orchestrator.resumeBasicGoogleConsent().catch(() => {});
      context.tenant.orchestrator.resumePendingSubmissions();
      return await tenantContext.run(context.tenant, () => handleTenantApi(request, response, url, path, context));
    }
    if (request.method === 'GET') {
      const page = path === '/admin' || path === '/admin/' ? 'admin.html' : null;
      const file = page || (path === '/' || !extname(path) ? 'index.html' : path.slice(1));
      if (!/^[\w.-]+$/.test(file)) return send(response, 404, 'Page introuvable');
      try {
        const html = extname(file) === '.html';
        return send(response, 200, await readFile(join(here, 'public', file)), { 'content-type': types[extname(file)] || 'application/octet-stream', ...(html ? { 'content-security-policy': csp } : {}), ...(production ? { 'strict-transport-security': 'max-age=31536000' } : {}) });
      } catch { return send(response, 404, 'Page introuvable'); }
    }
    return send(response, 404, { error: 'Introuvable.' });
  } catch (error) {
    console.error('[3abd]', error.message);
    if (!response.headersSent) return send(response, error.status || 500, { error: error.status ? error.message : 'Erreur interne.' });
    response.end();
  }
});

// Flux WebSocket de noVNC : relayé vers le bureau de la machine de l'étudiant connecté, et à aucune autre.
setInterval(() => {
  for (const entry of vncSockets) if (!vncAllowed(entry.user, entry.tenant)) entry.close();
}, 1000).unref();
server.on('upgrade', async (request, socket, head) => {
  const refuse = code => socket.end(`HTTP/1.1 ${code}\r\nConnection: close\r\n\r\n`);
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (path !== '/vnc/websockify') return refuse('404 Not Found');
    const origin = request.headers.origin;
    if (origin && new URL(origin).host !== request.headers.host) return refuse('403 Forbidden');
    const current = await accounts.currentUser(request);
    if (!current || !current.user.emailVerifiedAt) return refuse('401 Unauthorized');
    const tenant = tenants.open(current.user.id);
    tenant.rt = await cells.runtime(current.user);
    if (!vncAllowed(current.user, tenant)) return refuse('403 Forbidden');
    const vncUrl = tenant.rt.vncUrl;
    cells.touch(current.user.id);
    const upstream = net.connect(Number(vncUrl.port || 80), vncUrl.hostname, () => {
      const headers = Object.entries(request.headers)
        .filter(([name]) => !['host', 'cookie', 'origin'].includes(name))
        .map(([name, value]) => `${name}: ${value}`);
      upstream.write([`GET /websockify HTTP/1.1`, `host: ${vncUrl.host}`, ...headers].join('\r\n') + '\r\n\r\n');
      if (head?.length) upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    const entry = { user: current.user, tenant, close: () => { socket.destroy(); upstream.destroy(); vncSockets.delete(entry); cells.touch(current.user.id); } };
    vncSockets.add(entry);
    upstream.on('error', entry.close); socket.on('error', entry.close); socket.on('close', entry.close);
    upstream.setTimeout(0); socket.setTimeout(0);
  } catch { refuse('500 Internal Server Error'); }
});

server.on('listening', () => console.log(`3abd dashboard : ${server.address().address} port ${port}, données ${dataDir}, e-mails ${mailer.transport}, machines par étudiant ${railway.enabled ? 'activées' : 'désactivées (RAILWAY_API_TOKEN absent)'}`));
server.once('error', error => {
  if (error.code !== 'EAFNOSUPPORT') throw error;
  server.listen(port, '0.0.0.0');
});
server.listen(port, '::');

// Contrôles au démarrage, visibles dans les journaux (sans aucun secret).
setTimeout(async () => {
  console.log(`3abd dashboard : rubrique CV ${cvService ? `active (modèle ${llm.model})` : 'sans modèle (ANTHROPIC_API_KEY absent)'}`);
  const list = await cells.list().catch(() => []);
  console.log(`3abd machines : ${list.length} machine(s) étudiante(s) enregistrée(s)`);
}, 3000).unref();
