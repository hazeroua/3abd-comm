// Serveur du dashboard 3abd : API, interface et lien avec l'agent OpenClaw.
import http from 'node:http';
import net from 'node:net';
import { readFile } from 'node:fs/promises';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { createStore } from './lib/store.mjs';
import { createGateway } from './lib/gateway.mjs';
import { createOrchestrator } from './lib/orchestrator.mjs';
import { createLlm } from './lib/llm.mjs';
import { createCvService } from './lib/cv.mjs';
import { createBrowserFiles } from './lib/browser-files.mjs';
import { createPhotoService } from './lib/photo.mjs';
import { createLetterService } from './lib/letters.mjs';
import { createCredits, CREDIT_PRICE } from './lib/credits.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const env = process.env;
const port = Number(env.PORT || 4180);
const dataDir = env.DATA_DIR || join(here, '..', '.data');
const password = env.DASHBOARD_PASSWORD || '';
const sessionSecret = env.SESSION_SECRET || randomBytes(32).toString('hex');
const profilePath = env.PROFILE_PATH || join(here, 'config', 'profil-fictif.json');
// Bureau distant (noVNC) du navigateur de l'agent, relayé derrière l'authentification du dashboard.
const vncUrl = env.BROWSER_VNC_URL ? new URL(env.BROWSER_VNC_URL) : null;

const store = createStore(dataDir);
const welcomeCredits = Number(env.CREDIT_WELCOME_GRANT ?? 250);
if (!Number.isSafeInteger(welcomeCredits) || welcomeCredits < 0 || welcomeCredits > 100_000) throw new Error('CREDIT_WELCOME_GRANT doit être un entier de 0 à 100000.');
const credits = createCredits(store, { welcomeCredits });
const gateway = createGateway({ url: env.OPENCLAW_GATEWAY_URL, token: env.OPENCLAW_GATEWAY_TOKEN, profile: env.OPENCLAW_BROWSER_PROFILE || 'openclaw', modelForPricing: env.OPENCLAW_BILLING_MODEL || 'claude-sonnet-5-5', onUsage: info => credits.record(info) });
const profile = JSON.parse(readFileSync(profilePath, 'utf8'));
const llm = createLlm({ apiKey: env.ANTHROPIC_API_KEY, model: env.CV_MODEL || 'claude-sonnet-5-5', baseUrl: env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com', onUsage: info => credits.record(info) });
const cvService = llm.enabled ? createCvService({ llm }) : null;
const browserFiles = createBrowserFiles({ filesUrl: env.BROWSER_FILES_URL, token: env.BROWSER_FILES_TOKEN, cdpUrl: env.BROWSER_CDP_URL });
const photoService = createPhotoService(dataDir);
const letterService = createLetterService({ store, llm });
const orchestrator = createOrchestrator({ store, gateway, profile, cvService, browserFiles, photoService, credits, captureEveryMs: Number(env.CAPTURE_EVERY_MS || 1500), resizeOnControl: !vncUrl });

const pendingCharges = new Map();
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

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const security = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cache-control': 'no-store' };

function sign(value) { return createHmac('sha256', sessionSecret).update(value).digest('hex'); }
function sessionCookie() { const value = `ok.${Date.now()}`; return `${value}.${sign(value)}`; }
function authenticated(request) {
  if (!password) return true; // mode local sans mot de passe
  const cookie = (request.headers.cookie || '').split(';').map(c => c.trim()).find(c => c.startsWith('session3abd='));
  if (!cookie) return false;
  const raw = decodeURIComponent(cookie.slice('session3abd='.length));
  const at = raw.lastIndexOf('.');
  const value = raw.slice(0, at); const mac = raw.slice(at + 1);
  const expected = sign(value);
  if (mac.length !== expected.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return false;
  const issued = Number(value.split('.')[1]);
  return Date.now() - issued < 1000 * 60 * 60 * 24 * 14;
}
function send(response, status, body, headers = {}) {
  const json = typeof body !== 'string' && !Buffer.isBuffer(body);
  response.writeHead(status, { ...security, 'content-type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', ...headers });
  response.end(json ? JSON.stringify(body) : body);
}
async function readJson(request, limit = 100_000) {
  let raw = '';
  for await (const chunk of request) { raw += chunk; if (raw.length > limit) throw new Error('Requête trop grande'); }
  return raw ? JSON.parse(raw) : {};
}
function publicView(item, full = false) {
  const view = {
    id: item.id, url: item.url, status: item.status, offre: item.offre, createdAt: item.createdAt, updatedAt: item.updatedAt,
    action: item.action, result: item.result, submitAttempted: item.submitAttempted,
    cv: item.cv ? { cvId: item.cv.cvId, nom: item.cv.nom, verdict: item.cv.verdict, fige: item.cv.fige, choix: item.cv.choix, depose: item.cv.depose, generation: item.cv.generation, erreurGeneration: item.cv.erreurGeneration, proposition: item.cv.proposition } : null,
    creditBudgetReached: Boolean(item.creditBudgetReached),
    creditReserved: Boolean(item.creditNavigationKey),
  };
  if (full) Object.assign(view, { events: item.events, report: item.report, reportHash: item.reportHash, captures: item.captures, approval: item.approval });
  return view;
}

// Fichiers de noVNC (pages et scripts), servis par le service « browser ».
async function proxyVnc(request, response, upstreamPath) {
  if (request.method !== 'GET') return send(response, 405, 'Méthode non autorisée.');
  try {
    const upstream = await fetch(new URL(upstreamPath, vncUrl), { signal: AbortSignal.timeout(15000) });
    const type = upstream.headers.get('content-type') || 'application/octet-stream';
    response.writeHead(upstream.status, { 'content-type': type, 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'cache-control': upstreamPath.startsWith('/vnc_lite.html') ? 'no-store' : 'private, max-age=300', 'referrer-policy': 'no-referrer' });
    let body = Buffer.from(await upstream.arrayBuffer());
    // Vue en direct : on masque la barre d'état de noVNC pour ne garder que l'écran.
    if (upstreamPath.startsWith('/vnc_lite.html') && upstreamPath.includes('view_only=1')) {
      body = Buffer.from(body.toString('utf8').replace('</head>', '<style>#top_bar{display:none!important}#screen{top:0!important}html,body{background:#1b2b2f}</style></head>'));
    }
    response.end(body);
  } catch (error) {
    send(response, 502, `Bureau distant injoignable (${error.message}).`);
  }
}

function cvView(cv) {
  return { id: cv.id, nom: cv.nom, origine: cv.origine, ajouteLe: cv.ajouteLe, taille: cv.taille, fiche: cv.fiche ? { ...cv.fiche, identite: undefined } : null, ficheValidee: cv.ficheValidee, diagnostic: cv.diagnostic || null, avecPhoto: Boolean(cv.avecPhoto) };
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const path = url.pathname;
  try {
    if (path === '/healthz') return send(response, 200, 'ok');
    if (path === '/login' && request.method === 'POST') {
      const body = await readJson(request);
      const given = Buffer.from(String(body.password || ''));
      const wanted = Buffer.from(password);
      if (!password || (given.length === wanted.length && timingSafeEqual(given, wanted))) {
        return send(response, 200, { ok: true }, { 'set-cookie': `session3abd=${encodeURIComponent(sessionCookie())}; Path=/; HttpOnly; SameSite=Strict; Max-Age=1209600${env.NODE_ENV === 'production' ? '; Secure' : ''}` });
      }
      return send(response, 401, { error: 'Mot de passe incorrect.' });
    }
    if (path.startsWith('/api/') && !authenticated(request)) return send(response, 401, { error: 'Connexion requise.' });

    if (path === '/api/session') return send(response, 200, { ok: true, passwordRequired: Boolean(password), vnc: Boolean(vncUrl), cv: Boolean(cvService), depotAuto: browserFiles.enabled });
    if (path === '/api/credits' && request.method === 'GET') return send(response, 200, credits.snapshot());
    if (path === '/api/letters' && request.method === 'GET') return send(response, 200, letterService.snapshot());
    if (path === '/api/letters' && request.method === 'POST') {
      try {
        const body = await readJson(request, 30_000);
        const revisions = body.parentId ? letterFamily(body.parentId).filter(x => x.parentId).length : 0;
        const units = body.parentId ? (revisions < 2 ? 0 : CREDIT_PRICE.lettreRevisionExtra) : CREDIT_PRICE.lettre;
        return send(response, 201, await charged('lettre', units, body.parentId ? 'Révision supplémentaire de lettre' : 'Lettre et deux révisions', () => letterService.generate(body), body.requestId, () => store.letters().find(letter => letter.requestId === body.requestId)));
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
        const cv = body.texte ? await charged('cv-texte', CREDIT_PRICE.cvTexte, 'CV mis en page et analysé', () => orchestrator.addCvFromText(body.nom, String(body.texte).slice(0, 20000)))
          : await charged('cv-fiche', cvService ? CREDIT_PRICE.cvFiche : 0, 'Fiche IA du CV', () => orchestrator.addCvFromPdf(body.nom, Buffer.from(String(body.data || ''), 'base64')));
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
    if (path.startsWith('/vnc/')) {
      if (!authenticated(request)) return send(response, 401, 'Connexion requise.');
      if (!vncUrl) return send(response, 404, 'Bureau distant non configuré.');
      return proxyVnc(request, response, path.slice('/vnc'.length) + url.search);
    }
    if (path === '/api/health') return send(response, 200, { gateway: await gateway.health(), busy: orchestrator.isBusy(), queue: orchestrator.queueLength() });
    if (path === '/api/stream') {
      response.writeHead(200, { ...security, 'content-type': 'text/event-stream', connection: 'keep-alive' });
      response.write('retry: 3000\n\n');
      const unsubscribe = orchestrator.subscribe((id, kind = 'update') => response.write(`data: ${JSON.stringify({ id, kind })}\n\n`));
      const ping = setInterval(() => response.write(': ping\n\n'), 20000);
      request.on('close', () => { clearInterval(ping); unsubscribe(); });
      return;
    }
    if (path === '/api/applications' && request.method === 'GET') {
      return send(response, 200, [...store.all()].reverse().map(item => publicView(item)));
    }
    if (path === '/api/applications' && request.method === 'POST') {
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
    if (request.method === 'GET' && !path.startsWith('/api/')) {
      const file = path === '/' || !extname(path) ? 'index.html' : path.slice(1);
      if (!/^[\w.-]+$/.test(file)) return send(response, 404, 'Page introuvable');
      try {
        return send(response, 200, await readFile(join(here, 'public', file)), { 'content-type': types[extname(file)] || 'application/octet-stream' });
      } catch { return send(response, 404, 'Page introuvable'); }
    }
    return send(response, 404, { error: 'Introuvable.' });
  } catch (error) {
    console.error('[3abd]', error.message);
    return send(response, 500, { error: 'Erreur interne.' });
  }
});

// Flux WebSocket de noVNC : relayé octet par octet vers websockify, seulement pour une session connectée.
server.on('upgrade', (request, socket, head) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (!vncUrl || path !== '/vnc/websockify' || !authenticated(request)) {
    socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    return;
  }
  const upstream = net.connect(Number(vncUrl.port || 80), vncUrl.hostname, () => {
    const headers = Object.entries(request.headers)
      .filter(([name]) => !['host', 'cookie', 'origin'].includes(name))
      .map(([name, value]) => `${name}: ${value}`);
    upstream.write([`GET /websockify HTTP/1.1`, `host: ${vncUrl.host}`, ...headers].join('\r\n') + '\r\n\r\n');
    if (head?.length) upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  const close = () => { socket.destroy(); upstream.destroy(); };
  upstream.on('error', close); socket.on('error', close);
  upstream.setTimeout(0); socket.setTimeout(0);
});

// '::' couvre IPv4 et IPv6 (le réseau privé Railway est en IPv6) ; repli sur IPv4 si IPv6 est absent.
server.on('listening', () => console.log(`3abd dashboard : ${server.address().address} port ${port}, données ${dataDir}, gateway ${env.OPENCLAW_GATEWAY_URL ? 'configuré' : 'non configuré'}`));
server.once('error', error => {
  if (error.code !== 'EAFNOSUPPORT') throw error;
  server.listen(port, '0.0.0.0');
});
server.listen(port, '::');

// Contrôle de connexion à l'agent au démarrage, visible dans les journaux (sans aucun secret).
setTimeout(async () => {
  const health = await gateway.health();
  console.log(`3abd dashboard : agent OpenClaw ${health.ok ? 'connecté' : `indisponible — ${health.reason}`}`);
  if (health.ok) {
    const shot = await gateway.screenshot();
    console.log(`3abd dashboard : navigateur de l'agent (${env.OPENCLAW_BROWSER_PROFILE || 'openclaw'}) ${shot ? `joignable, capture ${Math.round(shot.data.length * 0.75 / 1024)} Ko` : `injoignable — ${gateway.screenshotError()}`}`);
  }
  console.log(`3abd dashboard : rubrique CV ${cvService ? `active (modèle ${llm.model})` : 'sans modèle (ANTHROPIC_API_KEY absent)'}`);
  if (browserFiles.enabled) {
    try { const r = await fetch(env.BROWSER_FILES_URL, { signal: AbortSignal.timeout(5000) }); console.log(`3abd dashboard : dépôt de fichiers ${r.ok ? 'joignable' : `HTTP ${r.status}`}`); }
    catch (error) { console.log(`3abd dashboard : dépôt de fichiers injoignable — ${error.message}`); }
  } else console.log('3abd dashboard : dépôt automatique du CV désactivé (variables BROWSER_FILES_* manquantes)');
}, 3000);
