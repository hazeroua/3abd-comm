// Bulle de l'agent en bas à droite : la conversation avec l'agent conseiller, comme sur Telegram.
// Messages, boutons (postuler, valider l'envoi, ouvrir un dossier), fichiers (photo, CV) et commandes /pause, /reprendre, /veille.
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const format = text => esc(text)
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
  .replace(/\n/g, '<br>');
const time = iso => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } } };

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
      <header class="advisor-head"><div class="advisor-avatar">3</div><div><strong>Ton agent 3abd</strong><span id="advisor-status">en ligne</span></div><button type="button" class="advisor-close" id="advisor-close" aria-label="Fermer">×</button></header>
      <div class="advisor-feed" id="advisor-feed" aria-live="polite"></div>
      <div class="advisor-typing" id="advisor-typing" hidden><span></span><span></span><span></span></div>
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
  const seenKey = 'advisor-seen';

  function render() {
    const feed = $('advisor-feed');
    const atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 60;
    feed.innerHTML = messages.length ? messages.map(m => `<div class="advisor-msg advisor-${m.role}"><div class="advisor-bubble">${m.file ? `<div class="advisor-file">${m.file.type === 'pdf' ? '📄' : '🖼'} ${esc(m.file.nom)}</div>` : ''}${format(m.text)}<span class="advisor-time">${time(m.at)}</span></div>${m.buttons?.length ? `<div class="advisor-buttons">${m.buttons.map(b => `<button type="button" data-msg="${m.id}" data-btn="${b.id}" ${b.used ? 'disabled' : ''} class="${['valider', 'postuler'].includes(b.kind) ? 'primary' : ''}">${esc(b.label)}${b.kind === 'lien' ? ' ↗' : ''}</button>`).join('')}</div>` : ''}</div>`).join('')
      : '<div class="advisor-empty">Dis bonjour à ton agent : il cherche des offres pour toi, prépare tes candidatures et te prévient quand il faut valider.</div>';
    if (atBottom || open) feed.scrollTop = feed.scrollHeight;
    $('advisor-typing').hidden = !running;
    $('advisor-status').textContent = paused ? 'en pause' : running ? 'réfléchit…' : 'en ligne';
    const seen = store.get(seenKey);
    const unread = open ? 0 : messages.filter(m => m.role !== 'etudiant' && (!seen || m.at > seen)).length;
    $('advisor-badge').hidden = !unread; $('advisor-badge').textContent = unread > 9 ? '9+' : String(unread);
    if (open && messages.length) store.set(seenKey, messages.at(-1).at);
  }
  async function refresh() {
    try {
      const data = await api(`/api/advisor${messages.length ? `?after=${messages.at(-1).id}` : ''}`, { silent: true });
      const fresh = data.messages.filter(m => !messages.some(x => x.id === m.id));
      messages = [...messages, ...fresh].slice(-200);
      // Les boutons déjà utilisés changent d'état côté serveur : on recharge tout de temps en temps.
      running = data.running; paused = data.paused;
      render();
    } catch { /* hors connexion ou session expirée : on réessaie */ }
    clearTimeout(timer);
    timer = setTimeout(refresh, open ? (running ? 1500 : 3000) : 20000);
  }
  async function reload() { messages = []; await refresh(); }
  function toggle(force) {
    open = force ?? !open;
    $('advisor-panel').hidden = !open; $('advisor-fab').setAttribute('aria-expanded', String(open));
    root.classList.toggle('is-open', open);
    if (open) { render(); refresh(); setTimeout(() => $('advisor-text').focus(), 50); }
  }
  async function sendText(text) {
    const value = text.trim(); if (!value) return;
    $('advisor-text').value = ''; autosize();
    try { const message = await api('/api/advisor/message', { method: 'POST', body: { text: value } }); messages.push(message); running = !value.startsWith('/pause') && !value.startsWith('/reprendre'); render(); refresh(); }
    catch (error) { toast(error.message, 'error'); }
  }
  function autosize() { const t = $('advisor-text'); t.style.height = 'auto'; t.style.height = `${Math.min(120, t.scrollHeight)}px`; }

  $('advisor-fab').addEventListener('click', () => toggle());
  $('advisor-close').addEventListener('click', () => toggle(false));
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
  return { reload, toggle };
}
