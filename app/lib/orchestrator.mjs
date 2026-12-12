// Orchestration des dossiers : un seul agent navigateur, donc une seule exécution à la fois.
// Règles clés : l'envoi n'a lieu qu'après validation, une seule fois ; sans preuve, « envoi incertain ».
import { randomUUID, createHash } from 'node:crypto';
import { INSTRUCTIONS, TOOLS, fillPrompt, SUBMIT_ORDER, releasePrompt } from './agent-contract.mjs';
import { canonicalUrl } from './store.mjs';

const ACTIVE = new Set(['running', 'sending']);

export function createOrchestrator({ store, gateway, profile, captureEveryMs = 4000, resizeOnControl = true, log = console.log }) {
  const listeners = new Set();
  const live = new Map(); // id -> { capture, narration }
  const queue = [];
  let busy = false;

  const now = () => new Date().toISOString();
  function notify(item) { for (const listener of listeners) listener(item.id); }
  function event(item, kind, text) {
    item.events.push({ at: now(), kind, text: String(text).slice(0, 500) });
    if (item.events.length > 300) item.events.splice(0, item.events.length - 300);
    store.save(); notify(item);
  }
  function setStatus(item, status) { item.status = status; item.updatedAt = now(); store.save(); notify(item); }
  function hashReport(report) { return createHash('sha256').update(JSON.stringify(report)).digest('hex').slice(0, 16); }

  // Au démarrage : une exécution coupée n'est jamais relancée automatiquement.
  for (const item of store.all()) {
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
  }
  store.save();

  function create(url) {
    const canonical = canonicalUrl(url);
    const existing = store.findByUrl(canonical);
    if (existing) return { item: existing, existed: true };
    const item = store.add({
      id: randomUUID(), url, canonicalUrl: canonical, createdAt: now(), updatedAt: now(),
      status: 'queued', offre: null, events: [], responseId: null, pendingCall: null,
      report: null, action: null, result: null, captures: [], submitAttempted: false,
    });
    event(item, 'info', 'Dossier créé. En attente de l’agent.');
    enqueue(item.id, signal => runFill(item, signal));
    return { item, existed: false };
  }

  let running = null; // { id, controller, stoppedByUser }

  function enqueue(id, job) { queue.push({ id, job }); pump(); }
  const inControl = () => store.all().find(item => item.status === 'control') || null;
  async function pump() {
    if (busy || !queue.length || inControl()) return; // un seul navigateur : on attend que l'étudiant rende la main
    busy = true;
    const { id, job } = queue.shift();
    running = { id, controller: new AbortController(), stoppedByUser: false, takeover: false };
    const timer = setInterval(() => refreshCapture(id), captureEveryMs);
    try { await job(running.controller.signal); } catch (error) {
      const item = store.get(id);
      log(`[3abd] dossier ${id} : ${error.message}`);
      if (running.takeover && item && item.status !== 'sending') {
        await enterControl(item);
      } else if (running.stoppedByUser && item && item.status !== 'sending') {
        setStatus(item, 'paused');
        event(item, 'info', "Agent arrêté à ta demande. Rien n'a été envoyé. Tu peux reprendre ou recommencer.");
      } else if (item && item.status === 'sending') {
        item.result = { statut: 'incertain', confirmation: '', note: "Erreur pendant l'envoi : impossible de savoir si le clic a abouti." };
        setStatus(item, 'uncertain');
        event(item, 'error', 'Envoi incertain : erreur pendant l’envoi. Aucune nouvelle tentative automatique.');
      } else if (item) {
        setStatus(item, 'interrupted');
        event(item, 'error', `L'agent s'est arrêté sur une erreur : ${error.message}`);
      }
    } finally {
      clearInterval(timer);
      running = null;
      await refreshCapture(id);
      busy = false;
      pump();
    }
  }

  // Arrêter : coupe la connexion du tour en cours, ce qui interrompt l'agent côté OpenClaw.
  // Pendant l'envoi, on n'arrête pas : le clic a peut-être déjà eu lieu.
  function stop(id) {
    const item = store.get(id);
    if (!item) return { error: 'Dossier introuvable.' };
    if (item.status === 'sending') return { error: "L'envoi est en cours : il ne peut plus être arrêté sans risque." };
    const waiting = queue.findIndex(entry => entry.id === id);
    if (waiting >= 0) {
      queue.splice(waiting, 1);
      setStatus(item, 'paused');
      event(item, 'info', "Agent arrêté à ta demande avant de démarrer. Rien n'a été envoyé.");
      return { item };
    }
    if (running?.id === id && item.status === 'running') {
      running.stoppedByUser = true;
      running.controller.abort();
      event(item, 'info', 'Arrêt demandé…');
      return { item };
    }
    return { error: "L'agent ne travaille pas sur ce dossier en ce moment." };
  }

  const RESUME = "Reprends là où tu t'es arrêté. Observe d'abord la page actuelle (snapshot), puis continue le remplissage avec le profil, une action à la fois. Mêmes règles : aucun envoi, appelle dossier_pret à la fin.";

  function resume(id) {
    const item = store.get(id);
    if (!item || item.status !== 'paused') return { error: "Ce dossier n'est pas en pause." };
    if (item.submitAttempted) return { error: 'Un envoi a déjà été tenté pour ce dossier.' };
    setStatus(item, 'queued');
    event(item, 'info', 'Reprise demandée.');
    // Reprise dans la même session (même « user ») : l'agent garde son historique et son onglet.
    enqueue(id, async signal => { setStatus(item, 'running'); await handleCalls(item, await turn(item, RESUME, signal, false)); });
    return { item };
  }

  let captureInFlight = false;
  let captureFailures = 0;
  async function refreshCapture(id) {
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

  async function turn(item, input, signal, continueResponse = true) {
    let pending = '';
    const result = await gateway.runTurn({
      user: `3abd:${item.session || item.id}`, instructions: INSTRUCTIONS, tools: TOOLS, input, signal,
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
      setStatus(item, 'review');
      event(item, 'info', 'Formulaire rempli. Dossier prêt à relire, rien n’a été envoyé.');
    } else if (call.name === 'action_requise') {
      item.action = call.args;
      await keepCapture(item, 'action-requise');
      setStatus(item, 'action');
      event(item, 'info', `Action requise : ${call.args.message}`);
    } else if (call.name === 'echec') {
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
    const result = await turn(item, fillPrompt(item, profile), signal);
    await handleCalls(item, result);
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
    enqueue(id, async signal => { setStatus(item, 'running'); await handleCalls(item, await turn(item, input, signal)); });
    return { item };
  }


  // ——— Prise de main : l'étudiant pilote lui-même le navigateur de l'agent ———
  // Les gestes vont directement au navigateur via /tools/invoke : aucun modèle ne les voit.
  const VIEWPORT = { width: 1280, height: 800 };
  const CONTROLLABLE = new Set(['running', 'queued', 'paused', 'action', 'review', 'interrupted', 'failed']);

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
    if (running?.id === id && item.status === 'running') {
      running.takeover = true;
      running.controller.abort();
      event(item, 'info', 'Prise de main demandée : l’agent s’arrête…');
      return { item };
    }
    if (running && running.id !== id) return { error: 'L’agent travaille sur un autre dossier. Attends qu’il termine ou arrête-le.' };
    const waiting = queue.findIndex(entry => entry.id === id);
    if (waiting >= 0) queue.splice(waiting, 1);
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
    enqueue(id, async signal => { setStatus(item, 'running'); await handleCalls(item, await turn(item, input, signal, Boolean(answerPending))); });
    pump();
    return { item };
  }

  // Pendant une prise de main, l'image du navigateur se rafraîchit aussi.
  setInterval(() => { const item = inControl(); if (item && !busy) refreshCapture(item.id); }, captureEveryMs);

  function relaunch(id) {
    const item = store.get(id);
    if (!item || !['interrupted', 'failed', 'paused'].includes(item.status)) return { error: 'Ce dossier ne peut pas être relancé.' };
    if (item.submitAttempted) return { error: 'Un envoi a déjà été tenté pour ce dossier : pas de relance automatique.' };
    item.responseId = null; item.pendingCall = null; item.report = null; item.result = null;
    item.session = `${item.id}-${Date.now()}`; // nouvelle session : l'agent repart de zéro
    setStatus(item, 'queued');
    event(item, 'info', 'Dossier relancé depuis le début.');
    enqueue(id, signal => runFill(item, signal));
    return { item };
  }

  function approve(id, reportHash) {
    const item = store.get(id);
    if (!item || item.status !== 'review') return { error: "Ce dossier n'est pas à valider." };
    if (item.submitAttempted) return { error: 'Envoi déjà tenté : pas de second envoi.' };
    if (!reportHash || reportHash !== item.reportHash) return { error: 'Le dossier a changé depuis ton affichage. Relis-le avant de valider.' };
    item.submitAttempted = true;
    item.approval = { at: now(), reportHash };
    setStatus(item, 'sending');
    event(item, 'info', 'Dossier validé. L’agent clique une seule fois sur l’envoi.');
    const callId = item.pendingCall?.callId;
    enqueue(id, async () => {
      // Pas de signal d'arrêt pendant l'envoi : couper au milieu laisserait un clic incertain.
      const result = await turn(item, [{ type: 'function_call_output', call_id: callId, output: SUBMIT_ORDER }]);
      const done = result.calls.find(c => c.name === 'envoi_effectue');
      if (done) return finishSubmit(item, done.args);
      return finishSubmit(item, { statut: 'incertain', confirmation: '' });
    });
    return { item };
  }

  return {
    create, answer, approve, relaunch, stop, resume, takeControl, controlAction, releaseControl,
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
    isBusy: () => busy, queueLength: () => queue.length, ACTIVE,
  };
}
