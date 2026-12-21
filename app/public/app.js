import { renderAuth, renderAccount, renderSetup, profileFromForm, renderSearchProfile, renderAnswers, answerInput } from './account.js';
import { mountAdvisor } from './advisor-widget.js';

const appRoot = document.getElementById('app');
// Compte connecté (adresse, accès à l'agent, étapes de démarrage) et écran d'authentification affiché.
let me = null;
let csrf = '';
let authScreen = null;
let authState = { error: '', notice: '', email: '' };
let authToken = null;
let profileData = null;
let offersData = null; let pistesData = null; let offersFilter = 'nouvelle';
let searchProfile = null; let searchHistory = null; let showSearchHistory = false; let myAnswers = null; let autoVeille = null;
const runTool = (name, input = {}) => api(`/api/tools/${name}`, { method: 'POST', body: { input } });
let machine = null; // état de la machine personnelle (navigateur + agent) de l'étudiant
let mailboxData = null; let portalAccounts = [];
let machinePoll = null;
let view = 'new';
let currentId = null;
let current = null;
let list = [];
let formError = '';
let flash = '';
let vnc = false; // bureau distant noVNC disponible
let cvs = [];
let cvAvailable = false;
let editingCv = null;
let photo = { presente: false, fondRetire: false };
let photoVersion = Date.now();
let credits = null;
let modelsData = null;
let lettersData = { examples: [], letters: [], prompt: null, promptVersions: [], modelAvailable: false };
let selectedLetterId = null;
let historicalPrompt = null;
let letterOfferId = '';

const STATUS = {
  queued: ['En attente', 'pill-progress'], running: ['L’agent travaille', 'pill-progress'], action: ['Action requise', 'pill-action'],
  review: ['À relire', 'pill-review'], sending: ['Envoi en cours', 'pill-progress'], confirmed: ['Confirmé', 'pill-confirm'],
  uncertain: ['Envoi incertain', 'pill-uncertain'], failed: ['Impossible', 'pill-failed'], interrupted: ['Interrompu', 'pill-failed'],
  paused: ['Arrêté', 'pill-action'], control: ['Tu as la main', 'pill-review'], cv: ['CV à revoir', 'pill-action'],
};
const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pill = item => `<span class="pill ${STATUS[item.status]?.[1] || 'pill-progress'}">${STATUS[item.status]?.[0] || item.status}</span>`;
const host = url => { try { return new URL(url).hostname; } catch { return url; } };
const title = item => item.offre?.intitule || host(item.url);
const company = item => item.offre?.entreprise || 'Entreprise en cours de lecture';
const hhmm = iso => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const heading = (kicker, h, lead) => `<div class="page-heading"><p class="eyebrow">${safe(kicker)}</p><h1 class="page-title">${safe(h)}</h1>${lead ? `<p class="lead">${safe(lead)}</p>` : ''}</div>`;
const back = () => `<button type="button" class="back-link" data-nav="applications">← Mes candidatures</button>`;

// ——— Retour visuel : barre de chargement, messages, boutons occupés ———
let pendingRequests = 0;
function setLoading(delta) {
  pendingRequests = Math.max(0, pendingRequests + delta);
  document.body.classList.toggle('is-loading', pendingRequests > 0);
}
async function api(path, options = {}) {
  const silent = Boolean(options.silent);
  if (!silent) setLoading(1);
  try {
    let response;
    try {
      response = await fetch(path, { headers: { 'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) }, ...options, body: options.body ? JSON.stringify(options.body) : undefined, signal: options.signal || AbortSignal.timeout(options.timeout || 60000) });
    } catch (error) {
      throw new Error(error.name === 'TimeoutError' ? 'Le serveur met trop de temps à répondre. Réessaie.' : 'Connexion impossible. Vérifie ta connexion internet.');
    }
    if (response.status === 401 && !options.auth) { me = null; csrf = ''; showAuth('login'); throw new Error('login'); }
    const data = await response.json().catch(() => ({}));
    if (response.status === 403 && data.code === 'EMAIL_NOT_VERIFIED') { showAuth('pending'); throw new Error('login'); }
    if (!response.ok) throw Object.assign(new Error(data.error || 'Une erreur est survenue.'), { status: response.status });
    return data;
  } finally { if (!silent) setLoading(-1); }
}

function toast(message, kind = 'success', duration = 4200) {
  let stack = document.getElementById('toasts');
  if (!stack) { stack = Object.assign(document.createElement('div'), { id: 'toasts', className: 'toast-stack' }); stack.setAttribute('aria-live', 'polite'); document.body.append(stack); }
  const icon = { success: '✓', error: '!', info: 'i' }[kind] || 'i';
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`; el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.innerHTML = `<span class="toast-icon">${icon}</span><span class="toast-text">${safe(message)}</span><button class="toast-close" aria-label="Fermer">×</button>`;
  const close = () => { el.classList.add('toast-out'); setTimeout(() => el.remove(), 250); };
  el.querySelector('.toast-close').onclick = close;
  stack.append(el);
  requestAnimationFrame(() => el.classList.add('toast-in'));
  setTimeout(close, kind === 'error' ? duration + 3000 : duration);
}

// Met un bouton en état « en cours » ; renvoie la fonction qui le rétablit.
function busy(button, label) {
  if (!button) return () => {};
  const html = button.innerHTML;
  button.disabled = true; button.classList.add('is-busy'); button.setAttribute('aria-busy', 'true');
  button.innerHTML = `<span class="spinner"></span> ${safe(label || button.textContent.trim())}`;
  return () => { if (!button.isConnected) return; button.disabled = false; button.classList.remove('is-busy'); button.removeAttribute('aria-busy'); button.innerHTML = html; };
}
const fail = error => { if (error?.message !== 'login') toast(error.message, 'error'); };

async function refreshList() { list = await api('/api/applications', { silent: true }); }
async function refreshCredits() { credits = await api('/api/credits', { silent: true }); updateCreditBadge(); }
function updateCreditBadge() {
  const badge = document.getElementById('credit-balance');
  if (badge) { badge.textContent = credits ? `${credits.available} crédits` : 'Mes crédits'; badge.title = credits ? `${credits.balance} au total · ${credits.reserved} réservés pour des travaux en cours` : 'Voir mes crédits'; }
}
const creditLabel = n => n ? `${n} crédit${n > 1 ? 's' : ''}` : 'Gratuit';
async function refreshCurrent() { if (currentId) current = await api(`/api/applications/${currentId}`, { silent: true }); }
async function refreshHealth() {
  try {
    const h = await api('/api/health', { silent: true });
    const el = document.getElementById('health');
    const label = h.gateway.ok ? (h.busy ? 'Agent au travail' : 'Agent connecté')
      : !me?.user.agentEnabled ? 'Agent pas encore ouvert'
      : h.gateway.sleeping ? 'Machine en veille'
      : ['creating', 'starting'].includes(h.machine?.status) ? 'Machine en préparation'
      : h.machine?.status === 'error' ? 'Machine en erreur'
      : !h.machine || h.machine.status === 'none' ? 'Machine pas encore créée'
      : 'Agent indisponible';
    el.innerHTML = `<span class="health-dot ${h.gateway.ok ? 'ok' : h.gateway.sleeping || !me?.user.agentEnabled ? '' : 'ko'}"></span><span>${label}</span>`;
    el.title = h.gateway.ok ? '' : h.gateway.reason;
  } catch { /* géré par api() */ }
}

function showAuth(screen, state = {}) {
  authScreen = screen; authState = { error: '', notice: '', email: authState.email, ...state };
  render();
}
function render() {
  document.body.classList.toggle('auth-mode', Boolean(authScreen));
  if (authScreen) { appRoot.innerHTML = renderAuth(authScreen, { ...authState, me }); return; }
  updateIdentity();
  if (view === 'new') appRoot.innerHTML = renderNew();
  else if (view === 'offers') appRoot.innerHTML = offersData ? renderOffers() : skeleton();
  else if (view === 'machine') appRoot.innerHTML = renderMachine();
  else if (view === 'mailbox') appRoot.innerHTML = renderMailbox();
  else if (view === 'account') appRoot.innerHTML = profileData ? renderAccount(me, profileData, renderAnswers(myAnswers) + renderSearchProfile(searchProfile, searchHistory, showSearchHistory, autoVeille)) : skeleton();
  else if (view === 'applications') appRoot.innerHTML = renderList('MES CANDIDATURES', 'Tous tes dossiers, au même endroit.', list);
  else if (view === 'review-list') appRoot.innerHTML = renderList('À RELIRE', 'Ta décision est attendue.', list.filter(i => ['review', 'action', 'cv'].includes(i.status)));
  else if (view === 'cvs') appRoot.innerHTML = renderCvs();
  else if (view === 'credits') appRoot.innerHTML = renderCredits();
  else if (view === 'models') appRoot.innerHTML = renderModels();
  else if (view === 'letters') appRoot.innerHTML = renderLetters();
  else if (view === 'application' && current) { appRoot.innerHTML = renderApplication(current); loadLiveShot(); }
  const attention = list.find(item => item.status === 'action');
  if (attention && !(view === 'application' && currentId === attention.id)) {
    appRoot.insertAdjacentHTML('afterbegin', `<div class="alert alert-error attention-banner" role="alert"><strong>Action nécessaire pour continuer</strong><span>${safe(attention.action?.message || 'L’agent attend ton intervention.')}</span><button class="btn btn-primary" data-open="${safe(attention.id)}">Voir le dossier →</button></div>`);
  }
  document.querySelectorAll('[data-nav]').forEach(b => b.classList.toggle('active', b.dataset.nav === view));
  const count = list.filter(i => ['review', 'action', 'cv'].includes(i.status)).length;
  const badge = document.getElementById('review-count');
  if (badge) { badge.textContent = String(count); badge.hidden = count === 0; }
  updateCreditBadge();
}

// En-tête : initiales et note de la barre latérale selon le compte connecté.
function updateIdentity() {
  const avatar = document.getElementById('avatar');
  if (!avatar || !me) return;
  const name = [profileData?.prenom, profileData?.nom].filter(Boolean).join(' ');
  avatar.textContent = (name ? name.split(' ').map(w => w[0]).join('') : me.user.email[0]).slice(0, 2).toUpperCase();
  avatar.title = me.user.email;
  const note = document.getElementById('sidebar-note');
  if (note) note.textContent = me.user.agentEnabled ? 'Une offre lancée peut être envoyée automatiquement.' : 'Agent bientôt disponible pour ton compte. Prépare déjà ton profil, tes CV et tes lettres.';
}

function renderMailbox() {
  const box = mailboxData || { configured: false, connected: false };
  return `${heading('CONFIGURATION', 'E-mail et accès', 'Connecte Gmail une fois. 3abd pourra confirmer les comptes que l’agent crée sur les portails de candidature.')}
  <div class="grid-2"><section class="card card-pad"><h2 class="section-title">Gmail</h2>
  ${box.connected ? `<p class="lead">Connecté : <strong>${safe(box.email)}</strong></p><p class="muted tiny">Google autorise la lecture de toute ta boîte Gmail ; 3abd ne recherche que les messages récents de confirmation. Cette connexion ne connecte pas automatiquement le navigateur aux sites.</p><button class="btn btn-outline" data-action="mailbox-disconnect">Déconnecter Gmail</button>`
    : `${box.expired ? `<div class="alert"><strong>Accès Gmail expiré</strong>Google a coupé l’accès de ${safe(box.email)}. Reconnecte-le pour que l’agent puisse à nouveau confirmer les comptes.</div>` : ''}<p class="muted">Google accordera à 3abd un accès en lecture à toute ta boîte Gmail. 3abd recherche uniquement les e-mails récents de confirmation des portails.</p>${box.configured ? `<button class="btn btn-primary" data-action="mailbox-connect">${box.expired ? 'Reconnecter Gmail' : 'Connecter Gmail'}</button>` : '<div class="alert alert-info">La connexion Gmail doit encore être configurée par l’équipe 3abd.</div>'}`}
  </section><section class="card card-pad"><h2 class="section-title">Comptes des portails</h2><p class="muted tiny">3abd génère un mot de passe unique par site. L’agent le saisit sans le lire. Tu peux consulter ou supprimer un accès ici.</p>
  ${portalAccounts.length ? portalAccounts.map(account => `<div class="account-row"><strong>${safe(account.host)}</strong><p class="muted tiny">${safe(account.email)} · ${account.status === 'confirmed' ? 'adresse confirmée' : account.status === 'registered' ? 'compte créé' : 'préparé'}</p><div class="button-row"><button class="btn btn-outline" data-action="portal-reveal" data-id="${safe(account.id)}">Voir le mot de passe</button><button class="btn btn-outline" data-action="portal-delete" data-id="${safe(account.id)}">Supprimer</button></div><input class="portal-secret" data-secret="${safe(account.id)}" type="password" readonly hidden autocomplete="off"></div>`).join('') : '<p class="muted">Aucun compte créé pour le moment.</p>'}
  </section></div>`;
}
// ——— Offres trouvées par l'agent et pistes de recherche ———
const OFFER_STATUS = { nouvelle: ['Nouvelle', 'pill-review'], proposee: ['Proposée', 'pill-action'], postulee: ['Postulée', 'pill-confirm'], ecartee: ['Écartée', 'pill-failed'], refusee: ['Refusée', 'pill-failed'] };
async function loadOffers() {
  const [list, pistes] = await Promise.all([runTool('offres_lister', { limite: 100 }), runTool('pistes_lister')]);
  offersData = list; pistesData = pistes;
}
function renderOffers() {
  const counts = Object.fromEntries(Object.keys(OFFER_STATUS).map(k => [k, offersData.filter(o => o.statut === k).length]));
  const shown = offersData.filter(o => offersFilter === 'toutes' || o.statut === offersFilter);
  const filters = [['nouvelle', 'Nouvelles'], ['proposee', 'Proposées'], ['postulee', 'Postulées'], ['ecartee', 'Écartées'], ['refusee', 'Refusées'], ['toutes', 'Toutes']]
    .map(([k, label]) => `<button type="button" class="btn ${offersFilter === k ? 'btn-primary' : 'btn-outline'}" data-action="offers-filter" data-filter="${k}">${label}${k !== 'toutes' ? ` · ${counts[k]}` : ''}</button>`).join('');
  const card = o => `<article class="card offer-card"><div class="offer-head"><div><h3>${safe(o.titre || 'Offre')}</h3><p class="muted">${[o.entreprise, o.lieu, o.contrat, o.debut && `dès ${o.debut}`].filter(Boolean).map(safe).join(' · ')}</p></div><span class="pill ${OFFER_STATUS[o.statut]?.[1] || ''}">${OFFER_STATUS[o.statut]?.[0] || safe(o.statut)}</span></div>
    ${o.resume ? `<p class="offer-summary">${safe(o.resume)}</p>` : ''}
    <p class="muted tiny">Trouvée ${o.trouveePar === 'agent' ? 'par l’agent' : 'par toi'} le ${new Date(o.premiereVue).toLocaleDateString('fr-FR')} · ${safe(o.piste || '')}${o.sources.length > 1 ? ` · vue sur ${o.sources.length} sites` : ''}${o.raison ? ` · « ${safe(o.raison)} »` : ''}</p>
    <div class="button-row"><a class="btn btn-outline" href="${safe(o.url)}" target="_blank" rel="noopener noreferrer">Voir l’offre ↗</a>${o.statut !== 'postulee' ? `<button class="btn btn-primary" data-action="offer-apply" data-id="${o.id}">Postuler</button>` : ''}${['nouvelle', 'proposee'].includes(o.statut) ? `<button class="btn btn-text" data-action="offer-refuse" data-id="${o.id}">Pas intéressé</button>` : ''}${['ecartee', 'refusee'].includes(o.statut) ? `<button class="btn btn-text" data-action="offer-reset" data-id="${o.id}">Remettre en jeu</button>` : ''}</div></article>`;
  const piste = p => `<div class="piste"><div><strong>${safe(p.cible)}</strong> <span class="muted tiny">${{ site: 'site', page: 'page', requete: 'requête' }[p.type]}${p.ajoutePar === 'etudiant' ? ' · ajoutée par toi' : ''}</span><p class="muted tiny">${p.stats.visites} visite(s) · ${p.stats.offres} offre(s) utile(s)${p.stats.bloquees ? ` · ${p.stats.bloquees} blocage(s)` : ''}${p.note ? ` · ${safe(p.note)}` : ''}</p></div><button class="btn btn-text" data-action="piste-toggle" data-cible="${safe(p.cible)}" data-type="${p.type}" data-etat="${p.etat === 'exclue' ? 'active' : 'exclue'}">${p.etat === 'exclue' ? 'Réactiver' : 'Exclure'}</button></div>`;
  return `${heading('OFFRES TROUVÉES', 'Ce que l’agent a trouvé pour toi.', 'L’agent cherche où il le juge utile, garde en mémoire les sites qui marchent et écarte les doublons. Tu peux postuler ou écarter toi-même.')}
  <div class="grid-2"><section><div class="button-row offers-filters">${filters}</div>${shown.length ? `<div class="stack">${shown.map(card).join('')}</div>` : '<div class="card card-pad muted">Aucune offre ici pour le moment.</div>'}</section>
  <aside class="card card-pad"><h2 class="section-title">Où chercher</h2><p class="muted tiny">Les pistes de l’agent, de la plus productive à la moins productive. Un site exclu par toi n’est plus jamais consulté.</p>
  ${pistesData.actives.length ? pistesData.actives.map(piste).join('') : '<p class="muted tiny">Pas encore de piste : l’agent les note au fil de ses recherches.</p>'}
  ${pistesData.exclues.length ? `<h3 class="sp-subtitle">Exclues</h3>${pistesData.exclues.map(piste).join('')}` : ''}
  <form id="piste-form" class="piste-form"><div class="field"><label for="piste-cible">Ajouter un site à suivre ou à exclure</label><input id="piste-cible" name="cible" placeholder="ex. jobteaser.com" required></div><div class="button-row"><button class="btn btn-secondary" type="submit" name="etat" value="active">Suivre</button><button class="btn btn-outline" type="submit" name="etat" value="exclue">Exclure</button></div></form></aside></div>`;
}

// ——— Ma machine : le navigateur personnel de l'étudiant (connexion Google, portails) ———
function renderMachine() {
  const m = machine;
  const intro = `${heading('MA MACHINE', 'Ton navigateur, à toi seul.', 'L’agent travaille sur une machine qui t’est réservée. Son navigateur garde tes connexions pour les candidatures suivantes. Aucun autre étudiant n’y a accès.')}`;
  if (!m) return intro + skeleton();
  if (!me?.user.agentEnabled || m.status === 'none') return `${intro}<section class="card card-pad"><div class="alert alert-info"><strong>Pas encore de machine</strong>Ta machine est créée quand l’agent s’ouvre pour ton compte. Prépare ton profil, tes CV et tes lettres en attendant.</div></section>`;
  if (['creating', 'starting'].includes(m.status)) return `${intro}<section class="card card-pad"><h2 class="section-title"><span class="spinner"></span> Ta machine se prépare</h2><p class="muted">La première installation prend 5 à 10 minutes. Cette page se met à jour toute seule.</p></section>`;
  if (m.status === 'error') return `${intro}<section class="card card-pad"><div class="alert alert-error"><strong>La préparation de ta machine a échoué</strong>L’équipe 3abd la relance depuis son cockpit. Tes données ne sont pas touchées.</div></section>`;
  const awake = m.awake || m.shared;
  const google = m.google || { ready: false };
  return `${intro}<div class="grid-2"><section class="card card-pad"><h2 class="section-title">${awake ? '● Allumée' : '○ En veille'}</h2>
    <p class="muted">${awake ? 'Ta machine est prête.' : 'Elle s’éteint après 30 minutes sans activité pour ne rien coûter. Elle redémarre en une à deux minutes.'}</p>
    <div class="button-row"><button class="btn btn-primary" data-action="open-machine">${awake ? 'Ouvrir mon navigateur' : 'Démarrer et ouvrir mon navigateur'}</button></div></section>
    <aside class="card side-card"><h3>E-mail et accès</h3><p class="muted tiny">Connecte Gmail dans 3abd : l’agent crée tes comptes sur les portails avec ton adresse, garde les mots de passe dans ton coffre et confirme les e-mails tout seul.</p><button class="btn btn-secondary" type="button" data-nav="mailbox">Gérer mes accès</button><hr class="divider"><h3>Optionnel · « Continuer avec Google »</h3><span class="pill ${google.ready ? 'pill-confirm' : 'pill-action'}">${google.ready ? 'Session vérifiée' : google.uncertain ? 'À vérifier' : 'À connecter'}</span>${google.checkedAt ? `<p class="muted tiny">Dernière vérification : ${new Date(google.checkedAt).toLocaleString('fr-FR')}</p>` : ''}<p class="muted tiny">${google.ready ? 'L’agent pourra utiliser « Continuer avec Google » sur les sites compatibles.' : 'Connecte-toi une fois dans ce navigateur pour utiliser « Continuer avec Google » sur les sites compatibles.'}</p><div class="mini-step"><span class="step-number">1</span><span>Ouvre Google dans ta machine et connecte-toi toi-même.</span></div><div class="mini-step"><span class="step-number">2</span><span>Valide ici la vérification. Saisis ton mot de passe et tes codes dans la fenêtre de la VM, jamais dans le chat de l’agent.</span></div><div class="mini-step"><span class="step-number">3</span><span>L’agent réutilise cette session tant qu’elle reste valable.</span></div><div class="button-row"><button class="btn btn-secondary" type="button" data-action="google-connect">${google.ready ? 'Gérer ma connexion Google' : 'Connecter Google'}</button><button class="btn btn-outline" type="button" data-action="google-check" ${awake ? '' : 'disabled'}>Vérifier la session</button></div><p class="footnote">Google ou un portail peut demander une nouvelle vérification plus tard. Dans ce cas, l’agent te rend la main. Un compte Google dédié aux candidatures est conseillé.</p></aside></div>
    <div class="vnc-modal" id="machine-modal" role="dialog" aria-modal="true" aria-label="Mon navigateur" hidden><div class="vnc-modal-bar"><div><strong>Mon navigateur</strong><span class="muted tiny"> · saisis toi-même ton mot de passe et les éventuels codes Google</span></div><div class="button-row"><button class="btn btn-secondary" type="button" data-action="google-check">J’ai terminé · Vérifier</button><button class="btn btn-primary" type="button" data-action="close-machine">Fermer</button></div></div><div id="machine-frame-slot"></div></div>`;
}
async function openMachine(button, google = false) {
  const restore = busy(button, machine?.awake || machine?.shared ? 'Ouverture…' : 'Démarrage de ta machine…');
  try {
    machine = await api('/api/machine/wake', { method: 'POST' });
    const end = Date.now() + 7 * 60_000;
    while (!(machine.awake || machine.shared) && Date.now() < end) { await new Promise(r => setTimeout(r, 4000)); machine = await api('/api/machine', { silent: true }); }
    if (!(machine.awake || machine.shared)) throw new Error('Ta machine met trop de temps à démarrer. Réessaie dans quelques minutes.');
    if (google) await api('/api/machine/google/open', { method: 'POST' });
    restore(); render();
    document.getElementById('machine-frame-slot').innerHTML = `<iframe class="vnc-frame-full" title="Mon navigateur" src="${vncSrc(false)}" allow="clipboard-read; clipboard-write"></iframe>`;
    document.getElementById('machine-modal').hidden = false;
  } catch (error) { restore(); fail(error); }
}
function scheduleMachinePoll() {
  clearTimeout(machinePoll);
  if (view === 'machine' && ['creating', 'starting'].includes(machine?.status)) machinePoll = setTimeout(async () => { try { machine = await api('/api/machine', { silent: true }); if (view === 'machine') { render(); scheduleMachinePoll(); } } catch {} }, 10000);
}

async function refreshMe() {
  me = await api('/api/auth/me', { silent: true });
  csrf = me.csrf;
  if (!me.user.verified) { showAuth('pending'); throw new Error('login'); }
  if (!profileData) { try { profileData = (await api('/api/account/profile', { silent: true })).profile; } catch {} }
  return me;
}

function renderCredits() {
  if (!credits) return skeleton();
  const c = credits;
  const rows = [
    ['Diagnostic du PDF, photo et corrections manuelles', 'Gratuit'],
    ['Fiche IA d’un CV importé', creditLabel(c.prices.cvFiche)],
    ['CV créé à partir d’un texte', creditLabel(c.prices.cvTexte)],
    ['CV adapté à une offre', creditLabel(c.prices.cvAdapte)],
    ['Lettre et deux révisions', creditLabel(c.prices.lettre)],
    ['Révision de lettre supplémentaire', creditLabel(c.prices.lettreRevisionExtra)],
    ['Analyse globale supplémentaire d’un retour', creditLabel(c.prices.retourGlobalExtra)],
    ['Navigation OpenClaw d’une offre', creditLabel(c.prices.navigation)],
  ];
  const maxModelSpend = Math.max(1, ...(c.spendingByModel || []).map(row => row.units));
  const modelSpend = (c.spendingByModel || []).map(row => `<div class="model-spend-row"><span>${safe(row.label)}</span><div class="model-spend-track"><span style="width:${Math.max(3, Math.round(100 * row.units / maxModelSpend))}%"></span></div><strong>${row.units}</strong></div>`).join('');
  return `${heading('MES CRÉDITS', 'Un prix clair avant chaque action.', 'Les crédits couvrent le travail des modèles et du navigateur. Les corrections manuelles et les vérifications faites par toi restent gratuites.')}
  <div class="credit-summary"><div class="card card-pad"><span class="eyebrow">UTILISABLES</span><strong>${c.available}</strong><p>crédits disponibles pour démarrer un travail</p></div><div class="card card-pad"><span class="eyebrow">EN COURS</span><strong>${c.reserved}</strong><p>crédits réservés, pas encore débités</p></div><div class="card card-pad"><span class="eyebrow">TOTAL</span><strong>${c.balance}</strong><p>solde avant les réservations en cours</p></div></div>
  <div class="grid-2"><section class="card card-pad"><h2 class="section-title">Combien coûte chaque action ?</h2><table class="fields-table credit-table"><tbody>${rows.map(([label, price]) => `<tr><td>${safe(label)}</td><td><strong>${safe(price)}</strong></td></tr>`).join('')}</tbody></table><p class="footnote">Avec tes choix actuels, un premier dossier avec fiche de CV, CV adapté, lettre et navigation coûte ${c.prices.cvFiche + c.prices.cvAdapte + c.prices.lettre + c.prices.navigation} crédits. Une navigation exceptionnellement longue demande ton accord avant tout supplément. L’envoi automatique n’ajoute rien. Le même lien rouvre son dossier sans nouveau débit.</p><button class="btn btn-outline" type="button" data-nav="models">Comparer et choisir les modèles →</button></section>
  <section class="card card-pad"><h2 class="section-title">Packs prévus</h2>${c.paymentsAvailable ? '' : '<div class="alert alert-info"><strong>Crédits de découverte</strong>Les achats ne sont pas encore ouverts. Les crédits de bienvenue te permettent de tester le parcours pendant le pilote.</div>'}<div class="credit-packs">${c.packs.map(p => `<div class="credit-pack"><strong>${safe(p.label)} · ${p.credits} crédits</strong><span>${(p.cents / 100).toFixed(2).replace('.', ',')} €</span></div>`).join('')}</div><p class="footnote">Tarifs indicatifs TTC. Aucun paiement ne peut être fait depuis cette version du dashboard.</p></section></div>
  ${modelSpend ? `<section class="card card-pad letters-section"><h2 class="section-title">Crédits utilisés par modèle principal</h2>${modelSpend}<p class="footnote">Les anciens travaux sans modèle enregistré restent dans l’historique ci-dessous.</p></section>` : ''}
  <section class="card card-pad letters-section"><h2 class="section-title">Historique des crédits</h2>${c.reservations.length ? `<div class="alert alert-info"><strong>Travaux en cours</strong>${c.reservations.map(r => `${safe(r.label)} · ${creditLabel(r.units)} réservés`).join('<br>')}</div>` : ''}${c.entries.length ? `<div class="credit-history">${c.entries.map(e => `<div><span>${safe(e.label)}<small>${new Date(e.at).toLocaleString('fr-FR')}</small></span><strong class="${e.units < 0 ? 'credit-spent' : 'credit-added'}">${e.units > 0 ? '+' : ''}${e.units}</strong></div>`).join('')}</div>` : '<p class="muted tiny">Aucun mouvement pour le moment.</p>'}<p class="footnote">Une génération qui échoue avant de produire un résultat ne débite pas de crédits. Une réservation n’est pas un paiement.</p></section>`;
}

function renderModels() {
  if (!modelsData || !credits) return skeleton();
  const m = modelsData;
  const cards = m.stages.map(stage => {
    const choice = m.choices[stage.id];
    const price = m.prices[stage.id][choice.model][choice.effort];
    const options = m.models.filter(model => stage.id !== 'cv_read' || model.pdf).map(model => {
      const available = m.available[stage.id][model.id];
      const estimate = m.prices[stage.id][model.id][choice.effort];
      return `<option value="${safe(model.id)}" ${choice.model === model.id ? 'selected' : ''} ${available ? '' : 'disabled'}>${safe(model.provider)} · ${safe(model.label)}${model.recommended.includes(stage.id) ? ' ★ conseillé' : ''} · ${estimate} crédits${available ? '' : ' · à configurer'}</option>`;
    }).join('');
    return `<section class="card card-pad model-stage"><div class="model-stage-head"><div><span class="eyebrow">${safe(stage.id.replace('_', ' · '))}</span><h2 class="section-title">${safe(stage.label)}</h2></div><strong class="model-price" data-price-for="${stage.id}">${creditLabel(price)}</strong></div>
      <form class="model-form" data-stage="${stage.id}"><div class="field-row"><div class="field"><label for="model-${stage.id}">Modèle</label><select id="model-${stage.id}" name="model">${options}</select></div><div class="field"><label for="effort-${stage.id}">Réflexion</label><select id="effort-${stage.id}" name="effort">${m.efforts.map(e => `<option value="${e}" ${choice.effort === e ? 'selected' : ''}>${{auto:'Automatique',low:'Rapide',medium:'Équilibrée',high:'Approfondie'}[e]}${stage.recommendedEffort === e ? ' ★ conseillé' : ''}</option>`).join('')}</select></div></div><div class="model-stage-bottom"><p class="footnote">${stage.id === 'browser' ? 'Le choix sera appliqué au prochain dossier lancé ou relancé. Un dossier déjà en cours garde le modèle et le tarif réservés au départ.' : stage.id === 'cv_read' ? 'Lecture de PDF : modèles Claude uniquement pour conserver la mise en page et la photo.' : 'Le modèle choisi sera utilisé pour les prochains contenus de cette étape.'}</p><button class="btn btn-secondary" type="submit">Enregistrer</button></div></form></section>`;
  }).join('');
  return `${heading('MODÈLES IA', 'Choisis où investir tes crédits.', 'Chaque étape a son propre modèle et son niveau de réflexion. Les montants affichés sont les tarifs 3abd réservés avant le travail, pas une facture de tokens.')}
    <div class="credit-summary"><div class="card card-pad"><span class="eyebrow">SOLDE DISPONIBLE</span><strong>${credits.available}</strong><p>crédits</p></div><div class="card card-pad"><span class="eyebrow">PARCOURS COMPLET</span><strong>${m.stages.reduce((sum, stage) => sum + m.prices[stage.id][m.choices[stage.id].model][m.choices[stage.id].effort], 0)}</strong><p>fiche, CV, lettre et navigation</p></div><div class="card card-pad"><span class="eyebrow">CHOIX INDÉPENDANTS</span><strong>4</strong><p>étapes à personnaliser</p></div></div><div class="model-grid">${cards}</div><p class="footnote">Les modèles grisés attendent leur clé API côté 3abd et, pour la navigation, leur configuration sur la machine OpenClaw. Un changement n’altère pas les documents déjà créés ni les crédits déjà réservés.</p>`;
}

function letterFamily(letter) {
  const all = lettersData.letters;
  const root = id => { let current = all.find(x => x.id === id); const seen = new Set(); while (current?.parentId && !seen.has(current.id)) { seen.add(current.id); current = all.find(x => x.id === current.parentId) || current; } return current?.id; };
  const rootId = root(letter.id);
  return all.filter(x => root(x.id) === rootId);
}
function revisionCost(letter) { return letterFamily(letter).filter(x => x.parentId).length < 2 ? 0 : (credits?.prices.lettreRevisionExtra || 10); }
function globalFeedbackCost(letter) { return letterFamily(letter).flatMap(x => x.feedback || []).filter(f => f.global).length < 2 ? 0 : (credits?.prices.retourGlobalExtra || 5); }

function renderNew() {
  const fullName = [profileData?.prenom, profileData?.nom].filter(Boolean).join(' ');
  const agentOpen = me?.user.agentEnabled;
  const launcher = agentOpen ? `<p>Profil utilisé : ${safe(fullName || 'à compléter dans Mon compte')}.</p>
  <form id="offer-form">` : `<div class="alert alert-info"><strong>L’agent arrive bientôt pour ton compte</strong>Nous ouvrons l’agent de candidature progressivement. En attendant, complète ton profil, ajoute tes CV et prépare tes lettres : tout sera prêt le jour où il s’ouvre.</div><div class="button-row"><button class="btn btn-primary" type="button" data-nav="account">Compléter mon profil</button><button class="btn btn-outline" type="button" data-nav="cvs">Ajouter un CV</button></div><form id="offer-form" hidden>`;
  return `${heading('NOUVELLE CANDIDATURE', 'Colle une offre, l’agent s’occupe du reste.', 'En lançant cette offre, tu autorises l’agent à envoyer une seule candidature dès que le formulaire est prêt. Il te prévient seulement si une action de ta part est nécessaire.')}
  ${renderSetup(me)}
  <div class="grid-2"><section class="card hero-card"><h2>Lancer l’agent</h2>${launcher}<div class="field"><label for="offer-url">Lien de l’offre</label><input id="offer-url" name="url" type="url" required placeholder="https://..."><span class="field-help">Une même offre ne crée jamais deux dossiers ni deux débits. Les crédits sont réservés au lancement, puis débités quand le dossier est prêt à envoyer.</span></div>
  ${formError ? `<div class="alert alert-error" role="alert">${safe(formError)}</div>` : ''}<div class="button-row"><button class="btn btn-primary" type="submit">Lancer et postuler automatiquement · ${creditLabel(credits?.prices.navigation || 190)} →</button><button class="btn btn-outline" type="button" data-action="sample">Formulaire de test</button></div></form></section>
  <aside class="card side-card"><h3>Ce qui se passe</h3><div class="mini-step"><span class="step-number">1</span><span>L’agent OpenClaw ouvre l’offre dans son navigateur.</span></div><div class="mini-step"><span class="step-number">2</span><span>Tu vois chaque étape et l’écran de l’agent en direct.</span></div><div class="mini-step"><span class="step-number">3</span><span>Il envoie une seule fois quand le formulaire est prêt, puis conserve la confirmation.</span></div></aside></div>
  ${list.length ? `<section style="margin-top:37px"><h2 class="section-title">Dossiers récents</h2><div class="application-list">${list.slice(0, 3).map(row).join('')}</div></section>` : ''}`;
}

function row(item) {
  return `<article class="card list-row"><div class="preview-banner" style="margin:0"><div class="company-mark">${safe((company(item)[0] || '?').toUpperCase())}</div><div><h3>${safe(title(item))}</h3><p>${safe(item.offre?.entreprise || host(item.url))}</p></div></div><div class="list-actions">${pill(item)}<button class="btn btn-outline" data-open="${safe(item.id)}">Ouvrir →</button></div></article>`;
}
function renderList(kicker, h, items) {
  return `${heading(kicker, h)}${items.length ? `<div class="application-list">${items.map(row).join('')}</div>` : `<section class="card empty"><div class="empty-symbol">▤</div><h2>Rien ici pour le moment.</h2><p>Lance une candidature pour voir l’agent travailler.</p><button class="btn btn-primary" data-nav="new">Nouvelle candidature</button></section>`}`;
}

function timeline(item) {
  const events = [...(item.events || [])].reverse().slice(0, 40);
  return `<div class="timeline-slot">${events.map(e => `<div class="step-line ${e.kind}"><time>${hhmm(e.at)}</time><span>${e.kind === 'step' ? '→ ' : ''}${safe(e.text)}</span></div>`).join('')}</div>`;
}
const vncSrc = viewOnly => `/vnc/vnc_lite.html?path=vnc/websockify&scale=true&reconnect=true${viewOnly ? '&view_only=1' : ''}`;
function liveScreen(item) {
  const working = ['queued', 'running', 'sending'].includes(item.status);
  // Machine en train de se réveiller (ou agent pas encore lancé) : rien à filmer, on le dit clairement.
  if (item.machineReveil || item.status === 'queued') {
    const waking = Boolean(item.machineReveil);
    return `<section class="card card-pad"><div class="layout-header" style="margin-bottom:12px"><h2 class="section-title" style="margin:0">Écran de l’agent</h2><span class="pill pill-action">${waking ? 'Réveil' : 'Bientôt'}</span></div><div class="browser"><div class="browser-top"><span class="browser-dots">● ● ●</span>${safe(host(item.url))}</div><div class="machine-waking"><span class="spinner big"></span><strong>${waking ? 'Ta machine se réveille…' : 'L’agent va démarrer…'}</strong><span>${waking ? `Elle dormait pour ne rien coûter. Ça prend une à deux minutes, puis l’écran de l’agent apparaît ici tout seul.` : 'Il attend son tour ; l’écran s’affichera dès qu’il commence.'}</span></div></div><p class="footnote">Tu peux quitter cette page : l’agent continue et te prévient dans la bulle en bas à droite.</p></section>`;
  }
  if (vnc) {
    return `<section class="card card-pad"><div class="layout-header" style="margin-bottom:12px"><h2 class="section-title" style="margin:0">Écran de l’agent</h2><span class="pill pill-progress">En direct</span></div><div class="browser"><div class="browser-top"><span class="browser-dots">● ● ●</span>${safe(host(item.url))} · vue seule</div><iframe class="vnc-frame" id="vnc-view" title="Écran de l’agent en direct" src="${vncSrc(true)}"></iframe></div><p class="footnote">Vidéo en direct du navigateur de l’agent. Pour agir toi-même, utilise « Prendre la main ».</p></section>`;
  }
  return `<section class="card card-pad"><div class="layout-header" style="margin-bottom:12px"><h2 class="section-title" style="margin:0">Écran de l’agent</h2>${working ? '<span class="pill pill-progress">En direct</span>' : ''}</div><div class="browser"><div class="browser-top"><span class="browser-dots">● ● ●</span><span id="live-url">${safe(host(item.url))}</span></div><img class="live-shot" id="live-shot" alt="Navigateur de l’agent" hidden><div class="shot-empty" id="live-empty">L’image apparaît dès que l’agent ouvre la page.</div></div><p class="footnote">${working ? 'Image rafraîchie environ toutes les 2 secondes.' : 'Dernier état connu du navigateur.'}</p></section>`;
}
function loadLiveShot() {
  const img = document.getElementById('live-shot');
  if (!img || !currentId) return;
  const next = new Image();
  next.onload = () => { img.src = next.src; img.hidden = false; const empty = document.getElementById('live-empty'); if (empty) empty.hidden = true; };
  next.onerror = async () => {
    // Afficher la raison donnée par le serveur, pour comprendre ce qui bloque.
    try {
      const r = await fetch(`/api/applications/${currentId}/capture?t=${Date.now()}`);
      const j = await r.json().catch(() => ({}));
      const empty = document.getElementById('live-empty');
      if (empty && j.raison) empty.textContent = `Pas encore d’image du navigateur de l’agent. Détail technique : ${j.raison}`;
    } catch {}
  };
  next.src = `/api/applications/${currentId}/capture?t=${Date.now()}`;
}
function proofs(item) {
  if (!item.captures?.length) return '';
  return `<details class="answer-details"><summary>Captures conservées (${item.captures.length})</summary>${item.captures.map(c => `<h3>${safe(c.label)} · ${hhmm(c.at)}</h3><img class="proof" alt="${safe(c.label)}" src="/api/captures/${safe(c.name)}">`).join('')}</details>`;
}


function renderControlModal(item, head) {
  return `${head}<div class="alert alert-info"><strong>🖐 Tu as la main.</strong>L’agent est en pause. <button class="btn btn-text" data-action="open-modal">Rouvrir le bureau</button></div>
  <div class="vnc-modal" id="vnc-modal" role="dialog" aria-modal="true" aria-label="Bureau du navigateur de l’agent">
    <div class="vnc-modal-bar"><div><strong>🖐 Tu as la main</strong><span class="muted tiny"> · ${safe(host(item.url))} · souris, molette et clavier comme sur ta machine. Ce que tu tapes ne passe pas par l’IA.</span></div>
      <form id="release-form" class="vnc-release"><input name="note" placeholder="Message pour l’agent (facultatif, pas de mot de passe)" aria-label="Message pour l’agent"><button class="btn btn-primary" type="submit">▶ Rendre la main à l’agent</button><button class="btn btn-outline" type="button" data-action="hide-modal" title="Masquer sans rendre la main">Réduire</button></form></div>
    <iframe class="vnc-frame-full" id="vnc-control" title="Bureau du navigateur de l’agent" src="${vncSrc(false)}" allow="clipboard-read; clipboard-write"></iframe>
  </div>
  <section class="card card-pad"><h2 class="section-title">Journal</h2>${timeline(item)}</section>`;
}
function renderControl(item, head) {
  if (vnc) return renderControlModal(item, head);
  return `${head}<div class="alert alert-info"><strong>🖐 Tu as la main. L’agent est en pause.</strong>Clique directement sur l’image pour cliquer dans la page. Ce que tu tapes ici va directement dans le navigateur, sans passer par l’IA.</div>
  <div class="grid-live"><section class="card card-pad"><div class="layout-header" style="margin-bottom:12px"><h2 class="section-title" style="margin:0">Navigateur de l’agent</h2><span class="pill pill-review">Contrôle manuel</span></div>
  <div class="browser control-surface"><div class="browser-top"><span class="browser-dots">● ● ●</span>${safe(host(item.url))}</div><div class="shot-wrap"><img class="live-shot clickable" id="live-shot" alt="Navigateur de l’agent : clique pour cliquer dans la page" hidden><span class="click-dot" id="click-dot" hidden></span></div><div class="shot-empty" id="live-empty">Chargement de la page…</div></div>
  <div class="key-row">${[['PageUp', '⇞ Monter'], ['PageDown', '⇟ Descendre'], ['Tab', 'Tab ⇥'], ['Shift+Tab', '⇤ Tab'], ['Enter', 'Entrée ↵'], ['Backspace', '⌫ Effacer'], ['Escape', 'Échap'], ['Space', 'Espace']].map(([k, l]) => `<button class="btn btn-outline btn-key" data-key="${k}">${l}</button>`).join('')}</div>
  <p class="footnote" id="control-status">Prêt.</p></section>
  <section class="card card-pad"><form id="type-form"><div class="field"><label for="type-text">Écrire dans le champ sélectionné</label><input id="type-text" name="text" type="password" autocomplete="off" placeholder="Clique d’abord sur un champ dans l’image"><span class="field-help">Remplace le contenu du champ sélectionné. Masqué par défaut : utilisable pour un mot de passe, qui n’est ni enregistré ni transmis à l’IA.</span></div><div class="button-row"><button class="btn btn-secondary" type="submit">Écrire →</button><label class="tiny muted"><input type="checkbox" id="show-text"> Afficher</label></div></form>
  <hr class="divider"><form id="release-form"><div class="field"><label for="release-note">Message pour l’agent (facultatif)</label><textarea id="release-note" name="note" placeholder="Ex. : je suis connecté, continue le formulaire."></textarea><span class="field-help">Ne mets pas de mot de passe ici : ce message est lu par l’agent.</span></div><button class="btn btn-primary" type="submit">▶ Rendre la main à l’agent</button></form>
  <h2 class="section-title" style="margin-top:24px">Journal</h2>${timeline(item)}</section></div>`;
}

// ——— Rubrique « Mes CV » ———
const ORIGINE = { depose: 'Déposé', genere: 'Généré par 3abd', colle: 'Collé en texte' };
function cvCard(cv) {
  const f = cv.fiche || {};
  if (editingCv === cv.id) {
    return `<article class="card card-pad"><form class="cv-edit-form" data-cv="${safe(cv.id)}"><div class="field"><label>Nom du CV</label><input name="nom" value="${safe(cv.nom)}"></div><div class="field"><label>Titre</label><input name="titre" value="${safe(f.titre)}"></div><div class="field"><label>Résumé</label><textarea name="resume">${safe(f.resume)}</textarea></div><div class="field-row"><div class="field"><label>Postes visés (séparés par des virgules)</label><input name="postes_vises" value="${safe((f.postes_vises || []).join(', '))}"></div><div class="field"><label>Langue</label><select name="langue">${['fr', 'en', 'autre'].map(l => `<option value="${l}" ${f.langue === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div><div class="field"><label>Compétences (séparées par des virgules)</label><textarea name="competences">${safe((f.competences || []).join(', '))}</textarea></div><div class="field"><label>Faits vérifiés (un par ligne)</label><textarea name="faits" rows="8" required>${safe((f.faits || []).join('\n'))}</textarea><span class="field-help">Compare avec le PDF original. Seuls ces faits serviront à générer un autre CV.</span></div><div class="button-row"><button class="btn btn-primary" type="submit">Confirmer les faits et enregistrer</button><button class="btn btn-outline" type="button" data-cv-cancel>Annuler</button></div></form></article>`;
  }
  return `<article class="card card-pad cv-card"><div class="layout-header" style="margin-bottom:10px"><div><h3 class="section-title" style="margin:0 0 4px">${safe(cv.nom)}</h3><span class="muted tiny">${safe(ORIGINE[cv.origine] || '')} · ${new Date(cv.ajouteLe).toLocaleDateString('fr-FR')}${f.langue ? ` · ${safe(f.langue.toUpperCase())}` : ''}</span></div><span class="pill ${cv.ficheValidee ? 'pill-confirm' : 'pill-review'}">${cv.ficheValidee ? 'Fiche validée' : 'Fiche à vérifier'}</span></div>
  ${f.resume ? `<p class="lead" style="font-size:13px;margin:0 0 10px">${safe(f.resume)}</p>` : '<p class="muted tiny">Pas de fiche (modèle non configuré).</p>'}
  ${f.postes_vises?.length ? `<div class="fact-row"><span>Postes visés</span><span>${safe(f.postes_vises.join(', '))}</span></div>` : ''}
  ${f.competences?.length ? `<div class="fact-row"><span>Compétences</span><span>${safe(f.competences.slice(0, 10).join(', '))}</span></div>` : ''}
  ${cv.diagnostic ? `<div class="cv-diagnostic ${cv.diagnostic.statut === 'lisible' ? 'cv-diagnostic-ok' : ''}"><strong>${cv.diagnostic.statut === 'illisible' ? 'Texte difficile à lire' : cv.diagnostic.statut === 'a_verifier' ? 'Lisibilité à vérifier' : 'Texte du PDF lisible'}</strong>${cv.diagnostic.raisons.length ? `<ul>${cv.diagnostic.raisons.map(r => `<li>${safe(r)}</li>`).join('')}</ul>` : '<p>Le texte essentiel semble récupérable.</p>'}<p>Ce contrôle ne prédit pas les décisions d’un recruteur ni un pourcentage de chances. Tu peux conserver ce CV tel quel. Pour générer une version adaptée, confirme les faits de sa fiche.</p></div>` : ''}
  ${cv.avecPhoto ? '<p class="footnote">Cette version contient la photo choisie au moment de sa création.</p>' : ''}
  <div class="button-row" style="margin-top:14px"><a class="btn btn-outline" href="/api/cvs/${safe(cv.id)}/pdf" target="_blank" rel="noopener">Voir le PDF</a><button class="btn btn-outline" data-cv-edit="${safe(cv.id)}">Corriger la fiche</button><button class="btn btn-danger" data-cv-delete="${safe(cv.id)}">Retirer</button></div></article>`;
}
function renderCvs() {
  return `${formError ? `<div class="alert alert-error" role="alert">${safe(formError)}</div>` : ''}${heading('MES CV', 'Ta bibliothèque de CV.', 'Pour chaque offre, 3abd choisit le CV le plus adapté et te dit s’il convient. La fiche de chaque CV sert à ce choix : vérifie-la.')}
  <section class="card card-pad photo-card"><div><h2 class="section-title">Ma photo <span class="muted tiny">· facultative</span></h2><p class="lead" style="font-size:13px">Ajoute une photo si tu souhaites l’utiliser dans les CV créés par 3abd. Tu choisis avec ou sans photo pour chaque candidature. Le modèle de texte ne reçoit pas la photo ; elle est insérée dans le PDF que tu relis avant l’envoi.</p><form id="photo-upload-form"><div class="field"><label for="photo-file">Photo JPG, PNG ou WebP · 5 Mo maximum</label><input id="photo-file" type="file" name="file" accept="image/jpeg,image/png,image/webp" required></div><button class="btn btn-secondary" type="submit">Enregistrer la photo</button></form></div>${photo.presente ? `<div><div class="photo-previews"><figure><img src="/api/photo/original?v=${photoVersion}" alt="Photo originale"><figcaption>Originale</figcaption></figure>${photo.fondRetire ? `<figure><img src="/api/photo/processed?v=${photoVersion}" alt="Photo sans arrière-plan"><figcaption>Fond retiré</figcaption></figure>` : ''}</div><div class="button-row"><button class="btn btn-outline" data-photo-action="remove_background">Retirer l’arrière-plan</button><button class="btn btn-danger" data-photo-action="delete">Supprimer ma photo</button></div><p class="footnote">Le retrait du fond crée un aperçu à choisir lors de la génération. Il ne modifie pas la photo originale ni le visage.</p></div>` : ''}</section>
  <div class="grid-2"><section class="card card-pad"><h2 class="section-title">Ajouter un CV</h2><form id="cv-upload-form"><div class="field"><label for="cv-file">Fichier PDF (5 Mo maximum)</label><input id="cv-file" name="file" type="file" accept="application/pdf" required></div><div class="field"><label for="cv-nom">Nom (facultatif)</label><input id="cv-nom" name="nom" placeholder="Ex. CV marketing, CV anglais"></div><div class="button-row"><button class="btn btn-primary" type="submit">Ajouter · ${cvAvailable ? creditLabel(credits?.prices.cvFiche || 10) : "Gratuit"} →</button></div><p class="footnote">${cvAvailable ? 'L’IA lit le CV et rédige sa fiche (quelques secondes).' : 'Modèle non configuré : le CV est ajouté sans fiche.'}</p></form>
  <details class="answer-details"><summary>Coller un CV en texte</summary><form id="cv-text-form" style="margin-top:12px"><div class="field"><label for="cv-texte">Texte du CV</label><textarea id="cv-texte" name="texte" rows="8" required placeholder="Colle ici un CV préparé ailleurs (ChatGPT…)."></textarea></div><div class="field"><label>Nom (facultatif)</label><input name="nom"></div><button class="btn btn-secondary" type="submit">Mettre en page et ajouter · ${creditLabel(credits?.prices.cvTexte || 20)}</button></form></details></section>
  <aside class="card side-card"><h3>Comment ça marche ?</h3><div class="mini-step"><span class="step-number">1</span><span>Tu déposes un ou plusieurs CV : général, marketing, anglais…</span></div><div class="mini-step"><span class="step-number">2</span><span>Pour chaque offre, 3abd choisit le meilleur et donne un verdict.</span></div><div class="mini-step"><span class="step-number">3</span><span>S’il ne convient pas, tu vois pourquoi et tu choisis : le générer avec 3abd, le faire ailleurs, ou l’envoyer quand même.</span></div></aside></div>
  <section style="margin-top:30px"><h2 class="section-title">${cvs.length} CV dans ta bibliothèque</h2><div class="application-list">${cvs.length ? cvs.map(cvCard).join('') : '<section class="card empty"><div class="empty-symbol">❐</div><h2>Aucun CV pour le moment.</h2><p>Ajoute ton CV actuel pour commencer.</p></section>'}</div></section>`;
}

function renderCvStep(item, head) {
  const c = item.cv || {}; const v = c.verdict || {}; const p = c.proposition;
  const options = cvs.map(cv => `<option value="${safe(cv.id)}" ${cv.id === c.cvId ? 'selected' : ''}>${safe(cv.nom)}</option>`).join('');
  return `${head}<div class="alert"><strong>Le CV est à revoir avant de remplir le formulaire.</strong>Rien n’a été rempli ni envoyé. L’agent attend ta décision.</div>
  <div class="grid-2"><section class="card card-pad"><h2 class="section-title">Verdict${v.score != null ? ` · ${safe(v.score)}/100` : ''}</h2>
  ${c.nom ? `<div class="fact-row"><span>CV le plus adapté</span><span><a href="/api/cvs/${safe(c.cvId)}/pdf" target="_blank" rel="noopener">${safe(c.nom)}</a></span></div>` : ''}
  <ul class="reasons">${(v.raisons || []).map(r => `<li>${safe(r)}</li>`).join('')}</ul>
  ${v.manquants?.length ? `<div class="alert alert-info"><strong>Demandé par l’offre, absent de tes CV</strong>${v.manquants.map(safe).join(' · ')}</div>` : ''}
  ${item.offre ? `<details class="answer-details"><summary>L’offre lue par l’agent</summary><p class="lead" style="font-size:13px">${safe(item.offre.resume || '')}</p>${item.offre.competences_demandees?.length ? `<div class="fact-row"><span>Compétences demandées</span><span>${safe(item.offre.competences_demandees.join(', '))}</span></div>` : ''}</details>` : ''}
  </section>
  <section class="card card-pad"><h2 class="section-title">Que veux-tu faire ?</h2>
  ${p ? `<div class="cv-proposal"><h3 class="section-title" style="font-size:15px">Proposition de 3abd</h3><iframe class="pdf-frame" src="/api/cvs/${safe(p.cvId)}/pdf" title="Aperçu du CV généré"></iframe>${p.nonInclus?.length ? `<p class="footnote">Non ajouté car absent de tes CV : ${safe(p.nonInclus.join(', '))}.</p>` : ''}<div class="button-row"><button class="btn btn-primary" data-cv-action="use" data-cv-id="${safe(p.cvId)}">Utiliser ce CV →</button></div></div><hr class="divider">` : ''}
  ${cvAvailable ? `<form class="cv-generate-form"><div class="field"><label for="gen-instr">${p ? 'Retoucher' : 'Générer avec 3abd'}</label><textarea id="gen-instr" name="instructions" rows="2" placeholder="Facultatif : « mets en avant le marketing digital », « plus court »…"></textarea><span class="field-help">Uniquement à partir des faits confirmés dans « Mes CV ». Le nouveau CV reprend la mise en page et les couleurs de ton CV d’origine.</span></div>${photo.presente ? `<div class="field"><input type="hidden" name="photoChoix" value="1"><label class="photo-choice"><input type="checkbox" name="avecPhoto" checked> Ajouter ma photo à ce CV</label><select name="photoVariante" aria-label="Version de la photo"><option value="original">Photo originale</option>${photo.fondRetire ? '<option value="processed">Photo sans arrière-plan</option>' : ''}</select><span class="field-help">Choix propre à cette version. Vérifie le PDF avant de l’utiliser.</span></div>` : '<p class="footnote">Si ton CV d’origine contient une photo, elle est reprise automatiquement. Sinon, tu peux en ajouter une dans « Mes CV ».</p>'}<button class="btn btn-secondary" type="submit" ${c.generation === 'en_cours' ? 'disabled' : ''}>${c.generation === 'en_cours' ? '<span class="spinner"></span> Génération en cours…' : `${p ? 'Générer une nouvelle version' : 'Générer un CV adapté'} · ${creditLabel(credits?.prices.cvAdapte || 20)}`}</button>${c.erreurGeneration ? `<p class="footnote" style="color:#9b4e39">${safe(c.erreurGeneration)}</p>` : ''}</form><hr class="divider">` : ''}
  <form id="cv-elsewhere-form"><div class="field"><label for="cv-elsewhere">Je l’ai fait ailleurs : déposer le PDF</label><input id="cv-elsewhere" name="file" type="file" accept="application/pdf" required></div><button class="btn btn-secondary" type="submit">Déposer et réévaluer</button></form><hr class="divider">
  ${cvs.length ? `<div class="field"><label for="cv-choice">Envoyer quand même avec</label><select id="cv-choice">${options}</select></div><div class="button-row"><button class="btn btn-outline" data-cv-action="use-selected">Utiliser ce CV</button><button class="btn btn-text" data-cv-action="skip">Continuer sans CV</button></div>` : '<button class="btn btn-outline" data-cv-action="skip">Continuer sans CV</button>'}
  </section></div><section class="card card-pad" style="margin-top:20px"><h2 class="section-title">Journal</h2>${timeline(item)}</section>`;
}

// ——— Bibliothèque de lettres et préférences d'écriture ———
function renderLetters() {
  const { examples, letters, prompt, promptVersions, modelAvailable } = lettersData;
  const chosen = letters.find(letter => letter.id === selectedLetterId) || letters[0];
  const selectedOffer = list.find(item => item.id === letterOfferId);
  const knownOffers = list.filter(item => item.offre?.intitule && item.offre?.entreprise);
  return `${heading('MES LETTRES', 'Des lettres qui apprennent de tes retours.', 'Apporte tes exemples, relis chaque lettre créée par 3abd et décide quelles préférences valent pour les prochaines candidatures.')}
  ${!modelAvailable ? '<div class="alert"><strong>Génération indisponible</strong>Le modèle de texte n’est pas configuré. Tu peux enregistrer des exemples et modifier ton prompt global.</div>' : ''}
  <div class="grid-2"><section class="card card-pad"><h2 class="section-title">Créer une lettre</h2><form id="letter-generate-form"><div class="field"><label for="letter-offer">Offre déjà ouverte (facultatif)</label><select id="letter-offer" name="applicationId"><option value="">Saisir une offre ci-dessous</option>${knownOffers.map(item => `<option value="${safe(item.id)}" ${item.id === letterOfferId ? 'selected' : ''}>${safe(item.offre.intitule)} · ${safe(item.offre.entreprise)}</option>`).join('')}</select></div><div class="field-row"><div class="field"><label for="letter-title">Poste</label><input id="letter-title" name="title" value="${safe(selectedOffer?.offre?.intitule || '')}" required maxlength="200"></div><div class="field"><label for="letter-company">Entreprise</label><input id="letter-company" name="company" value="${safe(selectedOffer?.offre?.entreprise || '')}" required maxlength="200"></div></div><div class="field"><label for="letter-description">Description de l’offre</label><textarea id="letter-description" name="description" rows="5" maxlength="8000" placeholder="Missions, compétences recherchées, contexte…">${safe(selectedOffer?.offre?.resume || '')}</textarea></div><div class="field"><label for="letter-instructions">Consigne propre à cette lettre (facultatif)</label><textarea id="letter-instructions" name="instructions" rows="2" maxlength="2000" placeholder="Ex. : insiste sur mon intérêt pour ce secteur."></textarea></div>${examples.length ? `<fieldset class="letter-example-picks"><legend>Exemples à utiliser (5 maximum)</legend>${examples.map((example, i) => `<label><input type="checkbox" name="exampleIds" value="${safe(example.id)}" ${i < 5 ? 'checked' : ''}> ${safe(example.title)}</label>`).join('')}</fieldset>` : ''}<button class="btn btn-primary" type="submit" ${modelAvailable ? '' : 'disabled'}>Générer une lettre · ${creditLabel(credits?.prices.lettre || 30)} →</button><p class="footnote">3abd utilise uniquement les faits confirmés dans « Mes CV ». La lettre reste dans ta bibliothèque ; son ajout au formulaire de candidature sera développé ensuite.</p></form></section>
  <section class="card card-pad"><h2 class="section-title">Ajouter un exemple</h2><form id="letter-example-form"><div class="field"><label for="example-title">Titre</label><input id="example-title" name="title" required maxlength="120" placeholder="Ex. Lettre de stage marketing"></div><div class="field"><label for="example-context">Contexte (facultatif)</label><input id="example-context" name="context" maxlength="1000" placeholder="Poste, entreprise, ce que tu aimes dans cet exemple"></div><div class="field"><label for="example-text">Texte de ta lettre</label><textarea id="example-text" name="text" rows="8" maxlength="12000" required placeholder="Colle une lettre que tu as écrite ou approuvée."></textarea></div><button class="btn btn-secondary" type="submit">Ajouter à ma bibliothèque</button></form></section></div>
  <section class="letters-section"><h2 class="section-title">Tes exemples · ${examples.length}</h2>${examples.length ? `<div class="letter-list">${examples.map(example => `<details class="card letter-list-item"><summary><strong>${safe(example.title)}</strong><span class="muted tiny">${new Date(example.createdAt).toLocaleDateString('fr-FR')}</span></summary>${example.context ? `<p class="muted tiny">${safe(example.context)}</p>` : ''}<div class="doc-paper letter-paper">${safe(example.text)}</div><button class="btn btn-danger" type="button" data-example-delete="${safe(example.id)}">Retirer de la bibliothèque</button></details>`).join('')}</div>` : '<p class="muted tiny">Aucun exemple pour le moment.</p>'}</section>
  <section class="letters-section"><h2 class="section-title">Lettres écrites par 3abd · ${letters.length}</h2>${letters.length ? `<div class="letter-workspace"><div class="letter-list">${letters.map(letter => `<button type="button" class="card letter-choice ${chosen?.id === letter.id ? 'selected' : ''}" data-letter-select="${safe(letter.id)}"><strong>${safe(letter.offer.title)} · ${safe(letter.offer.company)}</strong><span class="muted tiny">${new Date(letter.createdAt).toLocaleDateString('fr-FR')} · prompt v${letter.promptVersion}${letter.parentId ? ' · révision' : ''}${letter.feedback.length ? ` · ${letter.feedback.length} retour(s)` : ''}</span></button>`).join('')}</div><article class="card card-pad">${chosen ? renderChosenLetter(chosen) : ''}</article></div>` : '<section class="card empty"><div class="empty-symbol">✉</div><h2>Aucune lettre générée.</h2><p>Choisis une offre et crée une première version.</p></section>'}</section>
  <section class="letters-section card card-pad"><div class="layout-header"><div><h2 class="section-title" style="margin-bottom:5px">Prompt global · version ${prompt?.version || 1}</h2><p class="muted tiny">Lisible, modifiable et utilisé pour les prochaines lettres. Chaque enregistrement crée une version.</p></div><button class="btn btn-outline" type="button" data-prompt-download>Télécharger le Markdown</button></div><form id="letter-prompt-form"><div class="field"><label for="prompt-markdown">Document Markdown complet</label><textarea id="prompt-markdown" name="markdown" rows="17" maxlength="30000" required spellcheck="true">${safe(prompt?.markdown || '')}</textarea><span class="field-help">Le journal des versions est maintenu automatiquement. Tu peux modifier les consignes et l’analyse ; l’ancienne version complète reste accessible.</span></div><div class="field"><label for="prompt-reason">Pourquoi ce changement ?</label><input id="prompt-reason" name="reason" maxlength="300" placeholder="Ex. : ton plus direct et paragraphes plus courts"></div><button class="btn btn-primary" type="submit">Enregistrer une nouvelle version</button></form><hr class="divider"><h3 class="section-title">Historique complet</h3><div class="letter-history">${promptVersions.map(v => `<button class="btn btn-outline" type="button" data-prompt-version="${v.version}">v${v.version} · ${new Date(v.createdAt).toLocaleDateString('fr-FR')} · ${safe(v.source)}</button>`).join('')}</div>${historicalPrompt ? `<div class="letter-history-preview"><h3>Version ${historicalPrompt.version} · ${safe(historicalPrompt.reason)}</h3><pre>${safe(historicalPrompt.markdown)}</pre><button class="btn btn-secondary" type="button" data-prompt-restore="${historicalPrompt.version}">Restaurer ce contenu comme nouvelle version</button></div>` : ''}</section>`;
}
function renderChosenLetter(letter) {
  return `<div class="layout-header"><div><h3 class="section-title" style="margin-bottom:5px">${safe(letter.offer.title)} · ${safe(letter.offer.company)}</h3><span class="muted tiny">${new Date(letter.createdAt).toLocaleString('fr-FR')} · prompt global v${letter.promptVersion}${letter.parentId ? ' · nouvelle version après retour' : ''}</span></div></div><div class="doc-paper letter-paper">${safe(letter.text)}</div><p class="footnote">Cette version reste conservée telle quelle, même si tu modifies le prompt global.</p><h4 class="section-title" style="font-size:15px;margin-top:25px">Tes retours</h4>${letter.feedback.length ? `<div class="letter-feedback-list">${letter.feedback.map(f => `<div class="alert alert-info"><strong>${f.global ? `Ajouté au prompt global v${f.promptVersion}` : 'Retour propre à cette offre'}</strong>${safe(f.text)}</div>`).join('')}</div>` : '<p class="muted tiny">Pas encore de retour sur cette version.</p>'}<form id="letter-feedback-form" data-letter="${safe(letter.id)}"><div class="field"><label for="letter-feedback">Qu’est-ce qu’il faut améliorer ?</label><textarea id="letter-feedback" name="text" rows="4" required maxlength="3000" placeholder="Ex. : accroche plus directe ; évite les formules trop solennelles."></textarea></div><label class="letter-global-check"><input type="checkbox" name="global" value="on"> Appliquer aussi ce retour à mes prochaines lettres</label><p class="field-help">Décoche si cette correction concerne uniquement cette offre. Si tu coches, 3abd met à jour le prompt global et son analyse ; tu pourras les modifier.</p><button class="btn btn-secondary" type="submit">Enregistrer le retour · <span id="feedback-price">Gratuit</span></button></form>${letter.feedback.length ? `<button class="btn btn-outline" type="button" data-letter-revise="${safe(letter.id)}">Créer une nouvelle version · ${creditLabel(revisionCost(letter))} →</button>` : ''}`;
}

const fileToBase64 = file => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file); });
function renderApplication(item) {
  const head = `${back()}${flash ? `<div class="alert alert-info" role="status">${safe(flash)}</div>` : ''}<div class="layout-header"><div>${heading(host(item.url), title(item), item.offre ? `${item.offre.entreprise}${item.offre.lieu ? ' · ' + item.offre.lieu : ''}` : item.url)}</div>${pill(item)}</div>${['cv', 'action'].includes(item.status) && item.creditReserved ? '<button class="btn btn-text" data-action="cancel">Arrêter ici et libérer les crédits réservés</button>' : ''}`;
  if (['queued', 'running', 'sending'].includes(item.status)) {
    const alertButton = 'Notification' in window && Notification.permission === 'default' ? '<button class="btn btn-outline" data-action="enable-alerts">Activer les alertes</button>' : '';
    const stopButton = item.status !== 'sending' ? `<div class="button-row" style="margin-bottom:14px"><button class="btn btn-danger" data-action="stop">■ Arrêter l’agent</button><button class="btn btn-outline" data-action="take">🖐 Prendre la main</button>${alertButton}</div>` : '<p class="footnote" style="margin-top:0">L’envoi ne peut plus être arrêté sans risque.</p>';
    return `${head}<div class="grid-live">${liveScreen(item)}<section class="card card-pad"><h2 class="section-title"><span class="spinner"></span> ${item.status === 'sending' ? 'Envoi en cours' : item.machineReveil ? 'Réveil de ta machine' : item.status === 'queued' ? 'En attente de l’agent' : 'L’agent travaille'}</h2>${stopButton}${timeline(item)}</section></div>`;
  }
  if (item.status === 'paused') {
    const providerError = item.pauseReason === 'provider';
    const title = providerError ? 'Service IA indisponible' : item.creditBudgetReached ? 'Budget de navigation atteint' : 'Agent arrêté';
    const description = providerError ? 'La page et le dossier sont conservés. Tu peux reprendre là où l’agent s’est arrêté. Rien n’a été envoyé.' : item.creditBudgetReached ? `L’agent est en pause. Tu peux autoriser une suite à ${item.navigationExtraPrice || 100} crédits, ou arrêter et libérer la réservation. Rien n’a été envoyé.` : 'Rien n’a été envoyé. Il est resté sur la page affichée.';
    const resumeLabel = item.creditBudgetReached ? `Poursuivre · ${item.navigationExtraPrice || 100} crédits` : item.creditReserved ? '▶ Reprendre sans nouveau débit' : `▶ Reprendre sur cette page · ${item.navigationResumePrice || 190} crédits`;
    return `${head}<div class="grid-live">${liveScreen(item)}<section class="card card-pad"><div class="alert"><strong>${title}</strong>${description}</div><div class="button-row"><button class="btn btn-primary" data-action="resume">${resumeLabel}</button><button class="btn btn-outline" data-action="take">🖐 Prendre la main</button><button class="btn btn-outline" data-action="relaunch">Recommencer depuis le début · ${credits?.prices.navigation || 190} crédits</button>${item.creditReserved ? '<button class="btn btn-text" data-action="cancel">Arrêter et libérer les crédits réservés</button>' : ''}</div><h2 class="section-title" style="margin-top:24px">Journal</h2>${timeline(item)}</section></div>`;
  }
  if (item.status === 'action') {
    const a = item.action || {};
    if (a.type === 'prise_de_main') {
      return `${head}<div class="grid-live">${liveScreen(item)}<section class="card card-pad"><div class="alert"><strong>L’agent te demande de prendre la main</strong>${safe(a.message)}</div><p class="lead" style="margin-bottom:16px">Tu pilotes son navigateur depuis ici. Ce que tu tapes va directement dans la page, sans passer par l’IA : c’est le bon moment pour un mot de passe ou un CAPTCHA.</p><div class="button-row"><button class="btn btn-primary" data-action="take">🖐 Prendre la main</button></div><h2 class="section-title" style="margin-top:24px">Journal</h2>${timeline(item)}</section></div>`;
    }
    if (a.type === 'questions' && a.questions?.length) {
      const fields = a.questions.map(q => `<div class="field question-field"><label>${safe(q.libelle)}${q.obligatoire ? ' <span class="req">*</span>' : ''}</label>${answerInput(q, `q:${q.cle}`, q.valeur || '')}${q.aide ? `<span class="field-help">${safe(q.aide)}</span>` : ''}${q.reutilisable ? `<label class="check-line"><input type="checkbox" name="r:${safe(q.cle)}" checked> Retenir pour mes prochaines candidatures</label>` : '<span class="field-help">Propre à cette offre : pas retenu.</span>'}</div>`).join('');
      return `${head}<div class="grid-live">${liveScreen(item)}<section class="card card-pad"><div class="alert"><strong>Le formulaire demande des informations que l’agent n’a pas</strong>${safe(a.message)}</div><form id="questions-form">${fields}<details class="answer-details"><summary>Ajouter une précision pour l’agent</summary><div class="field"><textarea name="note" rows="3" placeholder="Ex. : coche aussi la case newsletter."></textarea></div></details><p class="field-help">Tes réponses sont gardées dans Mon compte › « Mes réponses ». Jamais de mot de passe ici.</p><div class="button-row"><button class="btn btn-primary" type="submit">Envoyer et reprendre →</button><button class="btn btn-outline" type="button" data-action="take">🖐 Prendre la main</button></div></form><h2 class="section-title" style="margin-top:24px">Journal</h2>${timeline(item)}</section></div>`;
    }
    return `${head}<div class="grid-live">${liveScreen(item)}<section class="card card-pad"><div class="alert"><strong>L’agent a besoin de toi${a.type ? ` · ${safe(a.type)}` : ''}</strong>${safe(a.message)}</div>${a.question ? `<p class="lead" style="margin-bottom:16px">${safe(a.question)}</p>` : ''}<form id="answer-form"><div class="field"><label for="answer">Ta réponse à l’agent</label><textarea id="answer" name="text" required placeholder="Ex. : utilise la disponibilité « septembre 2027 »."></textarea><span class="field-help">Ne mets jamais de mot de passe ici : la gestion sécurisée des comptes arrive avec le ticket #18.</span></div><div class="button-row"><button class="btn btn-primary" type="submit">Envoyer la réponse et reprendre →</button><button class="btn btn-outline" type="button" data-action="take">🖐 Prendre la main</button></div></form><h2 class="section-title" style="margin-top:24px">Journal</h2>${timeline(item)}</section></div>`;
  }
  if (item.status === 'control') return renderControl(item, head);
  if (item.status === 'cv') return renderCvStep(item, head);
  if (item.status === 'review') {
    const r = item.report || {};
    return `${head}<div class="alert alert-info"><strong>Rien n’a été envoyé.</strong>${safe(r.resume || 'Le formulaire est rempli. Vérifie chaque valeur avant de valider.')}</div>
    <div class="grid-2"><section class="card card-pad"><h2 class="section-title">Ce qui serait envoyé</h2><table class="fields-table"><tbody>${(r.champs || []).map(c => `<tr><td>${safe(c.libelle)}</td><td>${safe(c.valeur)}</td></tr>`).join('')}</tbody></table>
    ${r.questions_sans_reponse?.length ? `<div class="alert"><strong>Laissé vide</strong>${r.questions_sans_reponse.map(safe).join('<br>')}</div>` : ''}
    ${item.cv?.fige ? `<div class="fact-row"><span>CV du dossier</span><span><a href="/api/applications/${safe(item.id)}/cv.pdf" target="_blank" rel="noopener">${safe(item.cv.nom)}</a>${['page', 'incertaine'].includes(item.cv.depose?.verification) ? ' · présence à vérifier sur le portail' : item.cv.depose ? ' · fichier sélectionné ✓' : ' · pas encore sélectionné'}</span></div>` : '<div class="fact-row"><span>CV du dossier</span><span>Aucun</span></div>'}<div class="fact-row"><span>Bouton d’envoi repéré</span><span>${safe(r.bouton_envoi)}</span></div><div class="fact-row"><span>Portail</span><span>${safe(host(item.url))}</span></div></section>
    <section class="card card-pad"><h2 class="section-title">Formulaire rempli par l’agent</h2>${item.captures?.length ? `<img class="proof" alt="Formulaire rempli" src="/api/captures/${safe(item.captures[item.captures.length - 1].name)}">` : '<p class="muted tiny">Pas de capture.</p>'}</section></div>
    <section class="card card-pad review-actions"><div class="button-row"><button class="btn btn-primary" data-action="approve">Valider et envoyer · sans crédits supplémentaires →</button><button class="btn btn-outline" data-action="take">🖐 Corriger moi-même dans le navigateur</button></div><p class="footnote">L’agent cliquera une seule fois sur « ${safe(r.bouton_envoi)} ». Sans confirmation claire du portail, le dossier passera en « envoi incertain », sans nouvelle tentative.</p></section>
    <details class="answer-details"><summary>Journal de l’agent</summary>${timeline(item)}</details>`;
  }
  const res = item.result || {};
  const icon = item.status === 'confirmed' ? ['confirm', '✓', 'Candidature confirmée.'] : item.status === 'uncertain' ? ['uncertain', '?', 'Envoi incertain.'] : ['uncertain', '!', item.status === 'failed' ? 'Candidature impossible.' : 'Travail interrompu.'];
  return `${head}<div class="grid-2"><section class="card card-pad"><div class="result-icon ${icon[0]}">${icon[1]}</div><h2 class="section-title">${icon[2]}</h2>
  ${item.status === 'confirmed' ? `<p class="lead">${safe(res.confirmation)}</p>${res.reference ? `<div class="metric-row"><div class="metric"><strong>${safe(res.reference)}</strong><span>Référence</span></div></div>` : ''}` : ''}
  ${item.status === 'uncertain' ? `<div class="alert"><strong>Que faire ?</strong>Vérifie ta boîte mail et ton compte sur le portail avant toute nouvelle action. 3abd ne renverra jamais automatiquement.${res.note ? '<br>' + safe(res.note) : ''}</div>` : ''}
  ${item.status === 'failed' ? `<p class="lead">${safe(res.raison)}</p>` : ''}
  <div class="button-row">${item.status === 'interrupted' && !item.submitAttempted ? '<button class="btn btn-primary" data-action="take">🖐 Prendre la main sur la page ouverte</button>' : ''}${['interrupted', 'failed'].includes(item.status) && !item.submitAttempted ? `<button class="btn btn-outline" data-action="relaunch">Relancer l’agent · ${credits?.prices.navigation || 190} crédits</button>` : ''}<button class="btn btn-outline" data-nav="new">Nouvelle candidature</button></div>${proofs(item)}</section>
  <section class="card card-pad"><h2 class="section-title">Journal</h2>${timeline(item)}</section></div>`;
}

async function go(next, id) {
  view = next; formError = '';
  if (id && id !== currentId) { currentId = id; current = null; } // le résumé de la liste ne suffit pas : squelette en attendant
  // Affichage immédiat avec ce qu'on a déjà, puis mise à jour dès que le serveur répond.
  if (view !== 'application' || current) render(); else appRoot.innerHTML = skeleton();
  window.scrollTo(0, 0);
  try {
    if (view === 'machine') { machine = await api('/api/machine'); scheduleMachinePoll(); }
    if (view === 'mailbox') [mailboxData, portalAccounts] = await Promise.all([api('/api/mailbox'), api('/api/portal-accounts')]);
    if (view === 'offers') await loadOffers();
    if (view === 'account' || view === 'new') {
      const [nextMe, nextProfile] = await Promise.all([api('/api/auth/me', { silent: true }), api('/api/account/profile')]);
      me = nextMe; csrf = me.csrf; profileData = nextProfile.profile;
      if (view === 'account') { [myAnswers, searchProfile, autoVeille] = await Promise.all([runTool('reponses_lister').catch(() => null), runTool('recherche_profil_lire'), api('/api/advisor/veille')]); searchHistory = showSearchHistory ? await runTool('recherche_profil_historique') : null; }
    }
    const [nextList, nextCurrent, nextCvs, nextPhoto, nextLetters, nextCredits, nextModels] = await Promise.all([
      api('/api/applications'),
      view === 'application' && currentId ? api(`/api/applications/${currentId}`) : null,
      view === 'cvs' || view === 'application' ? api('/api/cvs') : null,
      view === 'cvs' || view === 'application' ? api('/api/photo') : null,
      view === 'letters' ? api('/api/letters') : null,
      api('/api/credits'),
      view === 'models' ? api('/api/models') : null,
    ]);
    list = nextList; if (nextCurrent) current = nextCurrent; if (nextCvs) cvs = nextCvs; if (nextPhoto) photo = nextPhoto;
    if (nextLetters) lettersData = nextLetters;
    if (nextCredits) credits = nextCredits;
    if (nextModels) modelsData = nextModels;
    for (const item of list) if (!lastStatus.has(item.id)) lastStatus.set(item.id, item.status);
  } catch (error) { fail(error); }
  const typing = document.activeElement && ['TEXTAREA', 'INPUT', 'SELECT'].includes(document.activeElement.tagName) && appRoot.contains(document.activeElement);
  if (!typing) render();
}
function skeleton() {
  return `<div class="skeleton"><div class="sk sk-line w30"></div><div class="sk sk-title"></div><div class="grid-2" style="margin-top:28px"><div class="sk sk-card"></div><div class="sk sk-card"></div></div></div>`;
}

async function control(body, label) {
  const status = document.getElementById('control-status');
  if (status) status.textContent = `${label}…`;
  try {
    await api(`/api/applications/${currentId}/control`, { method: 'POST', body });
    if (status) status.textContent = `${label} : fait.`;
    loadLiveShot();
  } catch (error) { if (status) status.textContent = error.message; }
}

document.addEventListener('click', async event => {
  const letterSelect = event.target.closest('[data-letter-select]');
  if (letterSelect) { selectedLetterId = letterSelect.dataset.letterSelect; render(); return; }
  const exampleDelete = event.target.closest('[data-example-delete]');
  if (exampleDelete) {
    const restore = busy(exampleDelete, 'Retrait…');
    try { await api(`/api/letter-examples/${exampleDelete.dataset.exampleDelete}`, { method: 'DELETE' }); toast('Exemple retiré. Les lettres déjà écrites restent inchangées.'); return go('letters'); }
    catch (error) { restore(); return fail(error); }
  }
  const promptVersion = event.target.closest('[data-prompt-version]');
  if (promptVersion) {
    try { historicalPrompt = await api(`/api/letter-prompt/${promptVersion.dataset.promptVersion}`); render(); document.querySelector('.letter-history-preview')?.scrollIntoView({ block: 'nearest' }); }
    catch (error) { fail(error); }
    return;
  }
  const promptRestore = event.target.closest('[data-prompt-restore]');
  if (promptRestore) {
    const restore = busy(promptRestore, 'Restauration…');
    try { await api('/api/letter-prompt/restore', { method: 'POST', body: { version: Number(promptRestore.dataset.promptRestore), baseVersion: lettersData.prompt.version } }); historicalPrompt = null; toast('Ancien contenu restauré dans une nouvelle version.'); return go('letters'); }
    catch (error) { restore(); return fail(error); }
  }
  if (event.target.closest('[data-prompt-download]')) {
    const blob = new Blob([lettersData.prompt.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `3abd-prompt-lettres-v${lettersData.prompt.version}.md`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); return;
  }
  const revise = event.target.closest('[data-letter-revise]');
  if (revise) {
    const parent = lettersData.letters.find(letter => letter.id === revise.dataset.letterRevise);
    if (!parent) return;
    const restore = busy(revise, 'Rédaction…');
    try { revise.dataset.requestId ||= crypto.randomUUID(); const letter = await api('/api/letters', { method: 'POST', timeout: 150000, body: { requestId: revise.dataset.requestId, parentId: parent.id, applicationId: parent.applicationId, title: parent.offer.title, company: parent.offer.company, description: parent.offer.description, exampleIds: parent.exampleIds } }); selectedLetterId = letter.id; toast('Nouvelle version créée. Compare-la avec la précédente.'); return go('letters'); }
    catch (error) { restore(); return fail(error); }
  }
  const shot = event.target.closest('#live-shot.clickable');
  if (shot) {
    const box = shot.getBoundingClientRect();
    const fx = (event.clientX - box.left) / box.width; const fy = (event.clientY - box.top) / box.height;
    const dot = document.getElementById('click-dot');
    if (dot) { dot.style.left = `${fx * 100}%`; dot.style.top = `${fy * 100}%`; dot.hidden = false; setTimeout(() => { dot.hidden = true; }, 900); }
    return control({ op: 'click', fx, fy }, 'Clic');
  }
  const cvEdit = event.target.closest('[data-cv-edit]');
  const photoAction = event.target.closest('[data-photo-action]');
  if (photoAction) {
    const action = photoAction.dataset.photoAction;
    if (action === 'delete' && !confirm('Supprimer ta photo et la version sans arrière-plan ? Les CV déjà créés restent inchangés.')) return;
    const restore = busy(photoAction, action === 'delete' ? 'Suppression…' : 'Retrait du fond…');
    try { photo = await api('/api/photo', { method: 'POST', timeout: 180000, body: { action } }); photoVersion = Date.now(); toast(action === 'delete' ? 'Photo supprimée.' : 'Fond retiré. Compare les deux versions avant de choisir.'); return go('cvs'); }
    catch (error) { restore(); return fail(error); }
  }
  if (cvEdit) { editingCv = cvEdit.dataset.cvEdit; return render(); }
  if (event.target.closest('[data-cv-cancel]')) { editingCv = null; return render(); }
  const cvDelete = event.target.closest('[data-cv-delete]');
  if (cvDelete) {
    const restore = busy(cvDelete, 'Retrait…');
    try { await api(`/api/cvs/${cvDelete.dataset.cvDelete}/delete`, { method: 'POST', body: {} }); toast('CV retiré de ta bibliothèque.'); }
    catch (error) { restore(); return fail(error); }
    return go('cvs');
  }
  const cvAction = event.target.closest('[data-cv-action]');
  if (cvAction) {
    const action = cvAction.dataset.cvAction;
    const body = action === 'use' ? { action: 'use', cvId: cvAction.dataset.cvId } : action === 'use-selected' ? { action: 'use', cvId: document.getElementById('cv-choice').value } : { action };
    const restore = busy(cvAction, action === 'skip' ? 'On continue…' : 'Préparation…');
    try {
      current = await api(`/api/applications/${currentId}/cv`, { method: 'POST', body });
      toast(action === 'skip' ? 'Tu continues sans CV. L’agent reprend.' : 'CV choisi. L’agent reprend la candidature.');
    } catch (error) { restore(); return fail(error); }
    return go('application');
  }
  const key = event.target.closest('[data-key]');
  if (key) return control({ op: 'key', key: key.dataset.key }, key.textContent.trim());
  const authLink = event.target.closest('[data-auth]');
  if (authLink) { history.replaceState(null, '', '/'); return showAuth(authLink.dataset.auth); }
  const accountAction = event.target.closest('[data-account]');
  if (accountAction) return runAccountAction(accountAction);
  const nav = event.target.closest('[data-nav]');
  if (nav) { flash = ''; return go(nav.dataset.nav); }
  const open = event.target.closest('[data-open]');
  if (open) { flash = ''; return go('application', open.dataset.open); }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'mailbox-connect') {
    try { const result = await api('/api/mailbox/connect', { method: 'POST' }); location.assign(result.url); }
    catch (error) { fail(error); }
    return;
  }
  if (action === 'mailbox-disconnect') {
    if (!confirm('Déconnecter Gmail de 3abd ? Les comptes portail enregistrés restent dans ton coffre.')) return;
    try { mailboxData = await api('/api/mailbox/disconnect', { method: 'POST' }); me = await api('/api/auth/me'); csrf = me.csrf; toast('Gmail déconnecté de 3abd.'); render(); }
    catch (error) { fail(error); }
    return;
  }
  if (action === 'portal-delete') {
    if (!confirm('Supprimer ce mot de passe enregistré ? Cette action ne supprime pas le compte sur le portail.')) return;
    try { await api(`/api/portal-accounts/${button.dataset.id}`, { method: 'DELETE' }); return go('mailbox'); }
    catch (error) { fail(error); return; }
  }
  if (action === 'portal-reveal') {
    const password = prompt('Saisis ton mot de passe 3abd pour afficher cet accès.');
    if (!password) return;
    try {
      const result = await api(`/api/portal-accounts/${button.dataset.id}/reveal`, { method: 'POST', body: { password } });
      const field = document.querySelector(`[data-secret="${button.dataset.id}"]`);
      if (field) { field.value = result.password; field.hidden = false; field.type = 'text'; setTimeout(() => { field.value = ''; field.hidden = true; }, 20000); }
    } catch (error) { fail(error); }
    return;
  }
  if (action === 'enable-alerts') {
    try {
      const permission = await Notification.requestPermission();
      toast(permission === 'granted' ? 'Alertes du navigateur activées.' : 'Tu verras toujours les actions requises dans le dashboard.', 'info');
    } catch { toast('Les alertes du navigateur ne sont pas disponibles ici. Le dashboard affichera les actions requises.', 'info'); }
    render(); return;
  }
  if (action === 'offers-filter') { offersFilter = button.dataset.filter; return render(); }
  if (['offer-apply', 'offer-refuse', 'offer-reset', 'piste-toggle'].includes(action)) {
    const restore = busy(button);
    try {
      if (action === 'offer-apply') {
        const offre = offersData.find(o => o.id === button.dataset.id);
        const created = await api('/api/applications', { method: 'POST', body: { url: offre.url } });
        await runTool('offre_statut', { offreId: offre.id, statut: 'postulee', raison: 'Lancée depuis le dashboard' });
        return go('application', created.id);
      }
      if (action === 'offer-refuse') {
        const raison = prompt('Pourquoi cette offre ne t’intéresse pas ? (l’agent en tiendra compte)') || '';
        const offre = offersData.find(o => o.id === button.dataset.id);
        await runTool('offre_statut', { offreId: offre.id, statut: 'refusee', ...(raison ? { raison } : {}) });
        if (raison) await runTool('recherche_profil_modifier', { refus_ajouter: [{ offre: `${offre.titre} · ${offre.entreprise || ''}`.slice(0, 200), raison }], raison: 'Offre refusée dans le dashboard' });
      }
      if (action === 'offer-reset') await runTool('offre_statut', { offreId: button.dataset.id, statut: 'nouvelle' });
      if (action === 'piste-toggle') await runTool('piste_regler', { cible: button.dataset.cible, type: button.dataset.type, etat: button.dataset.etat });
      await loadOffers(); render();
    } catch (error) { restore(); fail(error); }
    return;
  }
  if (action === 'answer-delete') {
    try { await runTool('reponse_supprimer', { cle: button.dataset.cle }); myAnswers = await runTool('reponses_lister'); toast('Réponse supprimée : l’agent reposera la question.'); render(); } catch (error) { fail(error); }
    return;
  }
  if (action === 'sp-history') { showSearchHistory = !showSearchHistory; searchHistory = showSearchHistory ? await runTool('recherche_profil_historique') : null; return render(); }
  if (action === 'veille-toggle') {
    const restore = busy(button, 'Enregistrement…');
    try { autoVeille = await api('/api/advisor/veille', { method: 'POST', body: { enabled: button.dataset.enabled === 'true' } }); toast(autoVeille.enabled ? 'Recherche automatique activée.' : 'Recherche automatique désactivée.', 'success'); render(); }
    catch (error) { restore(); fail(error); }
    return;
  }
  if (action === 'sp-restore') {
    const restore = busy(button, 'Retour…');
    try { searchProfile = await runTool('recherche_profil_restaurer', { version: Number(button.dataset.version), raison: 'Choisi dans le dashboard' }); searchHistory = await runTool('recherche_profil_historique'); toast('Version restaurée.'); render(); }
    catch (error) { restore(); fail(error); }
    return;
  }
  if (action === 'sample') { document.getElementById('offer-url').value = 'https://httpbin.org/forms/post'; toast('Lien du formulaire de test ajouté.', 'info', 2500); return; }
  if (action === 'open-machine') return openMachine(button, !machine?.google?.ready);
  if (action === 'google-connect') return openMachine(button, true);
  if (action === 'google-check') {
    const restore = busy(button, 'Vérification…');
    const slot = document.getElementById('machine-frame-slot'); if (slot) slot.innerHTML = '';
    const modal = document.getElementById('machine-modal'); if (modal) modal.hidden = true;
    try {
      const state = await api('/api/machine/google/check', { method: 'POST', timeout: 30000 });
      machine = await api('/api/machine');
      me = await api('/api/auth/me'); csrf = me.csrf;
      toast(state.ready ? 'Connexion Google vérifiée sur ta machine.' : state.uncertain ? 'Vérification non concluante. Réessaie dans quelques instants.' : 'Google ne semble pas encore connecté dans ta machine.', state.ready ? 'success' : 'info');
      render();
    } catch (error) { restore(); fail(error); }
    return;
  }
  if (action === 'close-machine') { document.getElementById('machine-frame-slot').innerHTML = ''; document.getElementById('machine-modal').hidden = true; return; }
  if (action === 'hide-modal') { const m = document.getElementById('vnc-modal'); if (m) m.hidden = true; return; }
  if (action === 'open-modal') { const m = document.getElementById('vnc-modal'); if (m) m.hidden = false; return; }
  const ACTIONS = {
    take: { path: 'control', body: () => ({ op: 'take' }), label: 'Prise de main…', done: 'Tu as la main sur le navigateur de l’agent.' },
    stop: { path: 'stop', body: () => ({}), label: 'Arrêt…', done: 'Arrêt demandé. Rien n’a été envoyé.', kind: 'info' },
    cancel: { path: 'cancel', body: () => ({}), label: 'Libération…', done: 'Travail arrêté. Les crédits réservés sont disponibles.', kind: 'info' },
    resume: { path: 'resume', body: () => ({}), label: 'Reprise…', done: 'L’agent reprend où il en était.' },
    relaunch: { path: 'relaunch', body: () => ({}), label: 'Relance…', done: 'Dossier relancé depuis le début.' },
    approve: { path: 'approve', body: () => ({ reportHash: current.reportHash }), label: 'Validation…', done: 'Dossier validé : l’agent envoie une seule fois.' },
  };
  const spec = ACTIONS[action];
  if (!spec) return;
  const restore = busy(button, spec.label);
  try {
    current = await api(`/api/applications/${currentId}/${spec.path}`, { method: 'POST', body: spec.body() });
    flash = '';
    // Page restée sur un ancien état : l'agent avait déjà fini ou attend une action de ta part.
    if (action === 'stop' && !['running', 'queued', 'paused'].includes(current.status)) toast('L’agent n’était plus en train de travailler : voici où en est le dossier.', 'info');
    else toast(spec.done, spec.kind || 'success');
  } catch (error) { restore(); return fail(error); }
  return go('application');
});

document.addEventListener('change', event => {
  const modelForm = event.target.closest('.model-form');
  if (modelForm && modelsData) {
    const stage = modelForm.dataset.stage, model = modelForm.elements.model.value, effort = modelForm.elements.effort.value;
    const price = modelsData.prices[stage]?.[model]?.[effort];
    const label = modelForm.closest('.model-stage')?.querySelector('[data-price-for]');
    if (label && price) label.textContent = creditLabel(price);
    for (const option of modelForm.elements.model.options) {
      const info = modelsData.models.find(item => item.id === option.value);
      if (info) option.textContent = `${info.provider} · ${info.label}${info.recommended.includes(stage) ? ' ★ conseillé' : ''} · ${modelsData.prices[stage][info.id][effort]} crédits${modelsData.available[stage][info.id] ? '' : ' · à configurer'}`;
    }
  }
  if (event.target.id === 'show-text') { const input = document.getElementById('type-text'); if (input) input.type = event.target.checked ? 'text' : 'password'; }
  if (event.target.id === 'letter-offer') {
    letterOfferId = event.target.value;
    const offer = list.find(item => item.id === letterOfferId)?.offre;
    document.getElementById('letter-title').value = offer?.intitule || '';
    document.getElementById('letter-company').value = offer?.entreprise || '';
    document.getElementById('letter-description').value = offer?.resume || '';
  }
  if (event.target.name === 'global' && event.target.closest('#letter-feedback-form')) {
    const letter = lettersData.letters.find(x => x.id === event.target.closest('form').dataset.letter);
    const price = document.getElementById('feedback-price');
    if (price && letter) price.textContent = event.target.checked ? creditLabel(globalFeedbackCost(letter)) : 'Gratuit';
  }
});

const SUBMIT_LABELS = {
  'signin-form': 'Connexion…', 'signup-form': 'Création du compte…', 'forgot-form': 'Envoi…', 'reset-form': 'Enregistrement…',
  'profile-form': 'Enregistrement…', 'sp-form': 'Rédaction par l’IA…', 'password-form': 'Changement…', 'delete-form': 'Suppression…', 'offer-form': 'Lancement de l’agent…', 'cv-upload-form': 'Lecture du CV par l’IA…', 'cv-elsewhere-form': 'Lecture et réévaluation…',
  'cv-text-form': 'Mise en page…', 'photo-upload-form': 'Préparation de la photo…', 'release-form': 'L’agent reprend…', 'answer-form': 'Envoi de ta réponse…', 'questions-form': 'Envoi de tes réponses…', 'answer-add-form': 'Ajout…', 'type-form': 'Saisie…',
  'letter-example-form': 'Enregistrement…', 'letter-generate-form': 'Rédaction…', 'letter-feedback-form': 'Analyse du retour…', 'letter-prompt-form': 'Enregistrement…',
};

document.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form, event.submitter?.name ? event.submitter : undefined));
  const button = event.submitter || form.querySelector('button[type=submit]');
  const label = SUBMIT_LABELS[form.id] || (form.classList.contains('cv-edit-form') ? 'Enregistrement…' : form.classList.contains('cv-generate-form') ? 'Lancement de la génération…' : null);
  const restore = busy(button, label);
  try {
    if (form.classList.contains('model-form')) {
      await api('/api/models', { method: 'POST', body: { stage: form.dataset.stage, model: data.model, effort: data.effort } });
      toast('Choix enregistré pour les prochaines actions.'); return go('models');
    }
    if (form.id === 'letter-example-form') {
      await api('/api/letter-examples', { method: 'POST', body: { title: data.title, context: data.context, text: data.text } });
      toast('Exemple ajouté à ta bibliothèque.'); return go('letters');
    }
    if (form.id === 'letter-generate-form') {
      const exampleIds = new FormData(form).getAll('exampleIds');
      if (exampleIds.length > 5) throw new Error('Choisis au maximum 5 exemples.');
      form.dataset.requestId ||= crypto.randomUUID();
      const letter = await api('/api/letters', { method: 'POST', timeout: 150000, body: { requestId: form.dataset.requestId, applicationId: data.applicationId || null, title: data.title, company: data.company, description: data.description, instructions: data.instructions, exampleIds } });
      selectedLetterId = letter.id; toast('Lettre créée. Lis-la et donne ton retour.'); return go('letters');
    }
    if (form.id === 'letter-feedback-form') {
      form.dataset.requestId ||= crypto.randomUUID();
      const result = await api(`/api/letters/${form.dataset.letter}/feedback`, { method: 'POST', timeout: 150000, body: { requestId: form.dataset.requestId, text: data.text, global: data.global === 'on' } });
      selectedLetterId = result.letter.id; toast(result.prompt ? `Retour enregistré et prompt global mis à jour en version ${result.prompt.version}.` : 'Retour enregistré pour cette lettre.'); return go('letters');
    }
    if (form.id === 'letter-prompt-form') {
      await api('/api/letter-prompt', { method: 'POST', body: { markdown: data.markdown, reason: data.reason, baseVersion: lettersData.prompt.version } });
      historicalPrompt = null; toast('Nouvelle version du prompt global enregistrée.'); return go('letters');
    }
    if (await handleAccountForm(form, data, restore)) return;
    if (form.id === 'offer-form') {
      const created = await api('/api/applications', { method: 'POST', body: { url: data.url } });
      if (created.existed) toast('Cette offre a déjà un dossier : 3abd le rouvre au lieu d’en créer un second.', 'info', 6000);
      else toast('Candidature lancée : l’agent ouvre l’offre.');
      current = created; return go('application', created.id);
    }
    if (form.id === 'photo-upload-form') {
      const file = form.querySelector('input[type=file]').files[0];
      if (!file) throw new Error('Choisis une photo.');
      if (file.size > 5 * 1024 * 1024) throw new Error('Cette photo dépasse 5 Mo.');
      photo = await api('/api/photo', { method: 'POST', body: { data: await fileToBase64(file) } });
      photoVersion = Date.now(); toast('Photo enregistrée. Elle sera proposée lors de la génération.'); return go('cvs');
    }
    if (form.id === 'cv-upload-form' || form.id === 'cv-elsewhere-form') {
      const file = form.querySelector('input[type=file]').files[0];
      if (!file) { restore(); return toast('Choisis d’abord un fichier PDF.', 'error'); }
      if (file.size > 5 * 1024 * 1024) { restore(); return toast('Ce PDF dépasse 5 Mo.', 'error'); }
      const added = await api('/api/cvs', { method: 'POST', timeout: 150000, body: { nom: data.nom || file.name.replace(/\.pdf$/i, ''), data: await fileToBase64(file) } });
      if (form.id === 'cv-elsewhere-form') {
        await api(`/api/applications/${currentId}/cv`, { method: 'POST', timeout: 150000, body: { action: 'reevaluate' } });
        toast('CV ajouté et réévalué pour cette offre.'); return go('application');
      }
      editingCv = added.id; toast(added.fiche ? 'CV ajouté. Vérifie sa fiche puis enregistre-la.' : 'CV ajouté.'); return go('cvs');
    }
    if (form.id === 'cv-text-form') {
      const added = await api('/api/cvs', { method: 'POST', timeout: 150000, body: { nom: data.nom, texte: data.texte } });
      editingCv = added.id; toast('CV mis en page et ajouté. Vérifie sa fiche.'); return go('cvs');
    }
    if (form.classList.contains('cv-edit-form')) {
      await api(`/api/cvs/${form.dataset.cv}`, { method: 'POST', body: { nom: data.nom, fiche: { titre: data.titre, resume: data.resume, postes_vises: data.postes_vises, competences: data.competences, faits: data.faits, langue: data.langue } } });
      editingCv = null; toast('Fiche enregistrée.'); return go('cvs');
    }
    if (form.classList.contains('cv-generate-form')) {
      current = await api(`/api/applications/${currentId}/cv`, { method: 'POST', body: { action: 'generate', instructions: data.instructions, photoChoix: data.photoChoix === '1', avecPhoto: data.avecPhoto === 'on', photoVariante: data.photoVariante } });
      toast('Génération lancée : ton CV adapté arrive dans quelques secondes.', 'info'); return go('application');
    }
    if (form.id === 'type-form') {
      const input = document.getElementById('type-text');
      await control({ op: 'text', text: input.value }, 'Saisie');
      input.value = ''; restore(); return;
    }
    if (form.id === 'release-form') {
      current = await api(`/api/applications/${currentId}/control`, { method: 'POST', body: { op: 'release', note: data.note } });
      toast('Tu as rendu la main : l’agent reprend.'); return go('application');
    }
    if (form.id === 'questions-form') {
      const values = {}; const remember = {};
      for (const q of current.action?.questions || []) { values[q.cle] = data[`q:${q.cle}`] || ''; if (q.reutilisable) remember[q.cle] = data[`r:${q.cle}`] === 'on'; }
      current = await runTool('dossier_repondre_questions', { dossierId: currentId, reponses: values, retenir: remember, ...(data.note ? { note: data.note } : {}) });
      toast('Réponses transmises : l’agent reprend.'); return go('application');
    }
    if (form.classList.contains('answer-edit-form')) {
      const a = (myAnswers || []).find(x => x.cle === form.dataset.cle);
      await runTool('reponse_definir', { cle: a.cle, libelle: a.libelle, type: a.type, ...(a.options ? { options: a.options } : {}), valeur: String(data.valeur || '') });
      myAnswers = await runTool('reponses_lister'); toast('Réponse enregistrée.'); return render();
    }
    if (form.id === 'answer-add-form') {
      await runTool('reponse_definir', { cle: data.libelle, libelle: data.libelle, valeur: data.valeur });
      myAnswers = await runTool('reponses_lister'); toast('Réponse ajoutée.'); return render();
    }
    if (form.id === 'answer-form') {
      current = await api(`/api/applications/${currentId}/answer`, { method: 'POST', body: { text: data.text } });
      toast('Réponse transmise : l’agent reprend.'); return go('application');
    }
    restore();
  } catch (error) {
    restore();
    if (error.message === 'login') return;
    fail(error);
  }
});

// Annonce les changements d'état importants des dossiers (venant de l'agent).
const lastStatus = new Map();
const STATUS_TOASTS = {
  review: ['Dossier prêt à relire', 'success'], action: ['L’agent a besoin de toi', 'info'], cv: ['CV à revoir avant de continuer', 'info'],
  confirmed: ['Candidature confirmée par le portail', 'success'], uncertain: ['Envoi incertain : vérifie le portail', 'error'],
  failed: ['Candidature impossible', 'error'], interrupted: ['L’agent s’est arrêté sur une erreur', 'error'],
};
function announceChanges(items) {
  for (const item of items) {
    const before = lastStatus.get(item.id);
    if (before && before !== item.status && STATUS_TOASTS[item.status]) {
      const [text, kind] = STATUS_TOASTS[item.status];
      const message = item.status === 'action' ? item.action?.message || text : `${text} · ${item.offre?.intitule || host(item.url)}`;
      toast(message, kind, item.status === 'action' ? 15000 : 6000);
      if (item.status === 'action' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          const notice = new Notification('3abd · Action requise', { body: message, tag: `3abd-${item.id}` });
          notice.onclick = () => { window.focus(); go('application', item.id); notice.close(); };
        } catch { /* la bannière du dashboard reste visible */ }
      }
    }
    lastStatus.set(item.id, item.status);
  }
}

function connectStream() {
  const source = new EventSource('/api/stream');
  let pending = null;
  source.onmessage = async message => {
    const { id, kind } = JSON.parse(message.data);
    if (id === 'cvs') { if (view === 'cvs' && !editingCv) { try { cvs = await api('/api/cvs', { silent: true }); render(); } catch {} } return; }
    if (kind === 'capture') {
      if (view === 'application' && id === currentId) loadLiveShot();
      return;
    }
    clearTimeout(pending);
    pending = setTimeout(async () => {
      const before = current?.status;
      // Saisie en cours ou prise de main : on ne redessine pas. Un simple clic sur l'écran de l'agent (vue seule) ne bloque rien.
      const focused = document.activeElement;
      const typing = focused && (['TEXTAREA', 'INPUT', 'SELECT'].includes(focused.tagName) || (focused.tagName === 'IFRAME' && !focused.classList.contains('vnc-frame')));
      try { const before = list; await Promise.all([refreshList(), refreshCredits()]); if (before.length || lastStatus.size) announceChanges(list); else list.forEach(i => lastStatus.set(i.id, i.status)); if (view === 'application' && id === currentId) await refreshCurrent(); } catch { return; }
      // Formulaire de questions en cours de remplissage : on garde la saisie tant que le dossier attend toujours.
      const keepForm = view === 'application' && id === currentId && before === current?.status && document.getElementById('questions-form');
      const keepFrame = keepForm || (vnc && view === 'application' && id === currentId && before === current?.status && document.querySelector('iframe.vnc-frame, iframe.vnc-frame-full'));
      if (keepFrame) { document.querySelectorAll('.timeline-slot').forEach(slot => { slot.outerHTML = timeline(current); }); }
      else if (!typing) render(); else { const badge = document.getElementById('review-count'); if (badge) { const c = list.filter(i => ['review', 'action'].includes(i.status)).length; badge.textContent = c; badge.hidden = !c; } }
    }, 250);
  };
}

// ——— Comptes : formulaires et actions ———
async function handleAccountForm(form, data, restore) {
  const authCall = (path, body) => api(path, { method: 'POST', body, auth: true });
  try {
    if (form.id === 'signin-form') {
      authState.email = data.email;
      const result = await authCall('/api/auth/login', { email: data.email, password: data.password });
      me = result; csrf = result.csrf; authScreen = null; profileData = null;
      if (!me.user.verified) { showAuth('pending'); return true; }
      await enter(); toast('Bienvenue sur 3abd.'); return true;
    }
    if (form.id === 'signup-form') {
      authState.email = data.email;
      const result = await authCall('/api/auth/signup', { email: data.email, password: data.password, consent: data.consent === 'on' });
      showAuth('login', { notice: result.message }); return true;
    }
    if (form.id === 'forgot-form') {
      authState.email = data.email;
      const result = await authCall('/api/auth/forgot', { email: data.email });
      showAuth('forgot', { notice: result.message }); return true;
    }
    if (form.id === 'reset-form') {
      const result = await authCall('/api/auth/reset', { token: authToken, password: data.password });
      authToken = null; history.replaceState(null, '', '/'); showAuth('login', { notice: result.message }); return true;
    }
    if (form.id === 'piste-form') {
      const etat = data.etat === 'exclue' ? 'exclue' : 'active';
      await runTool('piste_regler', { cible: data.cible, type: 'site', etat, note: etat === 'exclue' ? 'Exclu par l’étudiant' : 'Ajouté par l’étudiant' });
      await loadOffers(); toast(etat === 'exclue' ? 'Site exclu : l’agent ne le consultera plus.' : 'Site ajouté aux pistes de l’agent.'); restore(); render(); return true;
    }
    if (form.id === 'sp-form') {
      const result = await runTool('recherche_profil_rediger', data.consignes ? { consignes: data.consignes } : {});
      searchProfile = result; if (showSearchHistory) searchHistory = await runTool('recherche_profil_historique');
      toast(result.questions?.length ? `Profil mis à jour. Pour l’affiner : ${result.questions.join(' ')}` : 'Profil de recherche mis à jour.', 'success');
      restore(); render(); return true;
    }
    if (form.id === 'profile-form') {
      const result = await api('/api/account/profile', { method: 'POST', body: { profile: profileFromForm(data) } });
      profileData = result.profile; me = await api('/api/auth/me', { silent: true });
      toast(result.complete ? 'Profil enregistré.' : 'Profil enregistré. Il manque encore des champs marqués *.', result.complete ? 'success' : 'info');
      restore(); render(); return true;
    }
    if (form.id === 'password-form') {
      const result = await api('/api/auth/password', { method: 'POST', body: { current: data.current, password: data.password } });
      csrf = result.csrf; toast(result.message); form.reset(); restore(); return true;
    }
    if (form.id === 'delete-form') {
      await api('/api/account/delete', { method: 'POST', body: { password: data.password, confirm: data.confirm } });
      me = null; csrf = ''; showAuth('login', { notice: 'Ton compte et tes données ont été supprimés.' }); return true;
    }
  } catch (error) {
    restore();
    if (error.message === 'login') return true;
    if (authScreen) { showAuth(authScreen, { error: error.message }); return true; }
    fail(error); return true;
  }
  return false;
}

async function runAccountAction(button) {
  const action = button.dataset.account;
  const restore = busy(button);
  try {
    if (action === 'logout' || action === 'logout-all') {
      await api(`/api/auth/${action}`, { method: 'POST', auth: true }).catch(() => {});
      me = null; csrf = ''; profileData = null; location.href = '/';
      return;
    }
    if (action === 'resend') { const r = await api('/api/auth/resend', { method: 'POST', auth: true }); showAuth('pending', { notice: r.message }); return; }
    if (action === 'check') {
      me = await api('/api/auth/me', { silent: true, auth: true }); csrf = me.csrf;
      if (me.user.verified) { authScreen = null; await enter(); toast('Adresse confirmée. Bienvenue !'); }
      else showAuth('pending', { error: 'Ton adresse n’est pas encore confirmée.' });
      return;
    }
  } catch (error) { if (authScreen) showAuth(authScreen, { error: error.message }); else fail(error); }
  finally { restore(); }
}

let booted = false;
async function boot() {
  if (booted) return;
  booted = true;
  try { const session = await api('/api/session'); vnc = Boolean(session.vnc); cvAvailable = Boolean(session.cv); } catch {}
  await refreshHealth(); setInterval(refreshHealth, 30000);
  connectStream();
}
async function enter() {
  authScreen = null;
  await refreshMe();
  await boot();
  mountAdvisor({ api, go, toast });
  await go('new');
}

(async function start() {
  // Liens reçus par e-mail : le jeton est dans le fragment (#jeton=…), jamais envoyé dans les journaux du serveur.
  const token = new URLSearchParams(location.hash.slice(1)).get('jeton');
  if (location.pathname === '/verifier' && token) {
    history.replaceState(null, '', '/verifier');
    showAuth('verifying');
    try { const r = await api('/api/auth/verify', { method: 'POST', body: { token }, auth: true }); showAuth('verifying', { notice: r.message }); }
    catch (error) { showAuth('verifying', { error: error.message }); }
    try { await api('/api/auth/me', { silent: true, auth: true }); history.replaceState(null, '', '/'); await enter(); } catch { /* reste sur l'écran de confirmation */ }
    return;
  }
  if (location.pathname === '/reinitialiser' && token) { authToken = token; history.replaceState(null, '', '/reinitialiser'); return showAuth('reset'); }
  try { await refreshMe(); } catch { if (!authScreen) showAuth(location.pathname === '/inscription' ? 'signup' : 'login'); return; }
  await enter();
  const gmailResult = new URLSearchParams(location.search).get('gmail');
  if (gmailResult) {
    history.replaceState(null, '', '/'); await go('mailbox');
    toast(gmailResult === 'connected' ? 'Gmail connecté à 3abd.' : gmailResult === 'cancelled' ? 'Connexion Gmail annulée.' : 'Connexion Gmail impossible. Réessaie depuis cette page.', gmailResult === 'connected' ? 'success' : 'error');
  }
})();
