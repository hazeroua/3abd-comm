// Machines des étudiants (« cellules ») : chaque compte ouvert par l'admin reçoit son propre navigateur
// (Chrome, bureau distant, dépôt de fichiers, disque) et son propre agent OpenClaw (disque séparé).
// Personne d'autre ne peut les joindre : le navigateur n'accepte que son agent et le dashboard, et le
// dashboard ne relie un étudiant qu'à sa propre machine. Les machines inutilisées sont arrêtées.
import { randomBytes } from 'node:crypto';

const NO_TOKEN = 'Création de machine en attente : ajoute la variable RAILWAY_API_TOKEN sur le service 3abd-dashboard. La machine sera créée automatiquement au redémarrage.';
const RUNNING = new Set(['SUCCESS', 'SLEEPING']);
const PENDING = new Set(['BUILDING', 'DEPLOYING', 'INITIALIZING', 'QUEUED', 'WAITING', 'NEEDS_APPROVAL']);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const secret = () => randomBytes(32).toString('base64url');

// Commande de démarrage d'OpenClaw dans une cellule : outils limités au navigateur de la cellule.
export function agentStartCommand({ browserHost, model, qwenEnabled = false }) {
  const oc = 'node /app/openclaw.mjs';
  const profile = `{\\"cdpUrl\\":\\"http://${browserHost}:9223\\",\\"attachOnly\\":true}`;
  return `/bin/sh -c "set -f; mkdir -p /data/.openclaw /data/workspace; `
    + `fp=$(${oc} gateway recover-lock 2>&1 | grep -o -- '--confirm [0-9a-f]*' | head -n 1 | cut -d' ' -f2); if [ -n \\"$fp\\" ]; then ${oc} gateway recover-lock --confirm $fp; fi; `
    + `${oc} config set gateway $OPENCLAW_RAILWAY_GATEWAY --strict-json --merge; `
    + `${oc} config set tools.allow '[\\"browser\\"]' --strict-json; `
    + `${oc} config set browser.noSandbox true --strict-json; `
    + `${oc} config set gateway.http.endpoints.responses.enabled true --strict-json; `
    + `${oc} config set tools.media.image.enabled false --strict-json; `
    + `${oc} config set browser.profiles.bureau '${profile}' --strict-json; `
    + `${oc} config set browser.defaultProfile bureau; `
    + `${oc} config set browser.ssrfPolicy.allowedHostnames '[\\"${browserHost}\\"]' --strict-json; `
    + (qwenEnabled ? `${oc} plugins install @openclaw/qwen-provider; ${oc} config set models.providers.qwen.baseUrl https://dashscope-intl.aliyuncs.com/compatible-mode/v1; ` : '')
    + `${oc} models set ${model} || true; `
    + `exec tini -s -- node /app/docker-entrypoint.mjs node openclaw.mjs gateway --bind lan --port 8080"`;
}

export function createCells({ db, railway, sealer, env, makeGateway, makeBrowserFiles, isIdle = () => true, log = console.log }) {
  const settings = {
    repo: env.CELL_BROWSER_REPO || 'hazeroua/3abd-comm',
    branch: env.CELL_BROWSER_BRANCH || 'main',
    image: env.CELL_AGENT_IMAGE || 'ghcr.io/openclaw/openclaw:2026.12.10-browser',
    model: env.CELL_AGENT_MODEL || 'anthropic/claude-sonnet-5-5',
    apiKeyRef: env.CELL_ANTHROPIC_KEY_REF || '${{OpenClaw.ANTHROPIC_API_KEY}}',
    extraKeys: Object.fromEntries([['OPENAI_API_KEY', env.CELL_OPENAI_KEY_REF], ['DEEPSEEK_API_KEY', env.CELL_DEEPSEEK_KEY_REF], ['QWEN_API_KEY', env.CELL_QWEN_KEY_REF]].filter(([, value]) => Boolean(value))),
    idleMs: Number(env.CELL_IDLE_STOP_MIN || 30) * 60_000,
    maxAwake: Number(env.CELL_MAX_AWAKE || 3),
    maxCells: Number(env.CELL_MAX_TOTAL || 50),
    dashboardHost: env.RAILWAY_PRIVATE_DOMAIN || '',
    publicOrigin: env.PUBLIC_URL || (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : 'http://localhost'),
    healthWaitMs: Number(env.CELL_HEALTH_WAIT_MS || 15 * 60_000),
    pollMs: Number(env.CELL_POLL_MS || 5000),
  };
  const runtimes = new Map(); // userId -> { gateway, browserFiles, vncUrl, awake, lastUsed, waking }
  const busyOps = new Map(); // userId -> promise d'une opération en cours (création, réveil, arrêt)

  // Compte de démonstration : il garde la machine d'origine (services OpenClaw et browser).
  const legacyRuntime = () => ({
    legacy: true, awake: true, lastUsed: Date.now(),
    gateway: makeGateway({ url: env.OPENCLAW_GATEWAY_URL, token: env.OPENCLAW_GATEWAY_TOKEN, profile: env.OPENCLAW_BROWSER_PROFILE || 'openclaw' }),
    browserFiles: makeBrowserFiles({ filesUrl: env.BROWSER_FILES_URL, token: env.BROWSER_FILES_TOKEN, cdpUrl: env.BROWSER_CDP_URL }),
    vncUrl: env.BROWSER_VNC_URL ? new URL(env.BROWSER_VNC_URL) : null,
  });
  // Tests et développement local uniquement : les machines sont remplacées par des services locaux.
  const devHosts = env.NODE_ENV !== 'production' && env.CELL_DEV_HOSTS ? Object.fromEntries(env.CELL_DEV_HOSTS.split(',').map(pair => pair.split('='))) : null;
  const endpoint = (cell, kind) => devHosts?.[kind] ? `http://${devHosts[kind]}`
    : `http://${kind === 'agent' ? cell.agentHost : cell.browserHost}:${{ agent: 8080, files: 8080, cdp: 9223, vnc: 6080 }[kind]}`;
  function runtimeFromCell(cell) {
    return {
      legacy: false, awake: false, lastUsed: Date.parse(cell.lastUsedAt || cell.createdAt) || Date.now(),
      gateway: makeGateway({ url: endpoint(cell, 'agent'), token: sealer.open(cell.gatewayToken), profile: 'bureau' }),
      browserFiles: makeBrowserFiles({ filesUrl: endpoint(cell, 'files'), token: sealer.open(cell.filesToken), cdpUrl: endpoint(cell, 'cdp') }),
      vncUrl: new URL(endpoint(cell, 'vnc')),
      browserHealthUrl: `${endpoint(cell, 'files')}/`,
    };
  }
  const exclusive = (userId, work) => {
    const running = busyOps.get(userId);
    if (running) return running;
    const task = (async () => { try { return await work(); } finally { busyOps.delete(userId); } })();
    busyOps.set(userId, task);
    return task;
  };
  const save = (userId, cell) => db.saveCell(userId, { ...cell, userId });

  async function runtime(user) {
    if (!user) return null;
    if (user.isDemo && env.OPENCLAW_GATEWAY_URL) {
      if (!runtimes.has(user.id)) runtimes.set(user.id, legacyRuntime());
      return runtimes.get(user.id);
    }
    const cell = await db.getCell(user.id);
    if (!cell || !['ready', 'stopped'].includes(cell.status)) { runtimes.delete(user.id); return null; }
    if (!runtimes.has(user.id)) runtimes.set(user.id, runtimeFromCell(cell));
    return runtimes.get(user.id);
  }

  async function healthParts(rt) {
    const [agent, browser] = await Promise.all([
      rt.gateway.health().then(h => h.ok).catch(() => false),
      rt.browserHealthUrl ? fetch(rt.browserHealthUrl, { signal: AbortSignal.timeout(5000) }).then(r => r.ok).catch(() => false) : true,
    ]);
    return { agent, browser };
  }
  async function healthy(rt) { const { agent, browser } = await healthParts(rt); return agent && browser; }
  async function waitHealthy(rt, timeoutMs) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) { if (await healthy(rt)) return true; await sleep(settings.pollMs); }
    return false;
  }

  // ——— Création ———
  async function provision(user) {
    const existing = await db.getCell(user.id);
    if (!railway.enabled) {
      // On garde la demande : la machine sera créée automatiquement au prochain démarrage avec le jeton.
      const waiting = { ...(existing || {}), name: existing?.name || `cell-${user.id.slice(0, 8)}`, status: 'error', error: NO_TOKEN, createdAt: existing?.createdAt || new Date().toISOString() };
      await save(user.id, waiting);
      throw new Error(NO_TOKEN);
    }
    if (existing && existing.status !== 'error') return existing;
    const count = (await db.listCells()).filter(c => c.status !== 'error').length;
    if (count >= settings.maxCells) throw new Error(`Limite de ${settings.maxCells} machines atteinte (CELL_MAX_TOTAL).`);
    const name = `cell-${user.id.slice(0, 8)}`;
    const cell = existing?.browserServiceId || existing?.agentServiceId ? existing : {
      name, status: 'creating', createdAt: new Date().toISOString(),
      browserHost: `${name}-browser.railway.internal`, agentHost: `${name}-agent.railway.internal`,
      gatewayToken: sealer.seal(secret()), filesToken: sealer.seal(secret()),
    };
    Object.assign(cell, { status: 'creating', error: null });
    await save(user.id, cell);
    exclusive(user.id, () => build(user.id, cell)).catch(() => {});
    return cell;
  }
  async function build(userId, cell) {
    try {
      const allowed = [cell.agentHost, settings.dashboardHost].filter(Boolean).join(',');
      if (!cell.browserServiceId) {
        const service = await railway.createService({ name: `${cell.name}-browser`, source: { repo: settings.repo }, branch: settings.branch, variables: {
          PORT: '8080', SCREEN_WIDTH: '1280', SCREEN_HEIGHT: '800', CHROME_PROFILE_DIR: '/data/chrome', FILES_DIR: '/data/files', RAILWAY_RUN_UID: '0',
          RAILWAY_DEPLOYMENT_DRAINING_SECONDS: '30',
          BROWSER_FILES_TOKEN: sealer.open(cell.filesToken), ALLOWED_HOSTS: allowed,
        } });
        cell.browserServiceId = service.id; cell.browserGraceSynced = true; await save(userId, cell);
        await railway.updateInstance(service.id, { rootDirectory: '/browser', healthcheckPath: '/', restartPolicyType: 'ALWAYS' });
        await railway.setLimits(service.id, { memoryGB: 2 });
        cell.browserVolumeId = await railway.createVolume(service.id, '/data'); await save(userId, cell);
        await railway.deploy(service.id);
      }
      if (!cell.agentServiceId) {
        const service = await railway.createService({ name: `${cell.name}-agent`, source: { image: settings.image }, variables: {
          ANTHROPIC_API_KEY: settings.apiKeyRef, ...settings.extraKeys, OPENCLAW_GATEWAY_TOKEN: sealer.open(cell.gatewayToken), OPENCLAW_GATEWAY_PORT: '8080', PORT: '8080',
          OPENCLAW_STATE_DIR: '/data/.openclaw', OPENCLAW_WORKSPACE_DIR: '/data/workspace', DO_NOT_TRACK: '1', RAILWAY_RUN_UID: '0', RAILWAY_HEALTHCHECK_TIMEOUT_SEC: '600',
          OPENCLAW_RAILWAY_GATEWAY: JSON.stringify({ mode: 'local', publicOrigin: settings.publicOrigin, trustedProxies: ['100.64.0.0/10'] }),
        } });
        cell.agentServiceId = service.id; await save(userId, cell);
        await railway.updateInstance(service.id, { startCommand: agentStartCommand({ browserHost: cell.browserHost, model: settings.model, qwenEnabled: Boolean(settings.extraKeys.QWEN_API_KEY) }), healthcheckPath: '/healthz' });
        await railway.setLimits(service.id, { memoryGB: 3 });
        cell.agentVolumeId = await railway.createVolume(service.id, '/data'); await save(userId, cell);
        await railway.deploy(service.id);
      }
      cell.status = 'starting'; await save(userId, cell);
      const rt = runtimeFromCell(cell);
      if (!(await waitHealthy(rt, settings.healthWaitMs))) throw new Error('La machine ne répond pas après son démarrage (voir les journaux Railway).');
      rt.awake = true; rt.lastUsed = Date.now();
      runtimes.set(userId, rt);
      Object.assign(cell, { status: 'ready', readyAt: new Date().toISOString(), lastUsedAt: new Date().toISOString(), error: null });
      await save(userId, cell);
      await db.event(userId, 'cell_ready');
      log(`3abd machines : machine ${cell.name} prête`);
    } catch (error) {
      Object.assign(cell, { status: 'error', error: error.message.slice(0, 300) });
      await save(userId, cell);
      log(`3abd machines : création de ${cell.name} échouée — ${error.message}`);
      throw error;
    }
  }

  // ——— Réveil et arrêt ———
  async function ensureBrowserGrace(userId, cell) {
    if (!cell.browserServiceId || cell.browserGraceSynced) return;
    await railway.upsertVariables(cell.browserServiceId, { RAILWAY_DEPLOYMENT_DRAINING_SECONDS: '30' }, true);
    cell.browserGraceSynced = true;
    await save(userId, cell);
  }
  async function wake(userId) {
    const cell = await db.getCell(userId);
    if (!cell || !['ready', 'stopped'].includes(cell.status)) throw new Error('Ta machine n’est pas encore prête.');
    const rt = runtimes.get(userId) || runtimeFromCell(cell);
    runtimes.set(userId, rt);
    await ensureBrowserGrace(userId, cell).catch(error => log(`3abd machines : délai d'arrêt du navigateur non configuré — ${error.message}`));
    // Les machines créées avant l'ajout d'un fournisseur reçoivent ses références au réveil.
    if (Object.keys(settings.extraKeys).length && cell.agentServiceId && !cell.modelKeysSynced) {
      if (settings.extraKeys.QWEN_API_KEY) await railway.updateInstance(cell.agentServiceId, { startCommand: agentStartCommand({ browserHost: cell.browserHost, model: settings.model, qwenEnabled: true }) });
      await railway.upsertVariables(cell.agentServiceId, settings.extraKeys, false);
      cell.modelKeysSynced = true; await save(userId, cell);
    }
    const health = await healthParts(rt);
    if (health.agent && health.browser) {
      rt.awake = true; rt.lastUsed = Date.now();
      if (cell.status !== 'ready') { cell.status = 'ready'; await save(userId, cell); }
      return rt;
    }
    await makeRoom(userId);
    for (const [serviceId, isHealthy] of [[cell.browserServiceId, health.browser], [cell.agentServiceId, health.agent]]) {
      if (isHealthy) continue;
      const latest = await railway.latestDeployment(serviceId).catch(() => null);
      // Railway peut encore annoncer SUCCESS après deploymentStop, alors que le service n'a
      // plus aucune instance active. Le test de santé ci-dessus fait foi pour le réveil.
      if (!latest || !PENDING.has(latest.status)) await railway.redeploy(serviceId);
    }
    if (!(await waitHealthy(rt, 6 * 60_000))) throw new Error('Ta machine met trop de temps à démarrer. Réessaie dans quelques minutes.');
    rt.awake = true; rt.lastUsed = Date.now();
    if (cell.status !== 'ready') { cell.status = 'ready'; await save(userId, cell); }
    return rt;
  }
  async function stop(userId, reason = 'inactivité') {
    const cell = await db.getCell(userId);
    if (!cell?.browserServiceId) return false;
    await ensureBrowserGrace(userId, cell).catch(error => log(`3abd machines : délai d'arrêt du navigateur non configuré — ${error.message}`));
    for (const serviceId of [cell.agentServiceId, cell.browserServiceId]) {
      const latest = await railway.latestDeployment(serviceId).catch(() => null);
      if (latest && (RUNNING.has(latest.status) || PENDING.has(latest.status))) await railway.stopDeployment(latest.id).catch(error => log(`3abd machines : arrêt impossible — ${error.message}`));
    }
    const rt = runtimes.get(userId); if (rt) rt.awake = false;
    if (cell.status === 'ready') { cell.status = 'stopped'; await save(userId, cell); }
    log(`3abd machines : machine ${cell.name} arrêtée (${reason})`);
    return true;
  }
  // Plafond de machines allumées : on arrête la plus anciennement utilisée qui ne travaille pas.
  async function makeRoom(exceptUserId) {
    const awake = [...runtimes.entries()].filter(([id, rt]) => !rt.legacy && rt.awake && id !== exceptUserId);
    if (awake.length < settings.maxAwake) return;
    const idle = awake.filter(([id]) => isIdle(id)).sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [id] of idle.slice(0, awake.length - settings.maxAwake + 1)) await stop(id, 'place pour une autre machine');
  }

  async function destroy(userId) {
    const cell = await db.getCell(userId);
    runtimes.delete(userId);
    if (!cell) return;
    for (const id of [cell.agentServiceId, cell.browserServiceId]) if (id) await railway.deleteService(id).catch(error => log(`3abd machines : suppression du service impossible — ${error.message}`));
    for (const id of [cell.agentVolumeId, cell.browserVolumeId]) if (id) await railway.deleteVolume(id).catch(error => log(`3abd machines : suppression du disque impossible — ${error.message}`));
    await db.deleteCell(userId);
    await db.event(userId, 'cell_deleted');
  }

  // Arrêt automatique des machines inutilisées.
  const timer = setInterval(async () => {
    for (const [userId, rt] of runtimes) {
      if (rt.legacy || !rt.awake || busyOps.has(userId)) continue;
      if (Date.now() - rt.lastUsed > settings.idleMs && isIdle(userId)) await exclusive(userId, () => stop(userId)).catch(() => {});
    }
  }, 60_000);
  timer.unref();

  return {
    settings,
    runtime,
    // État lisible par l'étudiant et l'admin, sans identifiant ni jeton.
    async state(user) {
      if (user.isDemo && env.OPENCLAW_GATEWAY_URL) return { status: 'ready', awake: true, shared: true };
      const cell = await db.getCell(user.id);
      if (!cell) return { status: 'none' };
      const rt = runtimes.get(user.id);
      return { status: cell.status, awake: Boolean(rt?.awake), error: cell.error || null, createdAt: cell.createdAt, readyAt: cell.readyAt || null, busy: busyOps.has(user.id) };
    },
    provision: user => provision(user),
    wake: userId => exclusive(userId, () => wake(userId)),
    stop: userId => exclusive(userId, () => stop(userId, 'demande')),
    destroy: userId => destroy(userId),
    touch(userId) { const rt = runtimes.get(userId); if (rt) rt.lastUsed = Date.now(); },
    isAwake: userId => Boolean(runtimes.get(userId)?.awake),
    async list() { return db.listCells(); },
    // Au démarrage du dashboard : on retrouve l'état réel des machines.
    // Comptes dont l'agent est ouvert mais sans machine (par exemple ouverts avant l'ajout du jeton) : on les crée.
    async provisionPending(users) {
      if (!railway.enabled) return;
      for (const user of users) {
        if (!user.agentEnabled || user.isDemo || user.deletedAt) continue;
        const cell = await db.getCell(user.id);
        if (!cell || (cell.status === 'error' && cell.error === NO_TOKEN)) await provision(user).catch(error => log(`3abd machines : création impossible — ${error.message}`));
      }
    },
    async recover() {
      for (const cell of await db.listCells()) {
        if (['creating', 'starting'].includes(cell.status)) { exclusive(cell.userId, () => build(cell.userId, cell)).catch(() => {}); continue; }
        if (!['ready', 'stopped'].includes(cell.status)) continue;
        const rt = runtimeFromCell(cell);
        runtimes.set(cell.userId, rt);
        rt.awake = await healthy(rt);
        if (rt.awake) {
          // Une machine retrouvée active au redémarrage ne doit pas être coupée une minute
          // plus tard à cause d'un lastUsedAt ancien enregistré avant l'arrêt du dashboard.
          rt.lastUsed = Date.now();
          if (cell.status !== 'ready') { cell.status = 'ready'; await save(cell.userId, cell); }
        }
      }
    },
  };
}
