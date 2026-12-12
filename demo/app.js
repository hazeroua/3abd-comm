const STORAGE_KEY = '3abd-demo-v1';
const appRoot = document.getElementById('app');
const sample = {
  url: 'https://recrutement.example/offres/assistant-marketing',
  title: 'Assistant marketing', company: 'Nova Conseil', location: 'Paris',
  account: true, outcome: 'confirmed',
};

let state = readState();
let view = state.currentId ? 'application' : 'new';
let draft = { url: '', title: '', company: '', location: '', account: false, outcome: 'confirmed' };
let documentTab = 'cv';
let editing = false;
let accountMode = 'create';
let formError = '';
let flash = '';
const scheduled = new Map();

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.applications)) return saved;
  } catch { /* Start a fresh demo. */ }
  return { applications: [], currentId: null };
}
function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function current() { return state.applications.find(item => item.id === state.currentId) || null; }
function safe(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
function canonical(url) { const parsed = new URL(url); return `${parsed.origin}${parsed.pathname.replace(/\/$/, '')}${parsed.search}`; }
function initials(name) { return String(name || 'O').trim().slice(0, 1).toUpperCase(); }
function time() { return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
function addEvent(item, title, detail) { item.events.unshift({ at: time(), title, detail }); save(); }
function statusLabel(item) {
  return { running: 'En cours', action: 'Action requise', review: 'À relire', sending: 'Envoi en cours', confirmed: 'Confirmé · démo', uncertain: 'Envoi incertain · démo' }[item.status] || 'En cours';
}
function statusClass(item) {
  return { running: 'pill-progress', action: 'pill-action', review: 'pill-review', sending: 'pill-progress', confirmed: 'pill-confirm', uncertain: 'pill-uncertain' }[item.status] || 'pill-progress';
}
function pill(item) { return `<span class="pill ${statusClass(item)}">${statusLabel(item)}</span>`; }
function heading(kicker, title, lead) { return `<div class="page-heading"><p class="eyebrow">${safe(kicker)}</p><h1 class="page-title">${safe(title)}</h1><p class="lead">${safe(lead)}</p></div>`; }
function back(action = 'applications', label = 'Mes candidatures') { return `<button type="button" class="back-link" data-action="${action}">← ${safe(label)}</button>`; }
function demoNotice() { return `<div class="alert alert-demo"><strong>Parcours de démonstration</strong>OpenClaw, les documents et l'envoi sont simulés. Aucun site de recrutement n'est contacté.</div>`; }
function render() {
  const item = current();
  if (view === 'new') appRoot.innerHTML = renderNew();
  else if (view === 'preview') appRoot.innerHTML = renderPreview();
  else if (view === 'review-list') appRoot.innerHTML = renderReviewList();
  else if (view === 'applications') appRoot.innerHTML = renderApplications();
  else if (!item) { view = 'new'; appRoot.innerHTML = renderNew(); }
  else if (item.phase === 'account') appRoot.innerHTML = renderAccount(item);
  else if (item.phase === 'verify') appRoot.innerHTML = renderVerify(item);
  else if (item.phase === 'review') appRoot.innerHTML = renderReview(item);
  else if (item.phase === 'sending') appRoot.innerHTML = renderSending(item);
  else if (item.phase === 'confirmed' || item.phase === 'uncertain') appRoot.innerHTML = renderResult(item);
  else appRoot.innerHTML = renderActivity(item);
  if (flash && view === 'application' && item) { appRoot.insertAdjacentHTML('afterbegin', `<div class="alert alert-info" role="status"><strong>Dossier déjà existant</strong>${safe(flash)}</div>`); }
  flash = '';
  document.querySelectorAll('[data-nav]').forEach(button => {
    const active = button.dataset.nav === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  const count = state.applications.filter(entry => entry.status === 'review').length;
  const badge = document.getElementById('review-count');
  badge.textContent = String(count); badge.hidden = count === 0;
  schedule(item);
}
function renderNew() {
  const total = state.applications.length;
  return `${heading('NOUVELLE CANDIDATURE', 'Une offre, un dossier clair.', 'Ajoute une offre pour voir comment 3abd préparerait ta candidature, étape par étape.')}
  <div class="grid-2"><section class="card hero-card"><h2>Commencer une candidature</h2><p>Renseigne une offre ou charge l'exemple. Le site ne sera pas ouvert dans cette démo.</p>
  <form id="offer-form"><div class="field"><label for="offer-url">Lien de l'offre</label><input id="offer-url" name="url" type="url" required placeholder="https://..." value="${safe(draft.url)}"><span class="field-help">Le lien sert à identifier le dossier. Aucune page externe n'est consultée.</span></div>
  <div class="field-row"><div class="field"><label for="offer-title">Intitulé du poste</label><input id="offer-title" name="title" required placeholder="Ex. Assistant marketing" value="${safe(draft.title)}"></div><div class="field"><label for="offer-company">Entreprise</label><input id="offer-company" name="company" required placeholder="Ex. Nova Conseil" value="${safe(draft.company)}"></div></div>
  <div class="field"><label for="offer-location">Lieu</label><input id="offer-location" name="location" placeholder="Ex. Paris" value="${safe(draft.location)}"></div>
  <div class="field-row"><div class="field"><label for="offer-account">Parcours à montrer</label><select id="offer-account" name="account"><option value="yes" ${draft.account ? 'selected' : ''}>Création de compte + vérification</option><option value="no" ${!draft.account ? 'selected' : ''}>Sans création de compte</option></select></div><div class="field"><label for="offer-outcome">Résultat de la démo</label><select id="offer-outcome" name="outcome"><option value="confirmed" ${draft.outcome === 'confirmed' ? 'selected' : ''}>Confirmation fictive</option><option value="uncertain" ${draft.outcome === 'uncertain' ? 'selected' : ''}>Envoi incertain fictif</option></select></div></div>
  ${formError ? `<div class="alert alert-error" role="alert">${safe(formError)}</div>` : ''}<div class="button-row"><button class="btn btn-primary" type="submit">Voir l'offre <span aria-hidden="true">↗</span></button><button class="btn btn-outline" type="button" data-action="sample">Charger un exemple</button></div></form></section>
  <aside class="card side-card"><h3>Comment ça marche ?</h3><p>Une première expérience pour valider le parcours avant de connecter les vrais agents.</p><div class="mini-step"><span class="step-number">1</span><span>Tu indiques l'offre.</span></div><div class="mini-step"><span class="step-number">2</span><span>Tu suis les agents dans le dashboard.</span></div><div class="mini-step"><span class="step-number">3</span><span>Tu relis le CV et la lettre avant validation.</span></div><hr class="divider"><span class="pill pill-demo">Démo sans envoi réel</span></aside></div>
  ${total ? `<section style="margin-top:37px"><div class="layout-header"><h2 class="section-title">Tes dossiers récents</h2><button class="btn btn-text" data-action="applications">Voir tous les dossiers →</button></div>${state.applications.slice(0, 2).map(renderListRow).join('')}</section>` : ''}`;
}
function renderPreview() {
  return `${back('modify', 'Changer le lien')}${heading('OFFRE RECONNUE', 'C’est bien cette offre ?', 'Vérifie les informations avant de lancer la préparation de ton dossier.')}
  <div class="grid-2"><section class="card card-pad"><div class="preview-banner"><div class="company-mark">${safe(initials(draft.company))}</div><div><h2 class="section-title" style="margin:0 0 4px">${safe(draft.title)}</h2><div class="offer-meta">${safe(draft.company)} · ${safe(draft.location || 'Lieu non renseigné')}</div></div></div><hr class="divider"><div class="fact-row"><span>Portail</span><span>${safe(new URL(draft.url).hostname)}</span></div><div class="fact-row"><span>Lien</span><span style="max-width:65%;overflow-wrap:anywhere">${safe(draft.url)}</span></div><div class="fact-row"><span>Scénario de démo</span><span>${draft.account ? 'Compte et vérification' : 'Sans compte'}</span></div><div class="alert alert-demo">Ces informations viennent de ta saisie. La démo ne lit pas l'annonce.</div><div class="button-row"><button class="btn btn-primary" data-action="prepare">Préparer ma candidature →</button><button class="btn btn-outline" data-action="modify">Modifier l'offre</button></div><p class="footnote">La préparation n'autorise ni la création d'un vrai compte ni l'envoi d'une candidature.</p></section><aside class="card side-card"><h3>La suite</h3><p>Tu verras les étapes simulées de l'agent, puis tu pourras relire et corriger le CV et la lettre d'exemple.</p><span class="pill pill-demo">Aucun site contacté</span></aside></div>`;
}
function renderActivity(item) {
  const stage = item.phase;
  const steps = [
    ['reading', 'Lecture de l’offre'], ['drafting', 'CV et lettre'], ['browser', 'Formulaire'], ['review', 'Relecture'],
  ];
  const index = Math.max(0, steps.findIndex(step => step[0] === stage));
  return `${back()}<div class="layout-header"><div>${heading('DOSSIER EN COURS', item.title, `${item.company} · ${item.location || 'Lieu non renseigné'}`)}</div>${pill(item)}</div>${demoNotice()}
  <div class="grid-2"><div class="stack"><section class="card card-pad"><h2 class="section-title">Les agents avancent</h2><ol class="progress-list">${steps.map((step, i) => `<li class="${i < index ? 'done' : i === index ? 'now' : ''}"><span class="step-dot">${i < index ? '✓' : i + 1}</span>${step[1]}</li>`).join('')}</ol></section><section class="card card-pad"><h2 class="section-title">Ce qu'ils viennent de faire</h2>${renderTimeline(item)}</section></div>
  <section class="card card-pad"><h2 class="section-title">Vue du navigateur</h2><div class="browser"><div class="browser-top"><span class="browser-dots">● ● ●</span>${safe(new URL(item.url).hostname)}</div><div class="browser-screen"><div class="fake-title">${safe(item.company)} · Candidature</div><div class="fake-line medium"></div><div class="fake-input"></div><div class="fake-line short"></div><div class="fake-input"></div><div class="fake-line medium"></div></div><div class="browser-foot">Aperçu simulé du portail · aucune action réelle</div></div><p class="footnote">La vraie vue OpenClaw sera reliée lors d'un jalon technique ultérieur.</p></section></div>`;
}
function renderTimeline(item) {
  return `<div class="timeline">${item.events.slice(0, 6).map(event => `<div class="timeline-item"><time>${safe(event.at)}</time><div><strong>${safe(event.title)}</strong><p>${safe(event.detail)}</p></div></div>`).join('')}</div>`;
}
function renderAccount(item) {
  return `${back()}<div class="layout-header"><div>${heading('ACTION REQUISE', 'Le portail demande un compte.', `${item.title} · ${item.company}`)}</div>${pill(item)}</div>${demoNotice()}
  <div class="grid-2"><section class="card card-pad"><div class="preview-banner"><div class="company-mark">${safe(initials(item.company))}</div><div><h2 class="section-title" style="margin:0 0 3px">Accès au portail</h2><div class="offer-meta">${safe(new URL(item.url).hostname)}</div></div></div><p class="lead" style="margin-bottom:20px">Dans ce scénario, l'agent attend ton choix avant de continuer.</p><form id="account-form"><div class="radio-row"><label><input type="radio" name="accountMode" value="create" ${accountMode === 'create' ? 'checked' : ''}> Créer un compte</label><label><input type="radio" name="accountMode" value="login" ${accountMode === 'login' ? 'checked' : ''}> J'ai déjà un compte</label></div><div class="field"><label for="account-email">Adresse e-mail pour ce portail</label><input id="account-email" name="email" type="email" autocomplete="off" required placeholder="adresse.fictive@example.com"></div><div class="field"><label for="account-password">Mot de passe pour ce portail</label><input id="account-password" name="password" type="password" autocomplete="off" required placeholder="Mot de passe fictif"><span class="field-help">Ne saisis pas le mot de passe de ta boîte mail. Utilise uniquement des informations fictives dans cette démo.</span></div><button class="btn btn-primary" type="submit">${accountMode === 'create' ? 'Autoriser la création fictive' : 'Simuler la connexion'} →</button></form></section><aside class="card side-card"><h3>Ce que cela autorise</h3><p>Ce choix simule la création ou la connexion à un compte sur ce portail uniquement. Il n'autorise pas l'envoi du dossier.</p><span class="pill pill-demo">Mot de passe non conservé</span></aside></div>`;
}
function renderVerify(item) {
  return `${back()}<div class="layout-header"><div>${heading('ACTION REQUISE', 'Vérifie ton adresse e-mail.', `${item.title} · ${item.company}`)}</div>${pill(item)}</div>${demoNotice()}
  <section class="card card-pad" style="max-width:690px"><div class="alert"><strong>Compte fictif créé</strong>Dans ce scénario, le portail attend une confirmation par e-mail. Aucun e-mail n'a réellement été envoyé.</div><h2 class="section-title">Comment continuer</h2><p class="lead" style="margin-bottom:21px">Imagine que tu as ouvert le message de confirmation et validé ton adresse. Reviens ensuite à ce dossier.</p><button class="btn btn-primary" data-action="verified">J'ai confirmé mon adresse →</button><p class="footnote">Cette étape simule la reprise de la même session du navigateur. Aucun code ni mot de passe n'est enregistré.</p></section>`;
}
function renderReview(item) {
  if (editing) return renderEdit(item);
  const content = documentTab === 'cv' ? item.cvText : item.letterText;
  const filename = documentTab === 'cv' ? `CV_${item.company.replace(/\W+/g, '_')}_v${item.version}.pdf` : `Lettre_${item.company.replace(/\W+/g, '_')}_v${item.version}.pdf`;
  return `${back()}<div class="layout-header"><div>${heading('DOSSIER À RELIRE', 'Tout est prêt à vérifier.', `${item.title} · ${item.company}`)}</div>${pill(item)}</div>${demoNotice()}
  <div class="grid-2"><section class="card card-pad"><h2 class="section-title">Ce qui serait envoyé</h2><div class="fact-row"><span>Offre</span><span>${safe(item.title)} · ${safe(item.company)}</span></div><div class="fact-row"><span>Portail</span><span>${safe(new URL(item.url).hostname)}</span></div><div class="fact-row"><span>Destinataire</span><span>Non indiqué dans la démo</span></div><div class="fact-row"><span>CV</span><span>Version ${item.version} · document d'exemple</span></div><div class="fact-row"><span>Lettre</span><span>Version ${item.version} · document d'exemple</span></div><details class="answer-details"><summary>Réponses fictives du formulaire</summary><div class="fact-row"><span>Disponibilité</span><span>Septembre 2027</span></div><div class="fact-row"><span>Mobilité</span><span>Île-de-France</span></div></details></section>
  <section class="card card-pad"><h2 class="section-title">Documents exacts de la démo</h2><div class="doc-tabs"><button class="doc-tab ${documentTab === 'cv' ? 'active' : ''}" data-doc="cv">CV</button><button class="doc-tab ${documentTab === 'letter' ? 'active' : ''}" data-doc="letter">Lettre</button></div><div class="field-help" style="margin-bottom:12px">${safe(filename)} · texte d'exemple, aucun PDF transmis</div><div class="doc-paper ${documentTab === 'cv' ? 'cv' : ''}">${safe(content)}</div><p class="footnote">Tu peux relire chaque ligne et demander une nouvelle version avant validation.</p></section></div>
  <section class="card card-pad review-actions"><div class="button-row"><button class="btn btn-outline" data-action="edit">Corriger les documents</button><button class="btn btn-primary" data-action="approve">Valider ce dossier →</button></div><p class="footnote">Dans le vrai produit, cette validation autoriserait une seule tentative d'envoi des éléments exacts. Ici, l'envoi reste fictif.</p></section>`;
}
function renderEdit(item) {
  return `${back('application', 'Retour au dossier')}${heading('CORRIGER LE DOSSIER', 'Une nouvelle version, à relire.', 'Modifie les textes d’exemple. Une nouvelle validation sera nécessaire après chaque correction.')}${demoNotice()}
  <form id="edit-form" class="stack"><section class="card card-pad"><div class="field"><label for="cv-edit">CV · version ${item.version}</label><textarea id="cv-edit" name="cv" rows="12" required>${safe(item.cvText)}</textarea></div></section><section class="card card-pad"><div class="field"><label for="letter-edit">Lettre de motivation · version ${item.version}</label><textarea id="letter-edit" name="letter" rows="12" required>${safe(item.letterText)}</textarea></div><div class="button-row"><button class="btn btn-primary" type="submit">Enregistrer une nouvelle version →</button><button class="btn btn-outline" type="button" data-action="cancel-edit">Annuler</button></div></section></form>`;
}
function renderSending(item) {
  return `${back()}<div class="layout-header"><div>${heading('VALIDATION DE DÉMONSTRATION', 'Dossier validé.', `${item.title} · ${item.company}`)}</div>${pill(item)}</div>${demoNotice()}<section class="card card-pad" style="max-width:690px"><div class="result-icon confirm">✓</div><h2 class="section-title">Résultat fictif en préparation</h2><p class="lead">Le CV et la lettre de la version ${item.submitted?.version || item.version} ont été figés pour ce scénario. Aucun clic n'est effectué sur le portail.</p><div class="alert alert-info">Tu peux quitter cette page. Le résultat simulé restera dans Mes candidatures.</div></section>`;
}
function renderResult(item) {
  const confirmed = item.phase === 'confirmed';
  return `${back()}${heading(confirmed ? 'DOSSIER TERMINÉ' : 'VÉRIFICATION NÉCESSAIRE', confirmed ? 'Candidature confirmée.' : 'Envoi incertain.', `${item.title} · ${item.company}`)}${demoNotice()}
  <div class="grid-2"><section class="card card-pad"><div class="result-icon ${confirmed ? 'confirm' : 'uncertain'}">${confirmed ? '✓' : '?'}</div><h2 class="section-title">${confirmed ? 'Confirmation fictive reçue' : 'Aucun reçu fictif disponible'}</h2><p class="lead">${confirmed ? 'Ce scénario montre comment un reçu lié au dossier serait présenté après un vrai envoi.' : 'Dans ce scénario, le clic a peut-être abouti. Le vrai produit ne soumettrait jamais une seconde fois automatiquement.'}</p>${confirmed ? `<div class="metric-row"><div class="metric"><strong>${safe(item.receipt)}</strong><span>Référence fictive</span></div><div class="metric"><strong>${safe(item.submittedAt)}</strong><span>Heure de simulation</span></div></div>` : `<div class="alert"><strong>Que faire dans le vrai produit ?</strong>Vérifier le compte sur le portail et les e-mails avant toute nouvelle action. Aucun bouton de renvoi automatique n'est proposé.</div>`}<div class="button-row"><button class="btn btn-primary" data-action="applications">Mes candidatures →</button><button class="btn btn-outline" data-action="new">Nouvelle candidature</button></div></section><aside class="card card-pad"><h2 class="section-title">Dossier validé</h2><div class="fact-row"><span>CV</span><span>Version ${item.submitted?.version || item.version}</span></div><div class="fact-row"><span>Lettre</span><span>Version ${item.submitted?.version || item.version}</span></div><div class="fact-row"><span>Site</span><span>${safe(new URL(item.url).hostname)}</span></div><details class="answer-details"><summary>Voir les textes validés</summary><h3>CV</h3><div class="doc-paper cv">${safe(item.submitted?.cvText || item.cvText)}</div><h3>Lettre</h3><div class="doc-paper">${safe(item.submitted?.letterText || item.letterText)}</div></details><p class="footnote">Les textes validés sont conservés dans ce navigateur pour la démo. Aucun document n'a été transmis.</p></aside></div>`;
}
function renderListRow(item) {
  return `<article class="card list-row"><div class="preview-banner" style="margin:0"><div class="company-mark">${safe(initials(item.company))}</div><div><h3>${safe(item.title)}</h3><p>${safe(item.company)} · ${safe(item.location || 'Lieu non renseigné')}</p></div></div><div class="list-actions">${pill(item)}<button class="btn btn-outline" data-open="${safe(item.id)}">Ouvrir →</button></div></article>`;
}
function renderReviewList() {
  const items = state.applications.filter(item => item.status === 'review');
  return `${heading('À RELIRE', 'Ta décision est attendue.', 'Vérifie le CV et la lettre avant de valider le dossier.')}${items.length ? `<div class="application-list">${items.map(renderListRow).join('')}</div>` : `<section class="card empty"><div class="empty-symbol">◫</div><h2>Rien à relire pour le moment.</h2><p>Quand les agents auront préparé un dossier de démonstration, il apparaîtra ici.</p><button class="btn btn-primary" data-action="new">Lancer une candidature</button></section>`}`;
}
function renderApplications() {
  const items = [...state.applications].reverse();
  return `${heading('MES CANDIDATURES', 'Tous tes dossiers, au même endroit.', 'Retrouve ce qui avance, ce qui attend ta décision et les résultats de la démo.')}${items.length ? `<div class="application-list">${items.map(renderListRow).join('')}</div>` : `<section class="card empty"><div class="empty-symbol">▤</div><h2>Aucun dossier pour le moment.</h2><p>Commence avec une offre d'exemple pour parcourir le premier workflow.</p><button class="btn btn-primary" data-action="new">Nouvelle candidature</button></section>`}<p class="footnote" style="margin-top:17px">Ces dossiers restent seulement dans ce navigateur. Ils ne représentent pas de vraies candidatures.</p>`;
}
function makeDocuments(item) {
  item.cvText = `CAMILLE DURAND\nÉtudiant·e en école de commerce · Profil fictif de démonstration\n\nOBJECTIF\nStage en ${item.title.toLowerCase()} chez ${item.company}.\n\nFORMATION\nÉcole de commerce · Parcours marketing (exemple fictif)\n\nEXPÉRIENCE ET PROJETS\nProjet d'étude : analyse d'une campagne de communication et présentation des résultats.\nProjet collectif : organisation d'un événement étudiant et coordination de l'équipe.\n\nCOMPÉTENCES\nAnalyse de données · Présentation · Travail en équipe\n\nCe CV est un exemple. Dans le produit réel, seuls les faits confirmés par l'étudiant seront utilisés.`;
  item.letterText = `Objet : Candidature au stage ${item.title}\n\nMadame, Monsieur,\n\nJe souhaite vous proposer ma candidature pour le poste de ${item.title} chez ${item.company}. Étudiant·e en école de commerce, j'aimerais mettre à profit mes projets en marketing et mon expérience du travail en équipe.\n\nL'offre m'intéresse pour la possibilité de contribuer à des projets concrets et de progresser au contact de votre équipe. Je serais ravi·e de vous présenter ma motivation lors d'un échange.\n\nCordialement,\nCamille Durand\n\nLettre fictive de démonstration, à remplacer par le modèle personnel validé dans le vrai produit.`;
  item.version = 1;
}
function schedule(item) {
  if (!item || !['reading', 'drafting', 'browser', 'sending'].includes(item.phase)) return;
  const previous = scheduled.get(item.id);
  if (previous?.phase === item.phase) return;
  if (previous?.timeout) clearTimeout(previous.timeout);
  const phase = item.phase;
  const timeout = setTimeout(() => { scheduled.delete(item.id); advance(item.id, phase); }, phase === 'sending' ? 1350 : 1600);
  scheduled.set(item.id, { phase, timeout });
}
function advance(id, expected) {
  const item = state.applications.find(entry => entry.id === id);
  if (!item || item.phase !== expected) return;
  if (expected === 'reading') {
    item.phase = 'drafting'; addEvent(item, 'Offre parcourue dans la démo', 'Le poste et l’entreprise ont été repris depuis ta saisie.');
  } else if (expected === 'drafting') {
    makeDocuments(item); item.phase = 'browser'; addEvent(item, 'CV et lettre d’exemple préparés', 'Deux documents fictifs sont prêts pour ce scénario.');
  } else if (expected === 'browser') {
    item.phase = item.account && !item.accountDone ? 'account' : 'review';
    item.status = item.phase === 'account' ? 'action' : 'review';
    addEvent(item, item.phase === 'account' ? 'Le portail fictif demande un compte' : 'Dossier prêt à relire', item.phase === 'account' ? 'L’agent attend ton choix dans le dashboard.' : 'Le CV et la lettre sont disponibles. Aucun envoi réel.');
  } else if (expected === 'sending') {
    item.phase = item.outcome; item.status = item.outcome;
    item.submittedAt = time(); item.receipt = item.outcome === 'confirmed' ? `DEMO-${item.id.slice(0, 5).toUpperCase()}` : null;
    addEvent(item, item.outcome === 'confirmed' ? 'Confirmation fictive créée' : 'Résultat fictif incertain', 'Aucun portail réel n’a été contacté.');
  }
  save(); if (view === 'application' && current()?.id === id) render(); else schedule(item);
}
function openApplication(id) { state.currentId = id; view = 'application'; editing = false; documentTab = 'cv'; save(); render(); window.scrollTo(0, 0); }

document.addEventListener('click', event => {
  const nav = event.target.closest('[data-nav]');
  if (nav) { view = nav.dataset.nav; if (view === 'new') draft = { url: '', title: '', company: '', location: '', account: false, outcome: 'confirmed' }; formError = ''; editing = false; render(); window.scrollTo(0, 0); return; }
  const open = event.target.closest('[data-open]');
  if (open) { openApplication(open.dataset.open); return; }
  const tab = event.target.closest('[data-doc]');
  if (tab) { documentTab = tab.dataset.doc; render(); return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'sample') { draft = { ...sample }; view = 'new'; render(); }
  if (action === 'new') { draft = { url: '', title: '', company: '', location: '', account: false, outcome: 'confirmed' }; view = 'new'; editing = false; render(); window.scrollTo(0, 0); }
  if (action === 'modify') { view = 'new'; editing = false; render(); window.scrollTo(0, 0); }
  if (action === 'applications') { view = 'applications'; editing = false; render(); window.scrollTo(0, 0); }
  if (action === 'prepare') {
    const existing = state.applications.find(entry => canonical(entry.url) === canonical(draft.url));
    if (existing) { flash = 'Cette offre a déjà un dossier : 3abd le rouvre au lieu d’en créer un second. Une offre ne donne jamais deux candidatures.'; openApplication(existing.id); return; }
    const item = { id: crypto.randomUUID(), ...draft, events: [], status: 'running', phase: 'reading', accountDone: false, version: 0 };
    addEvent(item, 'Préparation démarrée', 'Le dossier est créé. Aucun envoi réel.');
    state.applications.push(item); openApplication(item.id);
  }
  if (action === 'verified') {
    const item = current(); if (!item || item.phase !== 'verify') return;
    item.phase = 'browser'; item.status = 'running'; addEvent(item, 'Adresse fictivement confirmée', 'L’agent reprend le même dossier de démonstration.'); save(); render();
  }
  if (action === 'edit') { editing = true; render(); }
  if (action === 'cancel-edit' || action === 'application') { editing = false; view = 'application'; render(); }
  if (action === 'approve') {
    const item = current(); if (!item || item.phase !== 'review') return;
    item.submitted = { version: item.version, cvText: item.cvText, letterText: item.letterText };
    item.phase = 'sending'; item.status = 'sending'; addEvent(item, 'Dossier fictivement validé', 'Une seule tentative d’envoi est simulée.'); save(); render();
  }
});

document.addEventListener('change', event => {
  if (event.target.name === 'accountMode') {
    accountMode = event.target.value;
    const submit = document.querySelector('#account-form button[type="submit"]');
    if (submit) submit.textContent = accountMode === 'create' ? 'Autoriser la création fictive →' : 'Simuler la connexion →';
  }
});

document.addEventListener('submit', event => {
  if (event.target.id === 'offer-form') {
    event.preventDefault(); const data = new FormData(event.target);
    draft = { url: String(data.get('url') || '').trim(), title: String(data.get('title') || '').trim(), company: String(data.get('company') || '').trim(), location: String(data.get('location') || '').trim(), account: data.get('account') === 'yes', outcome: String(data.get('outcome')) };
    try { const url = new URL(draft.url); if (!['http:', 'https:'].includes(url.protocol)) throw new Error(); formError = ''; view = 'preview'; render(); window.scrollTo(0, 0); }
    catch { formError = 'Entre un lien http ou https valide.'; render(); }
  }
  if (event.target.id === 'account-form') {
    event.preventDefault(); const item = current(); if (!item || item.phase !== 'account') return;
    const data = new FormData(event.target);
    if (!String(data.get('email') || '').trim() || !String(data.get('password') || '')) return;
    // The password and e-mail are intentionally discarded after this event.
    item.accountDone = true; item.phase = accountMode === 'create' ? 'verify' : 'browser'; item.status = item.phase === 'verify' ? 'action' : 'running';
    addEvent(item, accountMode === 'create' ? 'Compte fictif créé' : 'Connexion fictive effectuée', 'Aucun identifiant n’est conservé.'); save(); render();
  }
  if (event.target.id === 'edit-form') {
    event.preventDefault(); const item = current(); if (!item || item.phase !== 'review') return;
    const data = new FormData(event.target); const cv = String(data.get('cv') || '').trim(); const letter = String(data.get('letter') || '').trim();
    if (!cv || !letter) return;
    item.cvText = cv; item.letterText = letter; item.version += 1;
    editing = false; addEvent(item, 'Nouvelle version à relire', 'Le CV et la lettre ont été corrigés.'); save(); render();
  }
});

render();
state.applications.forEach(schedule);
