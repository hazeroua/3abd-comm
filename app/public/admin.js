// Cockpit admin 3abd : connexion en deux étapes (mot de passe puis code de l'application d'authentification),
// puis lecture seule des indicateurs et quelques actions motivées et tracées.
const root = document.getElementById('admin-root');
const nav = document.getElementById('admin-nav');
const logoutButton = document.getElementById('admin-logout');
let csrf = '';
let tab = 'overview';
let funnelDays = 30;

const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const date = iso => iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const pct = (a, b) => b ? `${Math.round(a / b * 100)} %` : '—';
const MACHINE = { none: '—', creating: 'en création', starting: 'démarrage', ready: 'prête', stopped: 'prête', error: 'erreur' };
const machineLabel = m => m.shared ? 'machine d’origine' : m.status === 'ready' || m.status === 'stopped' ? (m.awake ? 'allumée' : 'en veille') : (MACHINE[m.status] || m.status);
const STATUS = { queued: 'En attente', running: 'Agent au travail', action: 'Action requise', review: 'À relire', sending: 'Envoi', confirmed: 'Confirmée', uncertain: 'Envoi incertain', failed: 'Impossible', interrupted: 'Interrompu', paused: 'Arrêté', control: 'Étudiant a la main', cv: 'CV à revoir' };

async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(path, { method, headers: { 'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Erreur.'), { status: response.status, data });
  return data;
}

function showLogin(error = '') {
  nav.hidden = true; logoutButton.hidden = true;
  root.innerHTML = `<section class="card card-pad auth-card"><h1 class="section-title">Connexion admin</h1><form id="login"><div class="field"><label for="a-email">E-mail ou identifiant</label><input id="a-email" name="email" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required></div><div class="field"><label for="a-pw">Mot de passe</label><input id="a-pw" name="password" type="password" autocomplete="current-password" required></div>${error ? `<div class="alert alert-error">${safe(error)}</div>` : ''}<button class="btn btn-primary btn-block">Continuer →</button></form></section>`;
}
async function showMfa(mode, error = '') {
  nav.hidden = true; logoutButton.hidden = false;
  let setup = '';
  if (mode === 'setup') {
    try {
      const s = await api('/api/admin/totp/setup', { method: 'POST' });
      setup = `<p class="lead">Première connexion : scanne ce QR code avec ton application d’authentification (Google Authenticator, 1Password, Authy…), puis entre le code à 6 chiffres.</p><div class="qr">${s.qr}</div><p class="muted tiny">Ou saisis la clé à la main :</p><p class="secret">${safe(s.secret)}</p>`;
    } catch (e) { setup = `<div class="alert alert-error">${safe(e.message)}</div>`; }
  }
  root.innerHTML = `<section class="card card-pad auth-card"><h1 class="section-title">Double authentification</h1>${setup}<form id="totp"><div class="field"><label for="a-code">Code à 6 chiffres</label><input id="a-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" required></div>${error ? `<div class="alert alert-error">${safe(error)}</div>` : ''}<button class="btn btn-primary btn-block">Valider</button></form></section>`;
  document.getElementById('a-code').focus();
}

function kpiCards(kpis) {
  return `<div class="kpis">${kpis.map(k => `<div class="card kpi"><p class="eyebrow">${safe(k.label)}</p><strong>${k.value}</strong><small>sur ${k.of} · ${pct(k.value, k.of)}</small></div>`).join('')}</div>`;
}
const table = (headers, rows) => `<div class="card table-wrap"><table class="data-table"><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${headers.length}" class="muted">Rien pour le moment.</td></tr>`}</tbody></table></div>`;

async function render() {
  nav.hidden = false; logoutButton.hidden = false;
  nav.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  root.innerHTML = '<div class="skeleton-line"></div>';
  try {
    if (tab === 'overview') {
      const [o, h] = await Promise.all([api('/api/admin/overview'), api('/api/admin/health')]);
      root.innerHTML = `<div class="page-heading"><p class="eyebrow">VUE D’ENSEMBLE</p><h1 class="page-title">À traiter aujourd’hui</h1></div>
      ${o.mfaRequired ? '' : '<div class="alert alert-error"><strong>Double authentification désactivée</strong>Le cockpit n’est protégé que par le mot de passe (ADMIN_MFA=off). À réactiver avant d’accueillir de vrais étudiants.</div>'}
      ${o.emailService ? '' : '<div class="alert"><strong>E-mails non configurés</strong>Ajoute RESEND_API_KEY et EMAIL_FROM sur Railway. En attendant, valide les adresses depuis « Étudiants » avec un motif.</div>'}
      <section class="card card-pad">${o.todo.length ? o.todo.map(t => `<div class="todo"><span class="tag">${safe(t.kind)}</span><span>${safe(t.label)}${t.user ? ` · <span class="muted">${safe(t.user)}</span>` : ''}</span></div>`).join('') : '<p class="muted">Rien d’urgent. 🎉</p>'}</section>
      <h2 class="section-title" style="margin-top:28px">Indicateurs</h2>${kpiCards(o.kpis)}
      <div class="grid-2"><section class="card card-pad"><h2 class="section-title">Argent</h2><p>Crédits consommés : <strong>${o.money.creditsConsumed}</strong></p><p>Coût des modèles mesuré : <strong>${o.money.modelCostUsd.toFixed(2)} $</strong></p>${o.money.unmeasured ? `<p class="muted tiny">${o.money.unmeasured} appel(s) sans mesure de coût.</p>` : ''}</section>
      <section class="card card-pad"><h2 class="section-title">Santé</h2><div class="health-grid"><span><i class="${h.database ? 'ok-dot' : 'ko-dot'}"></i>Base ${safe(h.databaseKind)}</span><span><i class="${h.railway ? 'ok-dot' : 'ko-dot'}"></i>Création de machines${h.railway ? '' : ' (RAILWAY_API_TOKEN manquant)'}</span><span><i class="${h.emailService !== 'none' ? 'ok-dot' : 'ko-dot'}"></i>E-mails (${safe(h.emailService)})</span><span>Machines : ${h.machines.awake} allumée(s) / ${h.machines.maxAwake} max · ${h.machines.ready} prête(s)${h.machines.errors ? ` · <strong>${h.machines.errors} en erreur</strong>` : ''}</span><span>Agents au travail : ${h.agentsBusy} · en attente : ${h.queue}</span></div></section></div>`;
    } else if (tab === 'funnel') {
      const f = await api(`/api/admin/funnel?days=${funnelDays}`);
      root.innerHTML = `<div class="page-heading"><p class="eyebrow">PARCOURS</p><h1 class="page-title">Où les étudiants s’arrêtent</h1><p class="lead">Comptes créés sur les ${f.days} derniers jours. Chaque étape est comparée à la précédente.</p></div>
      <div class="button-row" style="margin-bottom:16px">${[7, 30, 90].map(d => `<button class="btn ${d === funnelDays ? 'btn-primary' : 'btn-outline'}" data-days="${d}">${d} jours</button>`).join('')}</div>
      <section class="card card-pad">${f.steps.map(s => `<div class="funnel-row"><span>${safe(s.label)}</span><div class="funnel-bar"><span style="width:${s.total ? Math.round(s.value / s.total * 100) : 0}%"></span></div><span><strong>${s.value}</strong> / ${s.of} · ${pct(s.value, s.of)}</span></div>`).join('')}</section>
      <h2 class="section-title" style="margin-top:28px">Blocages en cours</h2>${table(['État', 'Dossiers'], Object.entries(f.blockers).map(([k, v]) => `<tr><td>${safe(STATUS[k] || k)}</td><td>${v}</td></tr>`))}`;
    } else if (tab === 'applications') {
      const a = await api('/api/admin/applications');
      root.innerHTML = `<div class="page-heading"><p class="eyebrow">CANDIDATURES</p><h1 class="page-title">${a.length} dossier(s)</h1><p class="lead">Lecture seule. L’admin ne lance jamais une candidature à la place d’un étudiant.</p></div>
      ${table(['Mis à jour', 'Étudiant', 'Offre', 'Site', 'État', 'CV'], a.map(x => `<tr><td>${date(x.updatedAt)}</td><td>${safe(x.user)}</td><td>${safe(x.intitule || '—')}<br><span class="muted tiny">${safe(x.entreprise || '')}</span></td><td>${safe(x.site)}</td><td>${safe(STATUS[x.status] || x.status)}${x.budgetReached ? ' · budget atteint' : ''}</td><td>${safe(x.cv || '—')}</td></tr>`))}`;
    } else if (tab === 'credits') {
      const c = await api('/api/admin/credits');
      root.innerHTML = `<div class="page-heading"><p class="eyebrow">CRÉDITS ET COÛTS</p><h1 class="page-title">Bonus de bienvenue : ${c.welcome.used} / ${c.welcome.cap}</h1><p class="lead">${c.welcome.units} crédits par compte confirmé, dans la limite du plafond global.</p></div>
      ${table(['Étudiant', 'Solde', 'Réservé', 'Accordé', 'Consommé', 'Coût modèle', 'Appels'], c.perUser.map(u => `<tr><td>${safe(u.user)}</td><td>${u.balance}</td><td>${u.reserved}</td><td>${u.granted}</td><td>${u.consumed}</td><td>${u.modelCostUsd.toFixed(2)} $</td><td>${u.calls}</td></tr>`))}
      <h2 class="section-title" style="margin-top:28px">Par usage et modèle</h2>${table(['Usage · modèle', 'Appels', 'Coût'], c.bySource.map(s => `<tr><td>${safe(s.key)}</td><td>${s.calls}</td><td>${s.costUsd.toFixed(2)} $</td></tr>`))}`;
    } else if (tab === 'users') {
      const users = await api('/api/admin/users');
      root.innerHTML = `<div class="page-heading"><p class="eyebrow">ÉTUDIANTS</p><h1 class="page-title">${users.length} compte(s)</h1><p class="lead">Adresses masquées. Afficher une adresse ou modifier un compte demande un motif, inscrit au journal.</p></div>
      ${table(['Compte', 'Créé', 'Vu', 'Adresse', 'Profil · CV · lettres', 'Dossiers', 'Crédits', 'Agent et machine', 'Actions'], users.map(u => `<tr><td>${safe(u.email)}${u.demo ? ' <span class="pill pill-demo">démo</span>' : ''}${u.status !== 'active' ? ` <span class="pill pill-failed">${safe(u.status)}</span>` : ''}</td><td>${date(u.createdAt)}</td><td>${date(u.lastSeenAt)}</td><td>${u.verified ? `confirmée${u.verifiedBy === 'admin' ? ' (admin)' : ''}` : '<strong>non confirmée</strong>'}</td><td>${u.profileComplete ? '✓' : '—'} · ${u.cvs} · ${u.letters}</td><td>${u.applications} (${u.sent} envoyés)</td><td>${u.available}</td><td>${u.agentEnabled ? 'ouvert' : '—'}<br><span class="muted tiny">${safe(machineLabel(u.machine))}</span>${u.machine.error ? `<br><span class="tiny" style="color:#a0463a">${safe(u.machine.error)}</span>` : ''}</td>
        <td><div class="user-actions"><button class="btn btn-outline" data-act="reveal" data-user="${u.id}">Voir l’e-mail</button>${u.verified ? '' : '<button class="btn btn-outline" data-act="verify" data-user="' + u.id + '">Valider l’adresse</button><button class="btn btn-outline" data-act="resend" data-user="' + u.id + '">Renvoyer</button>'}${u.verified ? `<button class="btn btn-outline" data-act="${u.agentEnabled ? 'agent_off' : 'agent_on'}" data-user="${u.id}">${u.agentEnabled ? 'Fermer l’agent' : 'Ouvrir l’agent'}</button><button class="btn btn-outline" data-act="grant" data-user="${u.id}">Offrir</button><button class="btn btn-outline" data-act="refund" data-user="${u.id}">Rembourser</button>` : ''}${u.machine.status === 'error' ? `<button class="btn btn-outline" data-act="cell_retry" data-user="${u.id}">Relancer la machine</button>` : ''}${!u.machine.shared && u.machine.awake ? `<button class="btn btn-outline" data-act="cell_stop" data-user="${u.id}">Éteindre</button>` : ''}${!u.machine.shared && u.machine.status !== 'none' ? `<button class="btn btn-danger" data-act="cell_delete" data-user="${u.id}">Effacer la machine</button>` : ''}<button class="btn btn-danger" data-act="${u.status === 'active' ? 'suspend' : 'reactivate'}" data-user="${u.id}">${u.status === 'active' ? 'Suspendre' : 'Réactiver'}</button></div></td></tr>`))}`;
    } else if (tab === 'audit') {
      const rows = await api('/api/admin/audit');
      root.innerHTML = `<div class="page-heading"><p class="eyebrow">JOURNAL</p><h1 class="page-title">Qui a fait quoi</h1><p class="lead">Chaque consultation et chaque action admin. Le journal ne contient aucun mot de passe ni jeton.</p></div>
      ${table(['Date', 'Action', 'Compte visé', 'Motif', 'Détails'], rows.map(r => `<tr><td>${date(r.at)}</td><td>${safe(r.action)}</td><td>${safe(r.target || '—')}</td><td>${safe(r.reason || '')}</td><td class="muted tiny">${safe(r.details ? JSON.stringify(r.details) : '')}</td></tr>`))}`;
    }
  } catch (error) {
    if (error.status === 401) return start();
    root.innerHTML = `<div class="alert alert-error">${safe(error.message)}</div>`;
  }
}

const LABELS = { reveal: 'Afficher l’adresse e-mail', verify: 'Valider l’adresse à la main', resend: 'Renvoyer l’e-mail de confirmation', agent_on: 'Ouvrir l’agent (crée sa machine)', cell_retry: 'Relancer la création de la machine', cell_stop: 'Éteindre la machine', cell_delete: 'Effacer la machine et ses disques (connexion Google comprise)', agent_off: 'Fermer l’agent pour ce compte', grant: 'Offrir des crédits', refund: 'Rembourser des crédits', suspend: 'Suspendre le compte', reactivate: 'Réactiver le compte' };
function askReason(action) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'reason';
    dialog.innerHTML = `<form method="dialog"><h2 class="section-title">${safe(LABELS[action])}</h2>${['grant', 'refund'].includes(action) ? '<div class="field"><label for="r-units">Nombre de crédits</label><input id="r-units" name="units" type="number" min="1" max="10000" required></div>' : ''}<div class="field"><label for="r-reason">Motif (inscrit au journal)</label><input id="r-reason" name="reason" minlength="5" required></div><div class="button-row"><button class="btn btn-primary" value="ok">Confirmer</button><button class="btn btn-outline" value="cancel" formnovalidate>Annuler</button></div></form>`;
    document.body.append(dialog);
    dialog.addEventListener('close', () => {
      const data = Object.fromEntries(new FormData(dialog.querySelector('form')));
      resolve(dialog.returnValue === 'ok' ? { reason: data.reason, units: Number(data.units) || undefined } : null);
      dialog.remove();
    });
    dialog.showModal();
  });
}

document.addEventListener('click', async event => {
  const tabButton = event.target.closest('[data-tab]');
  if (tabButton) { tab = tabButton.dataset.tab; return render(); }
  const days = event.target.closest('[data-days]');
  if (days) { funnelDays = Number(days.dataset.days); return render(); }
  const act = event.target.closest('[data-act]');
  if (act) {
    const answer = await askReason(act.dataset.act);
    if (!answer) return;
    try {
      const result = await api(`/api/admin/users/${act.dataset.user}/action`, { method: 'POST', body: { action: act.dataset.act, ...answer } });
      if (result.email) { act.outerHTML = `<span class="secret">${safe(result.email)}</span>`; return; }
      await render();
      if (result.warning) alertBox(result.warning);
    } catch (error) { alertBox(error.message); }
  }
});
function alertBox(message) { const el = document.createElement('div'); el.className = 'alert alert-error'; el.textContent = message; root.prepend(el); setTimeout(() => el.remove(), 6000); }

document.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  if (form.closest('dialog')) return;
  const data = Object.fromEntries(new FormData(form));
  try {
    if (form.id === 'login') {
      const r = await api('/api/admin/login', { method: 'POST', body: data });
      csrf = r.csrf; return r.mfa === 'none' ? render() : showMfa(r.mfa);
    }
    if (form.id === 'totp') {
      const r = await api('/api/admin/totp', { method: 'POST', body: { code: data.code } });
      csrf = r.csrf; return render();
    }
  } catch (error) {
    if (form.id === 'login') return showLogin(error.message);
    if (form.id === 'totp') { const mode = (await api('/api/admin/me').catch(() => ({ mfa: 'code' }))).mfa; return showMfa(mode === 'setup' ? 'retry-setup' : 'code', error.message); }
  }
});
// Les formulaires dans une boîte de dialogue gardent leur comportement natif.
document.addEventListener('submit', event => { if (event.target.closest('dialog')) event.stopImmediatePropagation(); }, true);

logoutButton.addEventListener('click', async () => { await api('/api/admin/logout', { method: 'POST' }).catch(() => {}); csrf = ''; showLogin(); });

async function start() {
  try {
    const m = await api('/api/admin/me');
    csrf = m.csrf;
    if (!m.mfaOk) return showMfa(m.mfa);
    render();
  } catch { showLogin(); }
}
start();
