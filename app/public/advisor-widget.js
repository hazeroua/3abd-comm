// Bulle de l'agent en bas à droite : la conversation avec l'agent conseiller, comme sur Telegram.
// Historique des conversations, étapes de l'agent (ce qu'il pense, les outils qu'il utilise, sa réponse),
// boutons (postuler, valider l'envoi, ouvrir un dossier), fichiers (photo, CV) et commandes /pause, /reprendre, /veille.
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const format = text => esc(text)
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
  .replace(/\n/g, '<br>');
const time = iso => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const day = iso => { const d = new Date(iso); return d.toDateString() === new Date().toDateString() ? time(iso) : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }); };
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } } };

// Noms lisibles des outils, pour les étapes.
const TOOL = {
  web_rechercher: ['🔎', 'Recherche web'], web_lire: ['📄', 'Lecture d’une page'], offre_enregistrer: ['📌', 'Offre enregistrée'], offres_lister: ['📋', 'Liste des offres'], offre_detail: ['📄', 'Détail d’une offre'], offre_statut: ['🏷', 'Statut d’une offre'],
  pistes_lister: ['🧭', 'Pistes de recherche'], piste_noter: ['🧭', 'Piste notée'], piste_regler: ['🧭', 'Piste réglée'],
  recherche_profil_lire: ['🎯', 'Lecture du profil de recherche'], recherche_profil_modifier: ['🎯', 'Profil de recherche mis à jour'], recherche_profil_rediger: ['🎯', 'Profil de recherche rédigé'], recherche_profil_historique: ['🎯', 'Historique du profil'], recherche_profil_restaurer: ['🎯', 'Profil restauré'],
  profil_lire: ['👤', 'Lecture du profil'], profil_modifier: ['👤', 'Profil mis à jour'], cv_lister: ['🗂', 'Bibliothèque de CV'], cv_detail: ['🗂', 'Détail d’un CV'], cv_importer_texte: ['🗂', 'CV créé'], cv_modifier_fiche: ['🗂', 'Fiche de CV corrigée'], cv_supprimer: ['🗂', 'CV retiré'],
  photo_etat: ['🖼', 'Photo'], photo_retirer_fond: ['🖼', 'Fond de la photo retiré'], photo_supprimer: ['🖼', 'Photo supprimée'],
  lettres_lister: ['✉️', 'Lettres'], lettre_detail: ['✉️', 'Détail d’une lettre'], lettre_generer: ['✉️', 'Lettre générée'], lettre_retour: ['✉️', 'Retour sur une lettre'], exemple_lettre_ajouter: ['✉️', 'Exemple de lettre ajouté'], exemple_lettre_supprimer: ['✉️', 'Exemple retiré'],
  dossiers_lister: ['📁', 'Dossiers'], dossier_etat: ['📁', 'État d’un dossier'], dossier_creer: ['🚀', 'Dossier lancé'], dossier_repondre: ['💬', 'Réponse au formulaire'], dossier_arreter: ['⏹', 'Dossier arrêté'], dossier_annuler: ['⏹', 'Dossier annulé'], dossier_reprendre: ['▶️', 'Dossier repris'], dossier_relancer: ['🔁', 'Dossier relancé'], dossier_decision_cv: ['🗂', 'Choix du CV'],
  machine_etat: ['🖥', 'État de la machine'], machine_reveiller: ['🖥', 'Machine réveillée'], credits_solde: ['💳', 'Crédits'], acces_lister: ['🔑', 'Accès et comptes'], reponses_lister: ['📋', 'Mes réponses'], reponse_definir: ['📋', 'Réponse enregistrée'], reponse_supprimer: ['📋', 'Réponse supprimée'], dossier_repondre_questions: ['📋', 'Questions du dossier'], journal_outils: ['🧾', 'Journal'],
  message_envoyer: ['📨', 'Message envoyé'], fichiers_recus_lister: ['📎', 'Fichiers reçus'], fichier_utiliser_comme_photo: ['🖼', 'Photo définie'], fichier_importer_cv: ['🗂', 'CV importé'],
};
function stepsHtml(etapes, live = false) {
  if (!etapes?.length) return live ? '<div class="advisor-step muted">L’agent réfléchit…</div>' : '<div class="advisor-step muted">Réponse directe, sans outil.</div>';
  return etapes.map(e => {
    if (e.type === 'pensee') return `<div class="advisor-step thought">💭 ${esc(e.texte)}</div>`;
    if (e.type === 'outil') { const [icon, label] = TOOL[e.outil] || ['🔧', e.outil]; return `<div class="advisor-step tool ${e.ok ? '' : 'ko'}">${icon} <strong>${esc(label)}</strong>${e.detail ? ` · <span>${esc(e.detail)}</span>` : ''}<em>${e.ok ? '✓' : '✗'} ${esc(e.resultat || '')}</em></div>`; }
    if (e.type === 'reponse') return `<div class="advisor-step answer">✅ ${e.montree ? 'Réponse envoyée' : `Fin de la tâche : ${esc(e.texte)}`}</div>`;
    if (e.type === 'erreur') return `<div class="advisor-step tool ko">⚠️ ${esc(e.texte)}</div>`;
    return '';
  }).join('');
}

export function mountAdvisor({ api, go, toast }) {
  if (document.getElementById('advisor-root')) return;
  const root = document.createElement('div');
  root.id = 'advisor-root';
  root.innerHTML = `
    <button type="button" class="advisor-fab" id="advisor-fab" aria-label="Ouvrir la conversation avec ton agent" aria-expanded="false">
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M21.9 4.6 18.7 19.7c-.2 1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.4-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.2 13.4l-4.8-1.5c-1-.3-1.1-1 .2-1.5L20.6 3.1c.9-.3 1.6.2 1.3 1.5z"/></svg>
      <span class="advisor-badge" id="advisor-badge" hidden>0</span>
    </button>
    <section class="advisor-panel" id="advisor-panel" role="dialog" aria-label="Ton agent" hidden>
      <header class="advisor-head"><button type="button" class="advisor-menu" id="advisor-menu" aria-label="Historique des conversations" title="Historique des conversations">☰</button><div class="advisor-avatar">3</div><div class="advisor-title"><strong id="advisor-conv-title">Ton agent 3abd</strong><span id="advisor-status">en ligne</span></div><button type="button" class="advisor-new" id="advisor-new" title="Nouvelle conversation" aria-label="Nouvelle conversation">✎</button><button type="button" class="advisor-close" id="advisor-close" aria-label="Fermer">×</button></header>
      <div class="advisor-history" id="advisor-history" hidden></div>
      <div class="advisor-feed" id="advisor-feed" aria-live="polite"></div>
      <div class="advisor-live" id="advisor-live" hidden></div>
      <form class="advisor-input" id="advisor-form">
        <label class="advisor-attach" title="Envoyer une photo ou un CV (PDF)"><input type="file" id="advisor-file" accept="image/png,image/jpeg,image/webp,application/pdf" hidden>📎</label>
        <textarea id="advisor-text" rows="1" placeholder="Écris à ton agent…" aria-label="Message"></textarea>
        <button type="submit" aria-label="Envoyer">➤</button>
      </form>
      <p class="advisor-hint">Simulation de Telegram · /veille · /pause · /reprendre</p>
    </section>`;
  document.body.append(root);
  const $ = id => document.getElementById(id);
  let messages = []; let open = false; let timer = null; let running = false; let paused = false;
  let conversation = null; let conversations = []; let liveRun = null; let showHistory = false;
  const expanded = new Map(); // runId -> étapes chargées (null pendant le chargement)
  const seenKey = 'advisor-seen';

  function renderHistory() {
    $('advisor-history').hidden = !showHistory;
    if (!showHistory) return;
    $('advisor-history').innerHTML = `<button type="button" class="advisor-conv new" data-conv="new">＋ Nouvelle conversation</button>${conversations.map(c => `<button type="button" class="advisor-conv ${c.id === conversation ? 'active' : ''}" data-conv="${c.id}"><strong>${esc(c.titre)}</strong><span>${day(c.updatedAt)} · ${c.messages} message(s)</span></button>`).join('')}`;
  }
  function render() {
    renderHistory();
    const conv = conversations.find(c => c.id === conversation);
    $('advisor-conv-title').textContent = conv && conv.titre !== 'Nouvelle conversation' ? conv.titre : 'Ton agent 3abd';
    const feed = $('advisor-feed');
    const atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 60;
    feed.innerHTML = messages.length ? messages.map(m => {
      const steps = m.runId ? `<button type="button" class="advisor-steps-toggle" data-run="${m.runId}">${expanded.has(m.runId) ? '▾ Masquer le raisonnement' : '▸ Voir le raisonnement'}</button>${expanded.has(m.runId) ? `<div class="advisor-steps">${expanded.get(m.runId) ? stepsHtml(expanded.get(m.runId).etapes) : '<div class="advisor-step muted">Chargement…</div>'}</div>` : ''}` : '';
      return `<div class="advisor-msg advisor-${m.role}"><div class="advisor-bubble">${m.file ? `<div class="advisor-file">${m.file.type === 'pdf' ? '📄' : '🖼'} ${esc(m.file.nom)}</div>` : ''}${format(m.text)}<span class="advisor-time">${time(m.at)}</span></div>${m.done ? `<div class="advisor-done">✓ ${esc(m.done.text)}</div>` : ''}${steps}${m.buttons?.length ? `<div class="advisor-buttons">${m.buttons.map(b => `<button type="button" data-msg="${m.id}" data-btn="${b.id}" ${b.used ? 'disabled' : ''} class="${['valider', 'postuler'].includes(b.kind) ? 'primary' : ''}">${esc(b.label)}${b.kind === 'lien' ? ' ↗' : ''}</button>`).join('')}</div>` : ''}</div>`;
    }).join('') : '<div class="advisor-empty">Dis bonjour à ton agent : il cherche des offres pour toi, prépare tes candidatures et te prévient quand il faut valider.</div>';
    // Étapes en direct pendant que l'agent travaille.
    const liveBox = $('advisor-live');
    liveBox.hidden = !running;
    if (running) { liveBox.innerHTML = `<div class="advisor-live-head"><span class="advisor-dots"><span></span><span></span><span></span></span> L’agent travaille</div><div class="advisor-steps">${stepsHtml(liveRun?.etapes, true)}</div>`; liveBox.scrollTop = liveBox.scrollHeight; }
    if (atBottom || open) feed.scrollTop = feed.scrollHeight;
    $('advisor-status').textContent = paused ? 'en pause' : running ? 'travaille…' : 'en ligne';
    const seen = store.get(seenKey);
    const unread = open ? 0 : messages.filter(m => m.role !== 'etudiant' && (!seen || m.at > seen)).length;
    $('advisor-badge').hidden = !unread; $('advisor-badge').textContent = unread > 9 ? '9+' : String(unread);
    if (open && messages.length) store.set(seenKey, messages.at(-1).at);
  }
  async function refresh() {
    try {
      const params = new URLSearchParams();
      if (conversation) params.set('conversation', conversation);
      if (messages.length) params.set('after', messages.at(-1).id);
      const data = await api(`/api/advisor?${params}`, { silent: true });
      conversation = data.conversation; conversations = data.conversations;
      const fresh = data.messages.filter(m => !messages.some(x => x.id === m.id));
      messages = [...messages, ...fresh].slice(-200);
      running = data.running; paused = data.paused; liveRun = data.live;
      render();
    } catch { /* hors connexion ou session expirée : on réessaie */ }
    clearTimeout(timer);
    timer = setTimeout(refresh, open ? (running ? 1200 : 3000) : 20000);
  }
  async function loadRun(id) {
    try { expanded.set(id, await api(`/api/advisor/run/${id}`, { silent: true })); } catch { expanded.delete(id); }
    render();
  }
  async function switchConversation(id) {
    try {
      const conv = await api('/api/advisor/conversation', { method: 'POST', body: id === 'new' ? {} : { id } });
      conversation = conv.id; messages = []; expanded.clear(); showHistory = false;
      await refresh();
      $('advisor-text').focus();
    } catch (error) { toast(error.message, 'error'); }
  }
  function toggle(force) {
    open = force ?? !open;
    $('advisor-panel').hidden = !open; $('advisor-fab').setAttribute('aria-expanded', String(open));
    root.classList.toggle('is-open', open);
    if (open) { render(); refresh(); setTimeout(() => $('advisor-text').focus(), 50); }
  }
  async function sendText(text) {
    const value = text.trim(); if (!value) return;
    $('advisor-text').value = ''; autosize();
    try { const message = await api('/api/advisor/message', { method: 'POST', body: { text: value } }); messages.push(message); running = !value.startsWith('/pause') && !value.startsWith('/reprendre'); liveRun = null; render(); refresh(); }
    catch (error) { toast(error.message, 'error'); }
  }
  function autosize() { const t = $('advisor-text'); t.style.height = 'auto'; t.style.height = `${Math.min(120, t.scrollHeight)}px`; }

  $('advisor-fab').addEventListener('click', () => toggle());
  $('advisor-close').addEventListener('click', () => toggle(false));
  $('advisor-menu').addEventListener('click', () => { showHistory = !showHistory; render(); });
  $('advisor-new').addEventListener('click', () => switchConversation('new'));
  $('advisor-history').addEventListener('click', event => { const el = event.target.closest('[data-conv]'); if (el) switchConversation(el.dataset.conv); });
  $('advisor-form').addEventListener('submit', event => { event.preventDefault(); sendText($('advisor-text').value); });
  $('advisor-text').addEventListener('input', autosize);
  $('advisor-text').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendText($('advisor-text').value); } });
  $('advisor-file').addEventListener('change', async event => {
    const file = event.target.files[0]; event.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) return toast('Fichier trop lourd (6 Mo maximum).', 'error');
    const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file); });
    try { const message = await api('/api/advisor/file', { method: 'POST', body: { name: file.name, type: file.type, data, text: $('advisor-text').value } }); $('advisor-text').value = ''; messages.push(message); running = true; render(); refresh(); }
    catch (error) { toast(error.message, 'error'); }
  });
  $('advisor-feed').addEventListener('click', async event => {
    const toggleSteps = event.target.closest('[data-run]');
    if (toggleSteps) {
      const id = toggleSteps.dataset.run;
      if (expanded.has(id)) { expanded.delete(id); render(); } else { expanded.set(id, null); render(); loadRun(id); }
      return;
    }
    const el = event.target.closest('button[data-btn]');
    if (!el) return;
    const message = messages.find(m => m.id === el.dataset.msg);
    const button = message?.buttons.find(b => b.id === el.dataset.btn);
    if (!button) return;
    if (button.kind === 'lien') { window.open(button.url, '_blank', 'noopener'); return; }
    if (button.kind === 'nav') { if (window.innerWidth < 760) toggle(false); go(button.nav, button.dossierId); return; }
    el.disabled = true;
    try {
      const reply = await api('/api/advisor/button', { method: 'POST', body: { messageId: message.id, buttonId: button.id } });
      button.used = true; if (reply?.id) messages.push(reply);
      if (button.kind === 'valider') toast('Envoi validé : l’agent clique une seule fois sur « Envoyer ».');
      if (button.kind === 'postuler') toast('Candidature lancée.');
      running = button.kind === 'message'; render(); refresh();
    } catch (error) { el.disabled = false; toast(error.message, 'error'); }
  });
  refresh();
  return { toggle };
}
