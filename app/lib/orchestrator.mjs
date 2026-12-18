// Orchestration des dossiers : un seul agent navigateur, donc une seule exécution à la fois.
// Règles clés : l'envoi n'a lieu qu'après validation, une seule fois ; sans preuve, « envoi incertain ».
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { renderCvPdf as renderPdf } from './cv.mjs';
import { inspectCvPdf } from './ats.mjs';
import { readCvSource, fixIdentity } from './cv-source.mjs';
import { INSTRUCTIONS, TOOLS, fillPrompt, SUBMIT_ORDER, releasePrompt } from './agent-contract.mjs';
import { cleanQuestion, normalizeValue } from './answers.mjs';
import { canonicalUrl } from './store.mjs';
import { quote } from './models.mjs';

const ACTIVE = new Set(['running', 'sending']);

// File d'accès au navigateur de l'agent, partagée entre les espaces étudiants :
// un seul travail à la fois, et rien ne démarre pendant qu'un étudiant a la main.
export function createLane() {
  const lane = {
    queue: [], busy: false, running: null, members: new Set(),
    controlActive: () => [...lane.members].some(member => member.hasControl()),
    async pump() {
      if (lane.busy || !lane.queue.length || lane.controlActive()) return;
      lane.busy = true;
      const entry = lane.queue.shift();
      try { await entry.owner.execute(entry); }
      finally { lane.busy = false; lane.pump(); }
    },
  };
  return lane;
}

export function createOrchestrator({ store, gateway, profile, googleSession = () => ({ ready: false }), saveGoogleSession = () => {}, mailbox = null, portalAccounts = null, answers = null, cvService = null, browserFiles = null, photoService = null, credits = null, modelSettings = null, autoSubmit = false, captureEveryMs = 4000, resizeOnControl = true, lane = createLane(), runInContext = work => work(), log = console.log }) {
  const listeners = new Set();
  const live = new Map(); // id -> { capture, narration }
  const me = {};
  lane.members.add(me);
  const mine = id => lane.running?.owner === me && lane.running.id === id;
  const queuedIndex = id => lane.queue.findIndex(entry => entry.owner === me && entry.id === id);

  const now = () => new Date().toISOString();
  function notify(item) { for (const listener of listeners) listener(item.id); }
  function event(item, kind, text) {
    item.events.push({ at: now(), kind, text: String(text).slice(0, 500) });
    if (item.events.length > 300) item.events.splice(0, item.events.length - 300);
    store.save(); notify(item);
  }
  function setStatus(item, status) { item.status = status; item.updatedAt = now(); store.save(); notify(item); }
  function hashReport(report) { return createHash('sha256').update(JSON.stringify(report)).digest('hex').slice(0, 16); }
  function reserveNavigation(item) {
    if (!credits || item.creditNavigationKey) return;
    const key = `navigation:${item.id}:${randomUUID()}`;
    const choice = item.modelChoiceBrowser || modelSettings?.forStage('browser') || { model: 'anthropic/claude-sonnet-5-5', effort: 'auto' };
    const units = quote('browser', choice);
    credits.reserve(key, units, `Navigation OpenClaw · ${choice.model}`, 'navigation');
    item.creditNavigationKey = key; item.modelChoiceBrowser = { ...choice }; item.creditMaxMicroUsd = Math.round(1_200_000 * units / 190); item.creditExtras = [];
    store.save();
  }
  function settleNavigation(item, success) {
    if (!credits || !item.creditNavigationKey) return;
    for (const key of [item.creditNavigationKey, ...(item.creditExtras || [])]) success ? credits.capture(key) : credits.release(key);
    item.creditNavigationKey = null; item.creditExtras = []; item.creditExtraSpent = {}; store.save();
  }

  // Au démarrage : une exécution coupée n'est jamais relancée automatiquement.
  for (const item of store.all()) {
    // Récupère les dossiers interrompus par l'ancien traitement des erreurs de modèle.
    // Leur réservation a été libérée : la reprise annoncera donc son prix avant de repartir.
    const lastError = item.events?.filter(e => e.kind === 'error').at(-1)?.text || '';
    if (item.status === 'interrupted' && /Agent en échec.*"code":"api_error".*"message":"internal error"/.test(lastError)) {
      item.status = 'paused';
      item.pauseReason = 'provider';
      item.events.push({ at: now(), kind: 'info', text: 'Erreur du service IA : tu peux reprendre sur la page ouverte.' });
    }
    if (item.status === 'control') {
      item.status = 'paused';
      item.events.push({ at: now(), kind: 'info', text: 'Le serveur a redémarré pendant ta prise de main : le dossier est en pause.' });
    }
    if (item.status === 'running' || item.status === 'queued') {
      item.status = 'interrupted';
      item.events.push({ at: now(), kind: 'error', text: "Le serveur a redémarré pendant le travail de l'agent. Rien n'a été envoyé : tu peux relancer." });
    }
    if (item.status === 'sending') {
      item.status = 'uncertain';
      item.result = { statut: 'incertain', confirmation: '', note: "Le serveur a redémarré pendant l'envoi : impossible de savoir si le clic a abouti." };
      item.events.push({ at: now(), kind: 'error', text: "Envoi incertain : redémarrage pendant l'envoi. Aucune nouvelle tentative automatique." });
    }
    if (item.status === 'interrupted') settleNavigation(item, false);
    // Le dossier prêt a déjà été produit : terminer le débit si le serveur s'est
    // arrêté entre la sauvegarde du statut et le règlement de la réservation.
    if (['review', 'uncertain', 'confirmed', 'submitted'].includes(item.status)) settleNavigation(item, true);
  }
  store.save();

  // options.autoSubmit : false pour un dossier lancé par l'agent conseiller sans clic de l'étudiant.
  function create(url, options = {}) {
    const canonical = canonicalUrl(url);
    const existing = store.findByUrl(canonical);
    if (existing) return { item: existing, existed: true };
    const id = randomUUID();
    const item = {
      id, url, canonicalUrl: canonical, createdAt: now(), updatedAt: now(),
      status: 'queued', autoSubmit: options.autoSubmit ?? autoSubmit, createdBy: options.createdBy || 'etudiant', offre: null, events: [], responseId: null, pendingCall: null,
      report: null, action: null, result: null, captures: [], submitAttempted: false,
    };
    reserveNavigation(item);
    store.add(item);
    event(item, 'info', 'Dossier créé. En attente de l’agent.');
    enqueue(item.id, signal => runFill(item, signal));
    return { item, existed: false };
  }

  function enqueue(id, job) { lane.queue.push({ owner: me, id, job }); lane.pump(); }
  const inControl = () => store.all().find(item => item.status === 'control') || null;
  me.hasControl = () => Boolean(inControl());
  const pump = () => lane.pump();
  // Le réveil de la machine est visible dans le dossier : sinon l'étudiant croit à une panne.
  function machineWaking(id, on, failed = null) {
    const item = store.get(id); if (!item) return;
    if (on) { item.machineReveil = now(); event(item, 'info', 'Ta machine se réveille (une à deux minutes). L’agent commence juste après.'); return; }
    if (!item.machineReveil) return;
    delete item.machineReveil;
    event(item, failed ? 'error' : 'info', failed ? `Ta machine n’a pas pu se réveiller : ${failed}` : 'Machine prête. L’agent démarre.');
  }
  me.execute = ({ id, job }) => runInContext(() => execute(id, job), { id, waking: (on, failed) => machineWaking(id, on, failed) });
  async function execute(id, job) {
    const running = { owner: me, id, controller: new AbortController(), stoppedByUser: false, takeover: false, intervention: null };
    lane.running = running;
    const timer = setInterval(() => refreshCapture(id), captureEveryMs);
    let checkingGoogle = false;
    const googleTimer = setInterval(async () => {
      if (checkingGoogle || !mine(id) || store.get(id)?.status !== 'running' || running.controller.signal.aborted || typeof browserFiles?.googleIntervention !== 'function') return;
      checkingGoogle = true;
      try {
        const action = await browserFiles.googleIntervention();
        if (action && mine(id) && store.get(id)?.status === 'running' && !running.controller.signal.aborted) {
          running.intervention = action;
          running.controller.abort();
        }
      } catch { /* le navigateur peut changer de page pendant cette lecture */ }
      finally { checkingGoogle = false; }
    }, 4000);
    googleTimer.unref?.();
    try { await (credits ? credits.run(store.get(id)?.creditNavigationKey || `application:${id}`, () => job(running.controller.signal)) : job(running.controller.signal)); } catch (error) {
      const item = store.get(id);
      log(`[3abd] dossier ${id} : ${error.message}`);
      if (running.takeover && item && item.status !== 'sending') {
        await enterControl(item);
      } else if (running.stoppedByUser && item && item.status !== 'sending') {
        settleNavigation(item, false);
        setStatus(item, 'paused');
        event(item, 'info', "Agent arrêté à ta demande. Rien n'a été envoyé. Tu peux reprendre ou recommencer.");
      } else if (running.intervention && item && item.status !== 'sending') {
        item.pendingCall = null;
        item.action = running.intervention;
        setStatus(item, 'action');
        event(item, 'info', `Action requise : ${running.intervention.message}`);
      } else if (item && item.status === 'sending') {
        item.result = { statut: 'incertain', confirmation: '', note: "Erreur pendant l'envoi : impossible de savoir si le clic a abouti." };
        setStatus(item, 'uncertain');
        event(item, 'error', 'Envoi incertain : erreur pendant l’envoi. Aucune nouvelle tentative automatique.');
      } else if (error.code === 'CREDIT_BUDGET' && item) {
        item.creditBudgetReached = true;
        item.pauseReason = 'budget';
        setStatus(item, 'paused');
        event(item, 'info', 'Budget de navigation atteint. Aucun crédit supplémentaire ne sera utilisé sans ton choix.');
      } else if (error.code === 'MODEL_PROVIDER' && item) {
        item.pauseReason = 'provider';
        setStatus(item, 'paused');
        event(item, 'error', 'Le service IA a rencontré une erreur. Le navigateur est resté sur la page ouverte. Tu peux reprendre sans recommencer.');
      } else if (item) {
        settleNavigation(item, false);
        setStatus(item, 'interrupted');
        event(item, 'error', `L'agent s'est arrêté sur une erreur : ${error.message}`);
      }
    } finally {
      clearInterval(timer);
      clearInterval(googleTimer);
      await refreshCapture(id).catch(() => {});
      lane.running = null;
    }
  }

  // Arrêter : coupe la connexion du tour en cours, ce qui interrompt l'agent côté OpenClaw.
  // Pendant l'envoi, on n'arrête pas : le clic a peut-être déjà eu lieu.
  function stop(id) {
    const item = store.get(id);
    if (!item) return { error: 'Dossier introuvable.' };
    if (item.status === 'sending') return { error: "L'envoi est en cours : il ne peut plus être arrêté sans risque." };
    if (item.status === 'paused') return { item }; // un second clic pendant l'arrêt reste sans effet
    const waiting = queuedIndex(id);
    if (waiting >= 0) {
      lane.queue.splice(waiting, 1);
      settleNavigation(item, false);
      setStatus(item, 'paused');
      event(item, 'info', "Agent arrêté à ta demande avant de démarrer. Rien n'a été envoyé.");
      return { item };
    }
    if (mine(id) && item.status === 'running') {
      lane.running.stoppedByUser = true;
      lane.running.controller.abort();
      event(item, 'info', 'Arrêt demandé…');
      return { item };
    }
    if (item.status === 'running' && !lane.running) {
      settleNavigation(item, false);
      setStatus(item, 'paused');
      event(item, 'info', "Exécution de l'agent introuvable : dossier mis en pause. Rien n'a été envoyé.");
      return { item };
    }
    // Déjà arrêté (attente d'une action, CV à revoir, terminé…) : rien à arrêter, on renvoie l'état réel.
    if (!['running', 'queued'].includes(item.status)) return { item, alreadyStopped: true };
    return { error: "L'agent ne travaille pas sur ce dossier en ce moment." };
  }

  function cancel(id) {
    const item = store.get(id);
    if (!item) return { error: 'Dossier introuvable.' };
    if (item.submitAttempted) return { error: 'Un envoi a déjà été tenté.' };
    if (['running', 'queued'].includes(item.status)) return stop(id);
    if (!['action', 'cv', 'paused', 'interrupted', 'failed'].includes(item.status)) return { error: 'Ce dossier ne peut pas être interrompu maintenant.' };
    settleNavigation(item, false);
    item.creditBudgetReached = false;
    item.pauseReason = null;
    setStatus(item, 'paused');
    event(item, 'info', 'Travail interrompu. Les crédits encore réservés ont été libérés.');
    return { item };
  }

  const RESUME = "Reprends là où tu t'es arrêté. Observe d'abord la page actuelle (snapshot), puis continue le remplissage avec le profil, une action à la fois. Mêmes règles : aucun envoi, appelle dossier_pret à la fin.";

  function resume(id) {
    const item = store.get(id);
    if (!item || item.status !== 'paused') return { error: "Ce dossier n'est pas en pause." };
    if (item.submitAttempted) return { error: 'Un envoi a déjà été tenté pour ce dossier.' };
    try {
      if (item.creditBudgetReached && credits) {
        // Suppléments réservés sans qu'aucun travail n'ait suivi (ancien défaut) : libérés, jamais facturés.
        const spentNow = navigationSpent(item);
        item.creditExtraSpent ||= {};
        for (const old of [...(item.creditExtras || [])]) {
          if (old in item.creditExtraSpent && item.creditExtraSpent[old] < spentNow) continue;
          credits.release(old); item.creditExtras = item.creditExtras.filter(k => k !== old); delete item.creditExtraSpent[old];
          event(item, 'info', 'Un supplément réservé sans que l’agent ait pu reprendre a été libéré.');
        }
        const key = `navigation-extra:${item.id}:${randomUUID()}`;
        const units = Math.ceil(100 * quote('browser', item.modelChoiceBrowser || modelSettings?.forStage('browser') || { model: 'anthropic/claude-sonnet-5-5', effort: 'auto' }) / 190);
        credits.reserve(key, units, `Poursuite de la navigation · ${item.modelChoiceBrowser?.model || 'anthropic/claude-sonnet-5-5'}`, 'navigation-extra');
        // Un tour peut dépasser le plafond avant d'être arrêté : le supplément part de ce qui est déjà dépensé,
        // sinon « Poursuivre » réserverait des crédits et l'agent retomberait aussitôt en pause.
        item.creditExtras.push(key); item.creditExtraSpent[key] = spentNow; item.creditMaxMicroUsd = Math.max(item.creditMaxMicroUsd || 1_200_000, navigationSpent(item)) + Math.round(500_000 * units / 100); item.creditBudgetReached = false; store.save();
      } else reserveNavigation(item);
    } catch (error) { return { error: error.message, missing: error.missing }; }
    item.pauseReason = null;
    setStatus(item, 'queued');
    event(item, 'info', 'Reprise demandée.');
    // Reprise dans la même session (même « user ») : l'agent garde son historique et son onglet.
    enqueue(id, async signal => { setStatus(item, 'running'); await agentStep(item, RESUME, signal, false); });
    return { item };
  }

  let captureInFlight = false;
  let captureFailures = 0;
  async function refreshCapture(id) {
    // Navigateur partagé : on ne filme que pendant que cet espace l'utilise (travail en cours ou prise de main).
    if (lane.running?.owner !== me && !inControl()) return;
    if (captureInFlight) return; // une capture à la fois
    captureInFlight = true;
    let shot;
    try { shot = await gateway.screenshot(); } finally { captureInFlight = false; }
    if (!shot) { if (++captureFailures % 20 === 1) log(`[3abd] capture indisponible (${captureFailures}) : ${gateway.screenshotError?.()}`); return; }
    captureFailures = 0;
    const state = live.get(id) || {};
    state.capture = { ...shot, at: now() };
    live.set(id, state);
    for (const listener of listeners) listener(id, 'capture');
  }

  async function keepCapture(item, label) {
    const shot = await gateway.screenshot();
    if (!shot) return;
    const name = store.saveCapture(item.id, label, shot.data);
    item.captures.push({ name, label, at: now(), url: shot.url });
    store.save();
  }

  const navigationSpent = item => credits && item.creditNavigationKey ? [item.creditNavigationKey, ...(item.creditExtras || [])].reduce((sum, key) => sum + credits.operationUsage(key).microUsd, 0) : 0;
  async function turn(item, input, signal, continueResponse = true) {
    const spentMicroUsd = navigationSpent(item);
    if (credits && item.creditNavigationKey && spentMicroUsd >= (item.creditMaxMicroUsd || 1_200_000)) {
      const error = new Error('Budget de navigation atteint.'); error.code = 'CREDIT_BUDGET'; throw error;
    }
    let pending = '';
    const result = await gateway.runTurn({
      user: `3abd:${item.session || item.id}`, instructions: INSTRUCTIONS, tools: TOOLS, input, signal,
      ...(item.modelChoiceBrowser || {}),
      previousResponseId: continueResponse ? item.responseId : null,
      onText(delta) {
        pending += delta;
        let index;
        while ((index = pending.indexOf('\n')) >= 0) {
          const line = pending.slice(0, index).trim();
          pending = pending.slice(index + 1);
          if (line.startsWith('→')) event(item, 'step', line.replace(/^→\s*/, ''));
        }
      },
    });
    if (pending.trim().startsWith('→')) event(item, 'step', pending.trim().replace(/^→\s*/, ''));
    item.responseId = result.responseId || item.responseId;
    store.save();
    return result;
  }

  // ——— Boucle d'agent : certains outils sont traités au fil de l'eau, sans arrêter le dossier ———
  const fco = (callId, output) => [{ type: 'function_call_output', call_id: callId, output }];
  async function agentStep(item, input, signal, continueResponse = true) {
    for (let round = 0; round < 30; round++) {
      const result = await turn(item, input, signal, continueResponse);
      const call = result.calls.find(c => ['offre_lue', 'deposer_cv', 'compte_portail', 'mot_de_passe_portail', 'verifier_email_portail', 'statut_compte_portail', 'dossier_pret', 'action_requise', 'echec', 'envoi_effectue'].includes(c.name));
      if (['compte_portail', 'mot_de_passe_portail', 'verifier_email_portail', 'statut_compte_portail'].includes(call?.name)) {
        let output;
        try { output = JSON.stringify(await portalTool(item, call, signal)); }
        catch (error) { output = `Étape impossible : ${error.message}. Observe la page ; si l'étudiant doit agir, appelle action_requise.`; }
        input = fco(call.callId, output); continueResponse = true; continue;
      }
      if (call?.name === 'deposer_cv') { input = fco(call.callId, await attachCv(item, call.args)); continueResponse = true; continue; }
      if (call?.name === 'offre_lue') {
        const next = await onOffer(item, call);
        if (next === null) return; // arrêt sur l'étape « CV à revoir »
        input = fco(call.callId, next); continueResponse = true; continue;
      }
      const claim = String(call?.args?.message || call?.args?.raison || '') + ' ' + String(call?.args?.question || '');
      if (['action_requise', 'echec'].includes(call?.name) && item.cv?.depose && !item.cvUploadChallengeSent && /\bcv\b|curriculum|r[eé]sum[eé]/i.test(claim)) {
        item.cvUploadChallengeSent = true; store.save();
        event(item, 'info', 'Vérification demandée à l’agent avant de conclure que le CV manque.');
        input = fco(call.callId, `3abd a tenté de sélectionner le CV ${item.cv.depose.fichier} dans le formulaire (${item.cv.depose.verification === 'champ' ? 'nom confirmé dans le champ' : 'affichage du portail à confirmer'}). Observe à nouveau la page. Si elle montre un rejet, donne son message exact ; si le fichier apparaît, continue. Ne conclus pas à un échec sur la seule absence de confirmation de l'outil.`);
        continueResponse = true; continue;
      }
      // Questions déjà répondues dans « Mes réponses » : 3abd répond à la place de l'étudiant, sans arrêter le dossier.
      if (call?.name === 'action_requise' && call.args?.type === 'questions') {
        const questions = askedQuestions(call.args);
        if (questions.length && questions.every(q => q.connue)) {
          event(item, 'info', `L’agent a utilisé tes réponses enregistrées (${questions.map(q => q.libelle).join(', ')}).`);
          input = fco(call.callId, answersOutput(questions.map(q => ({ ...q, valeur: q.connue })))); continueResponse = true; continue;
        }
      }
      return handleCalls(item, result);
    }
    throw new Error("trop d'allers-retours avec l'agent");
  }

  // ——— Questions des formulaires et « Mes réponses » ———
  function askedQuestions(args = {}) {
    const seen = new Set();
    return (Array.isArray(args.questions) ? args.questions : []).map(cleanQuestion)
      .filter(q => !q.secret && !seen.has(q.cle) && seen.add(q.cle))
      .map(q => ({ ...q, connue: q.reutilisable ? answers?.get(q.cle)?.valeur || null : null }));
  }
  function answersOutput(list, note = '') {
    const lines = list.map(q => `- ${q.libelle} [${q.cle}] : ${q.valeur ? q.valeur : 'pas de réponse (laisse vide si le champ est facultatif ; sinon appelle action_requise)'}`);
    return `Réponses de l'étudiant :\n${lines.join('\n')}${note ? `\nPrécision de l'étudiant : ${note}` : ''}\nRemplis les champs correspondants sur la page réelle, puis continue la candidature avec les mêmes règles (aucun envoi, dossier_pret à la fin).`;
  }
  function answerQuestions(id, values = {}, { remember = {}, note = '' } = {}) {
    const item = store.get(id);
    if (!item || item.status !== 'action' || item.action?.type !== 'questions') return { error: "Ce dossier n'attend pas de réponses." };
    const list = (item.action.questions || []).map(q => ({ ...q, valeur: normalizeValue(q.type, values[q.cle]) }));
    const missing = list.filter(q => q.obligatoire && !q.valeur);
    if (missing.length) return { error: `Réponse manquante : ${missing.map(q => q.libelle).join(', ')}.` };
    const saved = [];
    for (const q of list) {
      if (!q.valeur || !q.reutilisable || remember[q.cle] === false || !answers) continue;
      try { answers.set({ cle: q.cle, libelle: q.libelle, type: q.type, options: q.options, valeur: q.valeur }, 'etudiant'); saved.push(q.libelle); } catch { /* réponse non retenue : elle part quand même à l'agent */ }
    }
    const callId = item.pendingCall?.name === 'action_requise' ? item.pendingCall.callId : null;
    item.action = null;
    setStatus(item, 'queued');
    event(item, 'info', `Réponses transmises. L’agent reprend.${saved.length ? ` Gardées pour tes prochaines candidatures : ${saved.join(', ')}.` : ''}`);
    const output = answersOutput(list, String(note || '').trim().slice(0, 1000));
    enqueue(id, async signal => { setStatus(item, 'running'); await agentStep(item, callId ? fco(callId, output) : output, signal, Boolean(callId)); });
    return { item };
  }

  async function portalTool(item, call, signal) {
    if (!mailbox || !portalAccounts || !browserFiles?.enabled) throw new Error('Connexion aux portails indisponible.');
    const pageUrl = call.args?.page_url;
    if (!/^https:\/\//i.test(pageUrl || '')) throw new Error('Adresse du portail invalide.');
    // La page change souvent d'URL après l'envoi du formulaire d'inscription.
    // Lire le mail lié au compte préparé ne pilote pas le navigateur ; l'URL exacte n'est requise
    // que pour les actions qui manipulent ou confirment l'état de la page.
    if (call.name !== 'verifier_email_portail' && !await browserFiles.hasPage(pageUrl)) throw new Error('La page du portail n’est plus ouverte.');
    const connected = mailbox.status();
    if (!connected.connected) throw new Error('Connecte Gmail dans 3abd avant cette inscription.');
    if (call.name === 'compte_portail') return portalAccounts.prepare(pageUrl, connected.email);
    const account = portalAccounts.forPage(pageUrl, connected.email);
    if (!account) throw new Error('Aucun compte préparé pour cette page et cette adresse Gmail.');
    if (call.name === 'mot_de_passe_portail') return browserFiles.fillPassword({ pageUrl, password: portalAccounts.password(account.id), index: call.args.index });
    if (call.name === 'statut_compte_portail') return portalAccounts.mark(account.id, call.args.statut);
    if (call.name === 'verifier_email_portail') {
      event(item, 'info', `Recherche du mail de confirmation de ${account.host}…`);
      for (let attempt = 0; attempt < 4; attempt++) {
        if (signal?.aborted) throw new Error('Travail interrompu.');
        const found = await mailbox.findVerification({ portalHost: account.host, since: account.createdAt });
        if (found.found) { event(item, 'info', `Mail de confirmation trouvé pour ${account.host}.`); return found; }
        if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 3000));
      }
      event(item, 'info', `Aucun mail de confirmation trouvé pour ${account.host}.`);
      return { found: false, message: 'Aucun e-mail de confirmation vérifié pour ce portail. Réessaie plus tard ou demande une action à l’étudiant.' };
    }
  }

  // ——— CV : choix, verdict, CV figé, dépôt ———
  async function onOffer(item, call) {
    item.offre = { ...call.args };
    item.pendingCall = { name: 'offre_lue', callId: call.callId };
    event(item, 'info', `Offre lue : ${call.args.intitule} · ${call.args.entreprise}.`);
    const cvs = cvService ? store.cvs().filter(cv => cv.fiche) : store.cvs();
    if (!cvs.length) {
      item.cv = { verdict: { statut: 'a_revoir', score: 0, raisons: ['Ta bibliothèque de CV est vide : ajoute un CV, fais-en générer un, ou continue sans CV.'], manquants: [] } };
      setStatus(item, 'cv'); event(item, 'info', 'CV à revoir : aucun CV dans la bibliothèque.');
      return null;
    }
    if (!cvService) {
      item.cv = { verdict: { statut: 'non_evalue', score: null, raisons: ['Évaluation automatique indisponible (modèle non configuré).'], manquants: [] } };
      return useCv(item, cvs[0].id, 'auto');
    }
    event(item, 'info', 'Choix du CV le plus adapté…');
    let verdict;
    try { verdict = await cvService.evaluate(item.offre, cvs); }
    catch (error) {
      item.cv = { verdict: { statut: 'a_revoir', score: null, raisons: [`Évaluation impossible : ${error.message}`], manquants: [] } };
      setStatus(item, 'cv'); event(item, 'error', `Évaluation du CV impossible : ${error.message}`);
      return null;
    }
    const chosen = store.cv(verdict.cv_id);
    item.cv = { cvId: chosen.id, nom: chosen.nom, verdict };
    if (verdict.statut === 'bon') { event(item, 'info', `CV retenu : « ${chosen.nom} » (${verdict.score}/100).`); return useCv(item, chosen.id, 'auto'); }
    setStatus(item, 'cv');
    event(item, 'info', `CV à revoir : « ${chosen.nom} » (${verdict.score}/100). L’agent attend ta décision.`);
    return null;
  }

  async function useCv(item, cvId, choix) {
    const cv = store.cv(cvId);
    if (!cv) throw new Error('CV introuvable');
    store.freezeCv(item.id, cvId);
    item.cv = { ...(item.cv || {}), cvId, nom: cv.nom, fiche: cv.fiche, fige: true, choix, figeLe: now() };
    if (browserFiles?.enabled) {
      const safe = cv.nom.normalize('NFD').replace(/[^\w -]/g, '').replace(/\s+/g, '-').slice(0, 40) || 'CV';
      try {
        item.cv.cheminNavigateur = await browserFiles.upload(`${safe}-${item.id.slice(0, 8)}.pdf`, readFileSync(store.frozenCvPath(item.id)));
      } catch (error) { event(item, 'error', `Copie du CV dans le navigateur impossible : ${error.message}`); }
    }
    store.save();
    return `CV retenu : « ${cv.nom} ». Quand le formulaire demande le CV, appelle deposer_cv : 3abd le joindra. Continue maintenant la candidature (formulaire, profil), sans rien envoyer.`;
  }

  const NO_CV = "Aucun CV ne sera joint pour ce dossier. Continue la candidature ; si le CV est obligatoire, appelle action_requise.";

  async function attachCv(item, args) {
    if (!item.cv?.fige) return NO_CV;
    if (!browserFiles?.enabled || !item.cv.cheminNavigateur) return "Le dépôt automatique n'est pas disponible. Appelle action_requise de type prise_de_main pour que l'étudiant dépose son CV.";
    try {
      const done = await browserFiles.attach({ path: item.cv.cheminNavigateur, pageUrl: live.get(item.id)?.capture?.url, hint: args?.libelle_champ });
      item.cv.depose = { fichier: done.name, le: now(), page: done.pageUrl, verification: done.verified ? 'champ' : 'page' };
      item.cvUploadChallengeSent = false;
      event(item, 'info', done.verified ? `CV sélectionné dans le champ : ${done.name}.` : `Sélection du CV effectuée : ${done.name}. Le portail a changé de champ ; son affichage reste à vérifier.`);
      store.save();
      return done.verified
        ? `Le fichier ${done.name} est sélectionné dans le champ CV. Observe la page pour vérifier que le portail le traite ou l'affiche, puis continue. Ne dis pas que le dépôt est impossible sans rejet visible.`
        : `Chrome a accepté la sélection du fichier ${done.name}, puis le portail a changé le champ avant la vérification. Observe la page : le dépôt peut déjà être en cours ou terminé. Ne conclus ni au succès final ni à l'échec sans indice visible.`;
    } catch (error) {
      if (error.code === 'FILE_SELECTION_UNCERTAIN') {
        item.cv.depose = { fichier: error.fileName, le: now(), page: error.pageUrl, verification: 'incertaine' };
        item.cvUploadChallengeSent = false;
        event(item, 'info', `Sélection du CV non confirmée par le navigateur : ${error.fileName}. Vérification du portail nécessaire.`);
        return `3abd a tenté de sélectionner ${error.fileName}, mais la réponse du navigateur ne permet pas de confirmer le résultat. Observe la page : si le fichier apparaît, continue ; si un rejet explicite apparaît, rapporte-le ; si aucun fichier n'apparaît, appelle action_requise pour que l'étudiant le joigne. Ne déclare pas un échec certain avant cette observation.`;
      }
      event(item, 'error', `Dépôt automatique du CV impossible : ${error.message}`);
      return `Le dépôt automatique a échoué (${error.message}). Appelle action_requise de type prise_de_main : l'étudiant déposera le fichier lui-même (il est dans le dossier /data/files du navigateur).`;
    }
  }

  // Décision de l'étudiant sur l'étape « CV à revoir ».
  function cvDecision(id, body) {
    const item = store.get(id);
    if (!item || item.status !== 'cv') return { error: "Ce dossier n'attend pas de décision sur le CV." };
    const callId = item.pendingCall?.callId;
    const resumeWith = (text, note) => {
      setStatus(item, 'queued'); event(item, 'info', note);
      enqueue(id, async signal => { setStatus(item, 'running'); await agentStep(item, fco(callId, text), signal); });
      return { item };
    };
    if (body.action === 'use') {
      if (!store.cv(body.cvId)) return { error: 'CV introuvable.' };
      item.cv = { ...(item.cv || {}), proposition: null };
      return (async () => resumeWith(await useCv(item, body.cvId, body.cvId === item.cv?.cvId ? 'envoyer_quand_meme' : 'choisi'), `CV choisi : « ${store.cv(body.cvId).nom} ». L’agent reprend.`))();
    }
    if (body.action === 'skip') { item.cv = { ...(item.cv || {}), fige: false, choix: 'sans_cv' }; return resumeWith(NO_CV, 'Tu continues sans CV. L’agent reprend.'); }
    if (body.action === 'reevaluate') {
      return (async () => {
        const next = await onOffer(item, { callId, args: item.offre });
        if (next !== null) return resumeWith(next, 'Le nouveau CV convient. L’agent reprend.');
        return { item };
      })();
    }
    if (body.action === 'generate') {
      if (!cvService) return { error: 'Génération indisponible (modèle non configuré).' };
      const verifiedCvs = store.cvs().filter(cv => cv.ficheValidee && cv.fiche?.faits?.length);
      if (!verifiedCvs.length) return { error: 'Vérifie d’abord la fiche et les faits d’au moins un CV dans « Mes CV ».' };
      // Le CV de référence donne le style (et la photo) de la nouvelle version : celui choisi pour l'offre, sinon un CV déposé.
      const styleCv = verifiedCvs.find(cv => cv.id === item.cv?.verdict?.cv_id && cv.origine === 'depose') || verifiedCvs.find(cv => cv.origine === 'depose') || verifiedCvs[0];
      if (item.cv?.generation === 'en_cours') return { error: 'Une génération est déjà en cours.' };
      const creditKey = `cv-adapte:${item.id}:${randomUUID()}`;
      try { credits?.reserve(creditKey, modelSettings ? quote('cv_write', modelSettings.forStage('cv_write')) : 20, `CV adapté à l’offre · ${modelSettings?.forStage('cv_write').model || 'anthropic/claude-sonnet-5-5'}`, 'cv-adapte'); }
      catch (error) { return { error: error.message, missing: error.missing }; }
      item.cv = { ...(item.cv || {}), generation: 'en_cours', erreurGeneration: null };
      event(item, 'info', 'Génération d’un CV adapté à l’offre…'); store.save(); notify(item);
      (async () => {
        try {
          const work = async () => {
            await ensureCvSource(styleCv);
            return cvService.generate({ offre: item.offre, cvs: verifiedCvs, verdict: item.cv?.verdict, instructions: String(body.instructions || '').slice(0, 800) });
          };
          const content = await (credits ? credits.run(creditKey, work) : work());
          const style = styleCv?.fiche?.style || null;
          // Sans choix explicite (case absente), la photo suit le CV d'origine : présente s'il en avait une.
          const wantPhoto = body.photoChoix ? Boolean(body.avecPhoto) : style?.photo !== false && Boolean(photoService?.state().presente);
          const photo = wantPhoto && photoService ? photoService.read(body.photoVariante === 'processed' ? 'processed' : 'original') : null;
          if (wantPhoto && !photo) throw new Error('Photo introuvable : ajoute-la dans « Mes CV » ou génère sans photo.');
          const cv = await addGeneratedCv(content, item.offre, photo, style);
          item.cv = { ...item.cv, generation: 'fini', proposition: { cvId: cv.id, nonInclus: content.non_inclus || [] } };
          credits?.capture(creditKey);
          event(item, 'info', `CV généré : « ${cv.nom} ». Aperçu disponible.`);
        } catch (error) {
          credits?.release(creditKey);
          item.cv = { ...item.cv, generation: 'erreur', erreurGeneration: error.message };
          event(item, 'error', `Génération impossible : ${error.message}`);
        }
        store.save(); notify(item);
      })();
      return { item };
    }
    return { error: 'Action inconnue.' };
  }

  // ——— Bibliothèque ———
  // Lecture du PDF d'origine : coordonnées exactes, couleur de fond et photo (gardée comme photo de l'étudiant
  // s'il n'en a pas encore). Faite à l'import, ou à la première génération pour les CV importés avant.
  async function applyCvSource(fiche, buffer) {
    const source = await readCvSource(buffer);
    if (fiche) {
      fiche.identite = fixIdentity(fiche.identite, source);
      if (fiche.style && source.background) {
        if (!fiche.style.couleur_laterale || fiche.style.couleur_laterale === fiche.style.couleur_fond) fiche.style.couleur_laterale = source.background;
        fiche.style.couleur_fond = source.background;
      }
      if (fiche.style && source.photo) fiche.style.photo = true;
      fiche.sourceLue = true;
    }
    if (source.photo && photoService && !photoService.state().presente) {
      try { await photoService.upload(source.photo); } catch { /* photo trop petite ou illisible : on l'ignore */ }
    }
    return source;
  }
  async function ensureCvSource(cv) {
    if (!cv || cv.origine !== 'depose' || cv.fiche?.sourceLue) return;
    let buffer; try { buffer = readFileSync(store.cvPath(cv.id)); } catch { return; }
    if (!cv.fiche.style && cvService.describeStyle) cv.fiche.style = await cvService.describeStyle(buffer.toString('base64'));
    await applyCvSource(cv.fiche, buffer);
    store.save();
  }
  async function addCvFromPdf(nom, buffer) {
    if (!buffer.subarray(0, 4).equals(Buffer.from('%PDF'))) throw new Error('Le fichier n’est pas un PDF.');
    if (buffer.length > 5 * 1024 * 1024) throw new Error('PDF trop lourd (5 Mo maximum).');
    const diagnostic = await inspectCvPdf(buffer);
    const fiche = cvService ? await cvService.describe(buffer.toString('base64')) : null;
    await applyCvSource(fiche, buffer);
    return store.addCv({ id: randomUUID(), nom: String(nom || fiche?.titre || 'Mon CV').slice(0, 80), origine: 'depose', ajouteLe: now(), taille: buffer.length, fiche, ficheValidee: false, diagnostic }, buffer);
  }
  async function addGeneratedCv(content, offre, photo = null, style = null) {
    const buffer = await renderPdf(content, offre?.langue === 'en' ? 'en' : 'fr', photo, style);
    const faits = [...(content.experiences || []).flatMap(e => [`${e.poste} — ${e.organisation} (${e.dates})`, ...(e.puces || [])]), ...(content.formations || []).flatMap(f => [`${f.intitule} — ${f.etablissement} (${f.dates})`, ...(f.details || [])])];
    const fiche = { titre: content.titre, resume: content.profil, postes_vises: [offre?.intitule].filter(Boolean), points_forts: [], competences: content.competences || [], langue: offre?.langue === 'en' ? 'en' : 'fr', niveau: '', longueur_pages: 1, faits, identite: { prenom_nom: content.nom, ...content.contact }, style, sourceLue: true };
    return store.addCv({ id: randomUUID(), nom: `${content.titre || 'CV adapté'} · ${offre?.entreprise || ''}`.trim().slice(0, 80), origine: 'genere', ajouteLe: now(), fiche, ficheValidee: false, contenu: content, avecPhoto: Boolean(photo), diagnostic: await inspectCvPdf(buffer) }, buffer);
  }
  async function addCvFromText(nom, text) {
    if (!cvService) throw new Error('Mise en forme indisponible (modèle non configuré).');
    const content = await cvService.fromText(text);
    const buffer = await renderPdf(content, 'fr');
    const fiche = await cvService.describe(buffer.toString('base64'));
    return store.addCv({ id: randomUUID(), nom: String(nom || content.titre || 'CV collé').slice(0, 80), origine: 'colle', ajouteLe: now(), fiche, ficheValidee: false, contenu: content, diagnostic: await inspectCvPdf(buffer) }, buffer);
  }

  async function handleCalls(item, result) {
    const call = result.calls.find(c => ['dossier_pret', 'action_requise', 'echec', 'envoi_effectue'].includes(c.name));
    if (!call) {
      item.pendingCall = null;
      item.action = { type: 'autre', message: result.text.trim().slice(-800) || "L'agent s'est arrêté sans indiquer la suite.", question: 'Que doit faire l’agent ?' };
      setStatus(item, 'action');
      event(item, 'info', "L'agent attend une indication pour continuer.");
      return;
    }
    item.pendingCall = { name: call.name, callId: call.callId };
    if (call.name === 'dossier_pret') {
      item.report = call.args;
      item.reportHash = hashReport(call.args);
      if (call.args.offre) item.offre = call.args.offre;
      await keepCapture(item, 'formulaire-rempli');
      settleNavigation(item, true);
      // Un dossier lancé avant l'activation doit suivre la règle actuelle quand
      // l'agent atteint l'envoi, même si son ancien état n'a pas autoSubmit.
      if (autoSubmit) {
        item.autoSubmit = true;
        if (queueSubmission(item, 'lancement')) return;
      }
      setStatus(item, 'review');
      event(item, 'info', 'Formulaire rempli. Dossier prêt à relire, rien n’a été envoyé.');
    } else if (call.name === 'action_requise') {
      item.action = call.args;
      if (call.args.type === 'questions') {
        const questions = askedQuestions(call.args).map(({ connue, secret, ...q }) => ({ ...q, ...(connue ? { valeur: connue } : {}) }));
        item.action = questions.length ? { ...call.args, questions } : { ...call.args, type: 'question', questions: undefined };
      }
      if (call.args.raison_connexion === 'google_reconnexion') saveGoogleSession({ ready: false });
      await keepCapture(item, 'action-requise');
      setStatus(item, 'action');
      event(item, 'info', `Action requise : ${call.args.message}`);
    } else if (call.name === 'echec') {
      settleNavigation(item, false);
      item.result = { statut: 'echec', raison: call.args.raison };
      setStatus(item, 'failed');
      event(item, 'error', `Candidature impossible : ${call.args.raison}`);
    } else if (call.name === 'envoi_effectue') {
      await finishSubmit(item, call.args);
    }
  }

  async function runFill(item, signal) {
    setStatus(item, 'running');
    event(item, 'info', "L'agent ouvre l'offre.");
    await agentStep(item, fillPrompt(item, typeof profile === "function" ? profile() : profile, { gmailEmail: mailbox?.status().connected ? mailbox.status().email : null, googleReady: googleSession().ready, answers: answers?.forPrompt() || [] }), signal);
  }

  async function finishSubmit(item, args) {
    await keepCapture(item, 'apres-envoi');
    const confirmed = args.statut === 'confirme' && String(args.confirmation || '').trim().length > 0;
    item.result = { statut: confirmed ? 'confirme' : 'incertain', confirmation: args.confirmation || '', reference: args.reference || '', at: now() };
    setStatus(item, confirmed ? 'confirmed' : 'uncertain');
    event(item, confirmed ? 'info' : 'error', confirmed ? 'Candidature confirmée par le portail.' : "Envoi incertain : aucune confirmation claire. Aucune nouvelle tentative automatique.");
  }

  function answer(id, text) {
    const item = store.get(id);
    if (!item || item.status !== 'action') return { error: "Ce dossier n'attend pas de réponse." };
    const reply = String(text || '').trim();
    if (!reply) return { error: 'Réponse vide.' };
    const callId = item.pendingCall?.callId;
    item.action = null;
    setStatus(item, 'queued');
    event(item, 'info', 'Réponse transmise. L’agent reprend.');
    const input = callId ? [{ type: 'function_call_output', call_id: callId, output: `Réponse de l'étudiant : ${reply}` }] : reply;
    enqueue(id, async signal => { setStatus(item, 'running'); await agentStep(item, input, signal); });
    return { item };
  }


  // ——— Prise de main : l'étudiant pilote lui-même le navigateur de l'agent ———
  // Les gestes vont directement au navigateur via /tools/invoke : aucun modèle ne les voit.
  const VIEWPORT = { width: 1280, height: 800 };
  const CONTROLLABLE = new Set(['running', 'queued', 'paused', 'action', 'review', 'interrupted', 'failed', 'cv']);

  async function enterControl(item) {
    item.controlFrom = item.status === 'action' ? 'action' : item.status;
    setStatus(item, 'control');
    event(item, 'info', 'Tu as la main sur le navigateur. L’agent est en pause.');
    if (resizeOnControl) { try { await gateway.resize(VIEWPORT.width, VIEWPORT.height); } catch (error) { log(`[3abd] redimensionnement : ${error.message}`); } }
    await refreshCapture(item.id);
  }

  function takeControl(id) {
    const item = store.get(id);
    if (!item) return { error: 'Dossier introuvable.' };
    if (item.status === 'control') return { item };
    if (!CONTROLLABLE.has(item.status)) return { error: 'Impossible de prendre la main sur ce dossier maintenant.' };
    if (item.submitAttempted) return { error: 'Un envoi a déjà été tenté pour ce dossier.' };
    const other = inControl();
    if (other) return { error: 'Tu as déjà la main sur un autre dossier. Rends-la d’abord.' };
    if (lane.controlActive()) return { error: 'Le navigateur de l’agent est utilisé en ce moment. Réessaie dans quelques minutes.' };
    if (mine(id) && item.status === 'running') {
      lane.running.takeover = true;
      lane.running.controller.abort();
      event(item, 'info', 'Prise de main demandée : l’agent s’arrête…');
      return { item };
    }
    if (lane.running && !mine(id)) return { error: 'L’agent travaille sur un autre dossier. Attends qu’il termine ou arrête-le.' };
    const waiting = queuedIndex(id);
    if (waiting >= 0) lane.queue.splice(waiting, 1);
    if (item.status === 'review') {
      // Le formulaire peut changer : la relecture devra être refaite après.
      item.reportHash = null;
      event(item, 'info', 'Le dossier à relire est suspendu : l’agent vérifiera le formulaire quand tu lui rendras la main.');
    }
    enterControl(item);
    return { item };
  }

  async function controlAction(id, body) {
    const item = store.get(id);
    if (!item || item.status !== 'control') return { error: 'Tu n’as pas la main sur ce dossier.' };
    try {
      if (body.op === 'click') {
        const fx = Number(body.fx); const fy = Number(body.fy);
        if (!(fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1)) return { error: 'Position de clic invalide.' };
        await gateway.clickAt(fx * VIEWPORT.width, fy * VIEWPORT.height);
      } else if (body.op === 'key') {
        const allowed = new Set(['Enter', 'Tab', 'Shift+Tab', 'Backspace', 'Escape', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Space']);
        if (!allowed.has(body.key)) return { error: 'Touche non prise en charge.' };
        await gateway.press(body.key);
      } else if (body.op === 'text') {
        const text = String(body.text ?? '');
        if (!text || text.length > 500) return { error: 'Texte vide ou trop long.' };
        await gateway.typeText(text);
        // Ne jamais journaliser le texte : ce peut être un mot de passe.
      } else return { error: 'Action inconnue.' };
    } catch (error) {
      return { error: `Le navigateur n’a pas accepté l’action (${error.message}).` };
    }
    await new Promise(resolve => setTimeout(resolve, 350));
    await refreshCapture(id);
    return { item };
  }

  function releaseControl(id, note) {
    const item = store.get(id);
    if (!item || item.status !== 'control') return { error: 'Tu n’as pas la main sur ce dossier.' };
    const message = String(note || '').trim().slice(0, 500);
    const callId = item.pendingCall?.callId;
    const answerPending = item.controlFrom === 'action' && item.pendingCall?.name === 'action_requise' && callId;
    item.action = null;
    setStatus(item, 'queued');
    event(item, 'info', `Tu as rendu la main à l’agent.${message ? ` Ton message : « ${message} »` : ''}`);
    const input = answerPending ? [{ type: 'function_call_output', call_id: callId, output: releasePrompt(message) }] : releasePrompt(message);
    enqueue(id, async signal => { setStatus(item, 'running'); await agentStep(item, input, signal, Boolean(answerPending)); });
    pump();
    return { item };
  }

  let checkingBasicConsent = false;
  async function resumeBasicGoogleConsent() {
    const pending = store.all().filter(item => item.status === 'action' && !item.submitAttempted
      && item.action?.type === 'prise_de_main' && item.action.message?.startsWith('Google demande ton accord pour connecter le portail.'));
    if (pending.length !== 1 || checkingBasicConsent || lane.busy || lane.controlActive() || typeof browserFiles?.basicGoogleConsent !== 'function') return false;
    checkingBasicConsent = true;
    try {
      if (!(await browserFiles.basicGoogleConsent())) return false;
      const item = pending[0];
      if (item.status !== 'action') return false;
      const callId = item.pendingCall?.name === 'action_requise' ? item.pendingCall.callId : null;
      const instruction = 'Observe la page Google actuelle. Si les seuls accès demandés sont le nom, la photo de profil et l’adresse e-mail, clique sur « Continuer », puis observe le résultat et poursuis la candidature. Si un autre accès ou un code est demandé, appelle action_requise.';
      item.action = null; item.pendingCall = null;
      setStatus(item, 'queued');
      event(item, 'info', 'Connexion Google limitée au profil : l’agent reprend automatiquement.');
      enqueue(item.id, async signal => { setStatus(item, 'running'); await agentStep(item, callId ? fco(callId, instruction) : instruction, signal, Boolean(callId)); });
      return true;
    } catch { return false; }
    finally { checkingBasicConsent = false; }
  }

  // Pendant une prise de main, l'image du navigateur se rafraîchit aussi.
  // Étapes faites par l'étudiant dans son navigateur (CAPTCHA, connexion, vérification) : dès que la page
  // change et reste stable, l'agent reprend seul, sans attendre « Rendre la main ».
  const HUMAN_STEPS = new Set(['captcha', 'prise_de_main', 'verification', 'compte']);
  const watched = new Map(); // id -> { baseline, last, stable }
  const AUTO_RESUME = "La page du navigateur a changé depuis ta demande : l'étudiant a sans doute fait l'étape demandée. Observe la page actuelle. Si l'étape est franchie, continue la candidature là où tu en étais. Sinon, appelle de nouveau action_requise en disant précisément ce qui manque. Pour un CAPTCHA, utilise seulement les contrôles visibles, sans contournement technique.";
  let watching = false;
  const humanTimer = setInterval(async () => {
    if (watching || !browserFiles?.enabled || !browserFiles.pagesSignature) return;
    const waiting = store.all().filter(item => item.status === 'action' && HUMAN_STEPS.has(item.action?.type));
    for (const id of watched.keys()) if (!waiting.some(item => item.id === id)) watched.delete(id);
    if (!waiting.length || lane.busy) return;
    watching = true;
    try {
      const signature = await browserFiles.pagesSignature();
      if (signature === null) return;
      for (const item of waiting) {
        const state = watched.get(item.id);
        if (!state) { watched.set(item.id, { baseline: signature, last: signature, stable: 0 }); continue; }
        state.stable = signature === state.last ? state.stable + 1 : 0;
        state.last = signature;
        if (signature !== state.baseline && state.stable >= 1) { watched.delete(item.id); autoResume(item); }
      }
    } catch { /* machine en veille ou navigateur occupé : on réessaie au prochain passage */ }
    finally { watching = false; }
  }, Number(process.env.HUMAN_STEP_POLL_MS || 5000));
  humanTimer.unref?.();
  function autoResume(item) {
    if (item.status !== 'action') return;
    const callId = item.pendingCall?.callId;
    const answerPending = item.pendingCall?.name === 'action_requise' && callId;
    item.action = null;
    setStatus(item, 'queued');
    event(item, 'info', 'La page a changé dans ton navigateur : l’agent reprend.');
    enqueue(item.id, async signal => { setStatus(item, 'running'); await agentStep(item, answerPending ? fco(callId, AUTO_RESUME) : AUTO_RESUME, signal, Boolean(answerPending)); });
  }

  const controlTimer = setInterval(() => { const item = inControl(); if (item && !lane.busy) refreshCapture(item.id); }, captureEveryMs);
  controlTimer.unref?.();

  function relaunch(id) {
    const item = store.get(id);
    if (!item || !['interrupted', 'failed', 'paused'].includes(item.status)) return { error: 'Ce dossier ne peut pas être relancé.' };
    if (item.submitAttempted) return { error: 'Un envoi a déjà été tenté pour ce dossier : pas de relance automatique.' };
    settleNavigation(item, false);
    item.modelChoiceBrowser = null;
    try { reserveNavigation(item); } catch (error) { return { error: error.message, missing: error.missing }; }
    item.creditBudgetReached = false;
    item.pauseReason = null;
    item.responseId = null; item.pendingCall = null; item.report = null; item.result = null; item.cv = null;
    item.session = `${item.id}-${Date.now()}`; // nouvelle session : l'agent repart de zéro
    setStatus(item, 'queued');
    event(item, 'info', 'Dossier relancé depuis le début.');
    enqueue(id, signal => runFill(item, signal));
    return { item };
  }

  function queueSubmission(item, source) {
    if (item.submitAttempted || !item.reportHash || !item.pendingCall?.callId) return false;
    item.submitAttempted = true;
    item.approval = { at: now(), reportHash: item.reportHash, source };
    setStatus(item, 'sending');
    event(item, 'info', source === 'lancement' ? 'Formulaire rempli. Envoi automatique autorisé par le lancement de cette offre.' : 'Dossier validé. L’agent clique une seule fois sur l’envoi.');
    const callId = item.pendingCall.callId;
    enqueue(item.id, async () => {
      // Pas de signal d'arrêt pendant l'envoi : couper au milieu laisserait un clic incertain.
      const result = await turn(item, [{ type: 'function_call_output', call_id: callId, output: SUBMIT_ORDER }]);
      const done = result.calls.find(c => c.name === 'envoi_effectue');
      if (done) return finishSubmit(item, done.args);
      return finishSubmit(item, { statut: 'incertain', confirmation: '' });
    });
    return true;
  }

  function approve(id, reportHash) {
    const item = store.get(id);
    if (!item || item.status !== 'review') return { error: "Ce dossier n'est pas à valider." };
    if (item.submitAttempted) return { error: 'Envoi déjà tenté : pas de second envoi.' };
    if (!reportHash || reportHash !== item.reportHash) return { error: 'Le dossier a changé depuis ton affichage. Relis-le avant de valider.' };
    if (!queueSubmission(item, 'validation')) return { error: 'Le dossier ne peut pas être envoyé : étape finale introuvable.' };
    return { item };
  }

  function resumePendingSubmissions() {
    if (!autoSubmit) return 0;
    let count = 0;
    for (const item of store.all()) {
      if (item.status !== 'review' || item.submitAttempted || !item.reportHash || !item.pendingCall?.callId) continue;
      const updated = Date.parse(item.updatedAt || '');
      if (!Number.isFinite(updated) || Date.now() - updated > 24 * 60 * 60_000) continue;
      if (item.createdBy === 'agent') continue; // lancé par l'agent conseiller : jamais d'envoi sans le clic de l'étudiant
      item.autoSubmit = true;
      if (queueSubmission(item, 'lancement')) count++;
    }
    return count;
  }

  return {
    create, answer, answerQuestions, approve, relaunch, stop, cancel, resume, takeControl, controlAction, releaseControl, resumeBasicGoogleConsent, resumePendingSubmissions,
    cvDecision, addCvFromPdf, addCvFromText, notifyAll: () => { for (const listener of listeners) listener('cvs'); },
    capture: id => live.get(id)?.capture || null,
    // Capture à la demande (page ouverte, agent à l'arrêt), au plus une toutes les 2 secondes.
    async captureNow(id) {
      const cached = live.get(id)?.capture;
      if (cached && Date.now() - Date.parse(cached.at) < 2000) return cached;
      await refreshCapture(id);
      return live.get(id)?.capture || null;
    },
    captureError: () => gateway.screenshotError?.() || null,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    isBusy: () => lane.busy, queueLength: () => lane.queue.length, ACTIVE,
    // Fermeture d'un espace (compte supprimé) : retire ses travaux en attente de la file commune.
    dispose() { lane.queue = lane.queue.filter(entry => entry.owner !== me); lane.members.delete(me); clearInterval(controlTimer); clearInterval(humanTimer); listeners.clear(); },
  };
}
