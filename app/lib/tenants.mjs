// Espaces étudiants : chaque compte a son propre dossier de données (dossiers, CV, lettres, photo,
// crédits, profil) et ses propres services. L'identifiant vient toujours de la session, jamais de la requête.
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createStore } from './store.mjs';
import { createCredits } from './credits.mjs';
import { createOrchestrator, createLane } from './orchestrator.mjs';
import { createPhotoService } from './photo.mjs';
import { createLetterService } from './letters.mjs';
import { createSearchProfile } from './search-profile.mjs';
import { createAnswers } from './answers.mjs';
import { createOffers, createPistes } from './offers.mjs';
import { createMailbox } from './mailbox.mjs';
import { createPortalAccounts } from './portal-accounts.mjs';
import { defaultSettings, MODELS, quote } from './models.mjs';

export const PROFILE_FIELDS = ['prenom', 'nom', 'email', 'telephone', 'ville', 'formation', 'recherche', 'disponibilite', 'mobilite', 'langues', 'competences', 'experiences', 'motivation_courte'];
const LIST_FIELDS = new Set(['langues', 'competences', 'experiences']);
const REQUIRED = ['prenom', 'nom', 'email', 'formation', 'recherche'];

// Contexte de l'espace en cours : les coûts de modèle (LLM direct ou agent) sont imputés au bon étudiant.
export const tenantContext = new AsyncLocalStorage();
export const currentTenant = () => tenantContext.getStore() || null;

export function cleanProfile(input = {}) {
  const out = {};
  for (const field of PROFILE_FIELDS) {
    const value = input[field];
    if (LIST_FIELDS.has(field)) out[field] = (Array.isArray(value) ? value : String(value || '').split('\n')).map(x => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 20);
    else out[field] = String(value ?? '').trim().slice(0, field === 'motivation_courte' ? 800 : 200);
  }
  return out;
}
export const profileComplete = profile => REQUIRED.every(field => String(profile?.[field] || '').trim());

export function createTenants({ dataDir, makeGateway, makeBrowserFiles, cells = null, llm, cvService, sealer, googleOAuth = {}, modelAvailable = () => true, autoSubmit = true, captureEveryMs, resizeOnControl, log = console.log }) {
  const root = join(dataDir, 'users');
  mkdirSync(root, { recursive: true });
  const cache = new Map();
  // Sans machine (agent fermé), l'agent et le dépôt de fichiers sont simplement indisponibles.
  const noGateway = makeGateway({});
  const noFiles = makeBrowserFiles({});
  const dirOf = userId => {
    if (!/^[0-9a-f-]{36}$/.test(userId)) throw new Error('Identifiant de compte invalide.');
    return join(root, userId);
  };

  function open(userId) {
    if (cache.has(userId)) return cache.get(userId);
    const dir = dirOf(userId);
    mkdirSync(dir, { recursive: true });
    const store = createStore(dir);
    // Le bonus de bienvenue n'est accordé qu'après vérification de l'adresse (voir grantWelcome).
    const credits = createCredits(store, { welcomeCredits: 0 });
    const profileFile = join(dir, 'profile.json');
    const readProfile = () => { try { return JSON.parse(readFileSync(profileFile, 'utf8')); } catch { return cleanProfile({}); } };
    const tenant = { userId, dir, store, credits, rt: null, lane: createLane() };
    tenant.mailbox = createMailbox({ dir, sealer, ...googleOAuth });
    tenant.portalAccounts = createPortalAccounts({ dir, sealer });
    tenant.answers = createAnswers({ dir });
    const modelsFile = join(dir, 'models.json');
    let choices = defaultSettings();
    try { choices = { ...choices, ...JSON.parse(readFileSync(modelsFile, 'utf8')) }; } catch { /* nouveaux comptes */ }
    tenant.modelSettings = {
      forStage: stage => choices[stage],
      snapshot: () => ({ choices, available: Object.fromEntries(['cv_read', 'cv_write', 'letter', 'browser'].map(stage => [stage, Object.fromEntries(MODELS.map(model => [model.id, modelAvailable(stage, model.id)]))])) }),
      save: (stage, choice) => {
        quote(stage, choice);
        if (!modelAvailable(stage, choice.model)) throw new Error('Ce modèle n’est pas encore configuré pour cette étape.');
        choices = { ...choices, [stage]: { model: choice.model, effort: choice.effort } };
        writeFileSync(`${modelsFile}.tmp`, JSON.stringify(choices, null, 2)); renameSync(`${modelsFile}.tmp`, modelsFile);
        return choices;
      },
    };
    // L'agent et le navigateur sont ceux de la machine de cet étudiant (tenant.rt), jamais ceux d'un autre.
    const viaCell = (pick, fallback) => new Proxy({}, { get(_, key) {
      const target = (tenant.rt && pick(tenant.rt)) || fallback;
      const value = target[key];
      return typeof value === 'function' ? value.bind(target) : value;
    } });
    const gateway = viaCell(rt => rt.gateway, noGateway);
    const browserFiles = viaCell(rt => rt.browserFiles, noFiles);
    tenant.gateway = gateway;
    tenant.browserFiles = browserFiles;
    tenant.profile = readProfile;
    const googleFile = join(dir, 'google-session.json');
    tenant.googleSession = () => {
      try {
        const state = JSON.parse(readFileSync(googleFile, 'utf8'));
        return { ready: state.ready === true, checkedAt: state.checkedAt || null, uncertain: state.uncertain === true };
      } catch { return { ready: false, checkedAt: null, uncertain: false }; }
    };
    tenant.saveGoogleSession = result => {
      const state = { ready: result.ready === true, uncertain: result.uncertain === true, checkedAt: new Date().toISOString() };
      writeFileSync(`${googleFile}.tmp`, JSON.stringify(state)); renameSync(`${googleFile}.tmp`, googleFile);
      return state;
    };
    tenant.saveProfile = input => {
      const profile = cleanProfile(input);
      writeFileSync(`${profileFile}.tmp`, JSON.stringify(profile, null, 1)); renameSync(`${profileFile}.tmp`, profileFile);
      return profile;
    };
    tenant.photoService = createPhotoService(dir);
    tenant.letterService = createLetterService({ store, llm });
    tenant.orchestrator = createOrchestrator({
      store, gateway, profile: readProfile, googleSession: tenant.googleSession, saveGoogleSession: tenant.saveGoogleSession, mailbox: tenant.mailbox, portalAccounts: tenant.portalAccounts, answers: tenant.answers,
      cvService, browserFiles, photoService: tenant.photoService, credits, modelSettings: tenant.modelSettings,
      autoSubmit, captureEveryMs, resizeOnControl, lane: tenant.lane, log,
      // Avant chaque travail de l'agent : on réveille la machine de l'étudiant si elle dort.
      runInContext: (work, run = {}) => tenantContext.run(tenant, async () => {
        if (cells && tenant.rt && !tenant.rt.legacy) {
          const asleep = !cells.isAwake(userId);
          if (asleep) run.waking?.(true);
          try { await cells.wake(userId); if (asleep) run.waking?.(false); }
          catch (error) { log(`[3abd] réveil de la machine impossible : ${error.message}`); if (asleep) run.waking?.(false, error.message); }
        }
        cells?.touch(userId);
        return work();
      }),
    });
    tenant.searchProfile = createSearchProfile(store);
    tenant.offers = createOffers(store);
    tenant.pistes = createPistes(store);
    tenant.pendingCharges = new Map();
    // Facturation d'une opération : réservation, exécution, puis débit ; idempotente avec un identifiant de requête.
    tenant.charged = async (kind, units, label, work, requestId = null, previous = null) => {
      if (requestId && !/^[\w-]{8,100}$/.test(requestId)) throw new Error('Identifiant de requête invalide.');
      const key = `${kind}:${requestId || randomBytes(16).toString('hex')}`;
      if (requestId && tenant.pendingCharges.has(key)) return tenant.pendingCharges.get(key);
      if (requestId && previous?.()) return previous();
      const task = (async () => {
        if (!units) return credits.run(key, work);
        credits.reserve(key, units, label, kind);
        try { const result = await credits.run(key, work); credits.capture(key); return result; }
        catch (error) { credits.release(key); throw error; }
      })();
      if (requestId) tenant.pendingCharges.set(key, task);
      try { return await task; } finally { if (requestId) tenant.pendingCharges.delete(key); }
    };
    cache.set(userId, tenant);
    return tenant;
  }

  return {
    open,
    loaded: userId => cache.get(userId) || null,
    lanes: () => [...cache.values()].map(t => t.lane),
    has: userId => existsSync(dirOf(userId)),
    // Résumé sans contenu personnel pour le cockpit admin.
    summary(userId) {
      if (!existsSync(join(dirOf(userId), 'dossiers.json'))) return { applications: [], credits: null, cvs: 0, letters: 0, profileComplete: false };
      const t = open(userId);
      return { applications: t.store.all(), credits: t.credits.snapshot(), cvs: t.store.cvs().length, letters: t.store.letters().length, profileComplete: profileComplete(t.profile()) };
    },
    remove(userId) {
      const t = cache.get(userId);
      if (t) {
        // Arrête le travail en cours de ce compte et retire ses dossiers de la file commune.
        for (const item of t.store.all()) if (['running', 'queued', 'control'].includes(item.status)) { try { t.orchestrator.cancel(item.id); } catch { /* déjà terminé */ } }
        t.orchestrator.dispose(); cache.delete(userId);
      }
      rmSync(dirOf(userId), { recursive: true, force: true });
    },
    // Migration unique du prototype mono-utilisateur vers le compte de démonstration, avec sauvegarde.
    migrateLegacy(userId, profilePath) {
      const legacy = join(dataDir, 'dossiers.json');
      const target = dirOf(userId);
      if (!existsSync(legacy) || existsSync(join(target, 'dossiers.json'))) return false;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backup = join(dataDir, 'backups', `avant-comptes-${stamp}`);
      const keep = new Set(['users', 'outbox', 'backups', 'comptes-local.json', 'comptes-local.json.tmp']);
      const entries = readdirSync(dataDir).filter(name => !keep.has(name));
      mkdirSync(backup, { recursive: true });
      for (const name of entries) cpSync(join(dataDir, name), join(backup, name), { recursive: true });
      mkdirSync(target, { recursive: true });
      for (const name of entries) renameSync(join(dataDir, name), join(target, name));
      if (profilePath && existsSync(profilePath) && !existsSync(join(target, 'profile.json'))) writeFileSync(join(target, 'profile.json'), JSON.stringify(cleanProfile(JSON.parse(readFileSync(profilePath, 'utf8'))), null, 1));
      log(`3abd comptes : données du prototype migrées vers le compte de démonstration (sauvegarde : backups/avant-comptes-${stamp})`);
      return true;
    },
  };
}
